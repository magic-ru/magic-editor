//! Чтение и запись `world.db` (SQLite).
//!
//! Внешние ключи в базе объявлены, но SQLite их не проверяет, поэтому каскад при удалении комнаты
//! выполняется здесь вручную. Каждое сохранение идёт в одной транзакции; пробный прогон
//! (`SaveMode::DryRun`) выполняет всё то же самое и откатывает.

use std::collections::HashSet;
use std::path::Path;

use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, params};
use serde::Serialize;

use crate::error::{Error, Result};
use crate::model::{ObjectRow, Room, RoomObject, RoomRow};

pub struct Store {
    conn: Connection,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct RoomSummary {
    pub id: i64,
    pub name: String,
    pub zone_id: Option<String>,
    pub world_id: String,
    pub world_x: Option<i64>,
    pub world_y: Option<i64>,
    pub objects: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SaveMode {
    Commit,
    DryRun,
}

#[derive(Debug, Default, Clone, PartialEq, Eq, Serialize)]
pub struct SaveReport {
    pub room_created: bool,
    /// Номера новых объектов в порядке их следования в переданном списке.
    pub objects_created: Vec<i64>,
    pub objects_updated: usize,
    pub objects_deleted: usize,
}

const ROOM_COLUMNS: &str = "room_id, name, zone_id, world_id, world_x, world_y, cemetery, schema, attributes, test";
const OBJECT_COLUMNS: &str = "object_id, room_id, dest_id, class, name, hidden, schema, attributes, test";

fn room_row(row: &Row) -> rusqlite::Result<RoomRow> {
    Ok(RoomRow {
        id: row.get(0)?,
        name: row.get(1)?,
        zone_id: row.get(2)?,
        world_id: row.get(3)?,
        world_x: row.get(4)?,
        world_y: row.get(5)?,
        cemetery: row.get(6)?,
        schema: row.get(7)?,
        attributes: row.get(8)?,
        test: row.get(9)?,
    })
}

fn object_row(row: &Row) -> rusqlite::Result<ObjectRow> {
    Ok(ObjectRow {
        id: row.get(0)?,
        room_id: row.get(1)?,
        dest_id: row.get(2)?,
        class: row.get(3)?,
        name: row.get(4)?,
        hidden: row.get(5)?,
        schema: row.get(6)?,
        attributes: row.get(7)?,
        test: row.get(8)?,
    })
}

impl Store {
    pub fn open(path: &Path) -> Result<Self> {
        let conn = Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_WRITE)?;
        // Сборка SQLite проверяет внешние ключи по умолчанию, а в данных есть висячие ссылки
        // (зоны и миры комнат), из-за них сохранение упало бы. Как и сказано в шапке модуля, ключи выключены.
        conn.execute_batch("PRAGMA foreign_keys = OFF;")?;
        Ok(Store { conn })
    }

    pub fn open_read_only(path: &Path) -> Result<Self> {
        Ok(Store { conn: Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY)? })
    }

    pub fn rooms(&self) -> Result<Vec<RoomSummary>> {
        let mut statement = self.conn.prepare(
            "WITH counts AS (SELECT room_id, COUNT(*) AS n FROM room_objects GROUP BY room_id)
             SELECT r.room_id, r.name, r.zone_id, r.world_id, r.world_x, r.world_y, IFNULL(c.n, 0)
               FROM rooms r LEFT JOIN counts c ON c.room_id = r.room_id ORDER BY r.room_id",
        )?;
        let rows = statement.query_map([], |row| {
            Ok(RoomSummary {
                id: row.get(0)?,
                name: row.get(1)?,
                zone_id: row.get(2)?,
                world_id: row.get(3)?,
                world_x: row.get(4)?,
                world_y: row.get(5)?,
                objects: row.get(6)?,
            })
        })?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Номера комнат без счётчиков объектов: для проверок хватает только их.
    pub fn room_ids(&self) -> Result<HashSet<i64>> {
        let mut statement = self.conn.prepare("SELECT room_id FROM rooms")?;
        let rows = statement.query_map([], |row| row.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Миры из таблицы `worlds`: по ним проверяется ссылка комнаты.
    pub fn world_ids(&self) -> Result<HashSet<String>> {
        let mut statement = self.conn.prepare("SELECT world_id FROM worlds")?;
        let rows = statement.query_map([], |row| row.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    /// Зоны из таблицы `zones`: по ним проверяется ссылка комнаты.
    pub fn zone_ids(&self) -> Result<HashSet<String>> {
        let mut statement = self.conn.prepare("SELECT zone_id FROM zones")?;
        let rows = statement.query_map([], |row| row.get(0))?;
        Ok(rows.collect::<rusqlite::Result<_>>()?)
    }

    pub fn room(&self, id: i64) -> Result<Room> {
        let row = self
            .conn
            .query_row(&format!("SELECT {ROOM_COLUMNS} FROM rooms WHERE room_id = ?1"), [id], room_row)
            .optional()?
            .ok_or_else(|| Error::NotFound(format!("комната {id}")))?;
        Room::from_row(row)
    }

    pub fn objects(&self, room_id: i64) -> Result<Vec<RoomObject>> {
        let mut statement = self
            .conn
            .prepare(&format!("SELECT {OBJECT_COLUMNS} FROM room_objects WHERE room_id = ?1 ORDER BY object_id"))?;
        let rows = statement.query_map([room_id], object_row)?;
        rows.map(|row| RoomObject::from_row(row?)).collect()
    }

    /// Свободный номер комнаты: следующий за последней комнатой, пропуская номера, на которые
    /// ещё ссылаются объекты удалённых комнат.
    pub fn next_room_id(&self) -> Result<i64> {
        let last: i64 = self.conn.query_row("SELECT IFNULL(MAX(room_id), 0) FROM rooms", [], |row| row.get(0))?;
        let mut id = last + 1;
        // Номера объектов бывают куда больше номеров комнат, поэтому просто брать общий максимум нельзя.
        while self
            .conn
            .query_row("SELECT 1 FROM room_objects WHERE room_id = ?1 LIMIT 1", [id], |_| Ok(()))
            .optional()?
            .is_some()
        {
            id += 1;
        }
        Ok(id)
    }

    pub fn save(&mut self, room: &Room, objects: &[RoomObject], mode: SaveMode) -> Result<SaveReport> {
        let row = room.to_row()?;
        if let Some(stray) = objects.iter().find(|o| o.room_id != room.id) {
            return Err(Error::Invalid(format!("объект из комнаты {} передан вместе с комнатой {}", stray.room_id, room.id)));
        }

        let tx = self.conn.transaction()?;
        let mut report = SaveReport::default();

        let exists = tx.query_row("SELECT 1 FROM rooms WHERE room_id = ?1", [room.id], |_| Ok(())).optional()?.is_some();
        report.room_created = !exists;
        let room_params = params![
            row.id, row.name, row.zone_id, row.world_id, row.world_x, row.world_y, row.cemetery, row.schema, row.attributes,
            row.test
        ];
        if exists {
            tx.execute(
                "UPDATE rooms SET name = ?2, zone_id = ?3, world_id = ?4, world_x = ?5, world_y = ?6, cemetery = ?7,
                        schema = ?8, attributes = ?9, test = ?10 WHERE room_id = ?1",
                room_params,
            )?;
        } else {
            tx.execute(&format!("INSERT INTO rooms ({ROOM_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)"), room_params)?;
        }

        let existing: HashSet<i64> = {
            let mut statement = tx.prepare("SELECT object_id FROM room_objects WHERE room_id = ?1")?;
            statement.query_map([room.id], |r| r.get(0))?.collect::<rusqlite::Result<_>>()?
        };
        let mut next_id: i64 = tx.query_row("SELECT IFNULL(MAX(object_id), 0) + 1 FROM room_objects", [], |r| r.get(0))?;

        let mut kept = HashSet::new();
        for object in objects {
            match object.id {
                Some(id) if existing.contains(&id) => {
                    let o = object.to_row(id)?;
                    tx.execute(
                        "UPDATE room_objects SET dest_id = ?2, class = ?3, name = ?4, hidden = ?5, schema = ?6,
                                attributes = ?7, test = ?8 WHERE object_id = ?1",
                        params![o.id, o.dest_id, o.class, o.name, o.hidden, o.schema, o.attributes, o.test],
                    )?;
                    kept.insert(id);
                    report.objects_updated += 1;
                }
                Some(id) => return Err(Error::Invalid(format!("объект {id} не принадлежит комнате {}", room.id))),
                None => {
                    let id = next_id;
                    next_id += 1;
                    let o = object.to_row(id)?;
                    tx.execute(
                        &format!("INSERT INTO room_objects ({OBJECT_COLUMNS}) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)"),
                        params![o.id, o.room_id, o.dest_id, o.class, o.name, o.hidden, o.schema, o.attributes, o.test],
                    )?;
                    report.objects_created.push(id);
                }
            }
        }
        for id in existing.difference(&kept) {
            tx.execute("DELETE FROM room_objects WHERE object_id = ?1", [id])?;
            report.objects_deleted += 1;
        }

        match mode {
            SaveMode::Commit => tx.commit()?,
            SaveMode::DryRun => tx.rollback()?,
        }
        Ok(report)
    }

    /// Удаляет комнату вместе с её объектами. Возвращает число удалённых объектов.
    ///
    /// Пробного режима нет: интерфейс подтверждает удаление и уже знает число объектов
    /// из списка комнат, поэтому второй прогон ради предпросмотра не нужен.
    pub fn delete_room(&mut self, id: i64) -> Result<usize> {
        let tx = self.conn.transaction()?;
        let objects = tx.execute("DELETE FROM room_objects WHERE room_id = ?1", [id])?;
        if tx.execute("DELETE FROM rooms WHERE room_id = ?1", [id])? == 0 {
            return Err(Error::NotFound(format!("комната {id}")));
        }
        tx.commit()?;
        Ok(objects)
    }

    /// Полная копия базы в новый файл (файл не должен существовать).
    pub fn backup_to(&self, path: &Path) -> Result<()> {
        self.conn.execute("VACUUM INTO ?1", [path.to_string_lossy()])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// База в памяти: для выбора номера комнаты и списков ссылок хватает четырёх таблиц.
    fn store() -> Store {
        let conn = Connection::open_in_memory().unwrap();
        conn.execute_batch(
            "CREATE TABLE rooms (room_id INTEGER PRIMARY KEY);
             CREATE TABLE room_objects (object_id INTEGER PRIMARY KEY, room_id INTEGER NOT NULL);
             CREATE TABLE worlds (world_id TEXT PRIMARY KEY);
             CREATE TABLE zones (zone_id TEXT PRIMARY KEY);",
        )
        .unwrap();
        Store { conn }
    }

    fn add_room(store: &Store, id: i64) {
        store.conn.execute("INSERT INTO rooms (room_id) VALUES (?1)", [id]).unwrap();
    }

    /// Объект удалённой комнаты: в `rooms` такой комнаты нет, но номер занят.
    fn add_stray_object(store: &Store, object_id: i64, room_id: i64) {
        store
            .conn
            .execute("INSERT INTO room_objects (object_id, room_id) VALUES (?1, ?2)", params![object_id, room_id])
            .unwrap();
    }

    #[test]
    fn next_room_id_starts_from_one() {
        assert_eq!(store().next_room_id().unwrap(), 1);
    }

    #[test]
    fn refs_list_rooms_worlds_and_zones() {
        let store = store();
        add_room(&store, 3);
        add_room(&store, 8);
        store.conn.execute("INSERT INTO worlds (world_id) VALUES ('plot')", []).unwrap();
        store.conn.execute("INSERT INTO zones (zone_id) VALUES ('Лагерь')", []).unwrap();

        assert_eq!(store.room_ids().unwrap(), HashSet::from([3, 8]));
        assert_eq!(store.world_ids().unwrap(), HashSet::from(["plot".to_owned()]));
        assert_eq!(store.zone_ids().unwrap(), HashSet::from(["Лагерь".to_owned()]));
    }

    #[test]
    fn next_room_id_skips_objects_of_deleted_rooms() {
        let store = store();
        add_room(&store, 1);
        add_room(&store, 5);
        add_stray_object(&store, 10, 2);
        add_stray_object(&store, 11, 6);
        add_stray_object(&store, 12, 7);
        add_stray_object(&store, 13, 5);
        assert_eq!(store.next_room_id().unwrap(), 8);
    }

    #[test]
    fn next_room_id_ignores_huge_object_numbers() {
        let store = store();
        add_room(&store, 20120);
        // Мусорный номер объекта не должен тянуть за собой номер комнаты.
        add_stray_object(&store, 7_071_111_111_112, 20120);
        for room_id in 20121..=20126 {
            add_stray_object(&store, room_id, room_id);
        }
        assert_eq!(store.next_room_id().unwrap(), 20127);
    }
}
