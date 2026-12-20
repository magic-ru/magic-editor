//! Интеграционные тесты на реальной базе `world.db`.
//!
//! Путь берётся из `MAGIC_WORLD_DB`, иначе из `data/world.db`. Исходную базу тесты только читают;
//! все записи идут в копии во временном каталоге, которая удаляется в конце. Если базы нет,
//! тест печатает причину и завершается успешно.

use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

use magic_core::grid::CELLS;
use magic_core::{Error, Room, RoomObject, SaveMode, Store, rle};
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};

const DEFAULT_DB: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../../data/world.db");
const ROOMS: usize = 354;
/// Объекты, у которых комната есть в `rooms` (всего строк 32 581, 2 068 ссылаются в пустоту).
const LINKED_OBJECTS: usize = 30_513;
const RAW_OBJECTS: i64 = 32_581;
const LAYERS: [&str; 5] = ["map", "tiles", "subtiles", "lightmap", "lightsubmap"];

/// Путь к исходной базе или `None`, если её нет.
fn base_db() -> Option<PathBuf> {
    let path = std::env::var_os("MAGIC_WORLD_DB").map(PathBuf::from).unwrap_or_else(|| PathBuf::from(DEFAULT_DB));
    if path.is_file() {
        Some(path)
    } else {
        eprintln!("пропуск: база не найдена: {}", path.display());
        None
    }
}

fn open_read_only(path: &Path) -> Connection {
    Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).expect("открыть базу только для чтения")
}

/// Временный файл, который удаляется при сбросе. Объявлять после `Store`, чтобы сначала закрыть базу.
struct TempFile {
    path: PathBuf,
}

impl TempFile {
    /// Путь нового файла, которого ещё нет.
    fn unique(label: &str) -> Self {
        let nanos = SystemTime::now().duration_since(UNIX_EPOCH).unwrap().as_nanos();
        let path = std::env::temp_dir().join(format!("magic_world_test_{}_{nanos}_{label}.db", std::process::id()));
        TempFile { path }
    }

    /// Копия исходной базы во временном файле.
    fn copy_of(base: &Path, label: &str) -> Self {
        let copy = Self::unique(label);
        std::fs::copy(base, &copy.path).expect("копия базы");
        copy
    }
}

impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.path);
    }
}

/// Контрольные числа: строки и суммарная длина `attributes` в обеих таблицах.
#[derive(Debug, PartialEq, Eq)]
struct Fingerprint {
    rooms: i64,
    objects: i64,
    room_attr_len: i64,
    object_attr_len: i64,
}

fn fingerprint(path: &Path) -> Fingerprint {
    let conn = open_read_only(path);
    let count = |sql: &str| -> i64 { conn.query_row(sql, [], |r| r.get(0)).expect("контрольный запрос") };
    Fingerprint {
        rooms: count("SELECT COUNT(*) FROM rooms"),
        objects: count("SELECT COUNT(*) FROM room_objects"),
        room_attr_len: count("SELECT IFNULL(SUM(LENGTH(attributes)), 0) FROM rooms"),
        object_attr_len: count("SELECT IFNULL(SUM(LENGTH(attributes)), 0) FROM room_objects"),
    }
}

/// Строки `rooms` напрямую из SQLite: id и разобранный JSON `attributes`.
fn raw_rooms(path: &Path) -> Vec<(i64, Value)> {
    let conn = open_read_only(path);
    let mut statement = conn.prepare("SELECT room_id, attributes FROM rooms ORDER BY room_id").unwrap();
    let rows: Vec<(i64, String)> = statement
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<rusqlite::Result<_>>()
        .unwrap();
    rows.into_iter().map(|(id, text)| (id, serde_json::from_str(&text).expect("JSON attributes"))).collect()
}

/// Комната и её объекты так, как их открывает редактор.
fn load(store: &Store, id: i64) -> (Room, Vec<RoomObject>) {
    let room = store.room(id).unwrap_or_else(|e| panic!("комната {id}: {e}"));
    let objects = store.objects(id).unwrap_or_else(|e| panic!("объекты комнаты {id}: {e}"));
    (room, objects)
}

#[test]
fn rle_roundtrip_on_raw_rows() {
    let Some(base) = base_db() else { return };
    let rooms = raw_rooms(&base);
    assert_eq!(rooms.len(), ROOMS);
    for (id, attrs) in &rooms {
        for layer in LAYERS {
            let text = attrs[layer].as_str().unwrap_or_else(|| panic!("комната {id}: нет строки `{layer}`"));
            let cells = rle::decode(layer, text, CELLS).unwrap_or_else(|e| panic!("комната {id}, слой {layer}: {e}"));
            assert_eq!(rle::encode(&cells), text, "комната {id}, слой {layer}: запись не совпала побайтово");
        }
    }
}

#[test]
fn loads_every_room_and_object() {
    let Some(base) = base_db() else { return };
    let store = Store::open_read_only(&base).unwrap();
    let summaries = store.rooms().unwrap();
    assert_eq!(summaries.len(), ROOMS);

    let mut total = 0;
    for summary in &summaries {
        let (_room, objects) = load(&store, summary.id);
        assert_eq!(objects.len() as i64, summary.objects, "комната {}: счётчик в rooms() расходится", summary.id);
        total += objects.len();
    }
    assert_eq!(total, LINKED_OBJECTS);

    let conn = open_read_only(&base);
    let (all, linked): (i64, i64) = (
        conn.query_row("SELECT COUNT(*) FROM room_objects", [], |r| r.get(0)).unwrap(),
        conn.query_row("SELECT COUNT(*) FROM room_objects WHERE room_id IN (SELECT room_id FROM rooms)", [], |r| r.get(0))
            .unwrap(),
    );
    assert_eq!(all, RAW_OBJECTS);
    assert_eq!(linked as usize, LINKED_OBJECTS);
}

#[test]
fn save_is_idempotent_on_copy() {
    let Some(base) = base_db() else { return };
    let copy = TempFile::copy_of(&base, "idem");
    let mut store = Store::open(&copy.path).unwrap();

    for summary in store.rooms().unwrap() {
        let id = summary.id;
        let (room, objects) = load(&store, id);

        let first = store.save(&room, &objects, SaveMode::Commit).unwrap_or_else(|e| panic!("комната {id}: {e}"));
        assert!(!first.room_created, "комната {id}: существующая помечена как новая");
        assert!(first.objects_created.is_empty(), "комната {id}: лишние новые объекты {:?}", first.objects_created);
        assert_eq!(first.objects_deleted, 0, "комната {id}: объекты удалены без причины");
        assert_eq!(first.objects_updated, objects.len(), "комната {id}: число обновлённых объектов");

        let (room_a, objects_a) = load(&store, id);
        store.save(&room_a, &objects_a, SaveMode::Commit).unwrap_or_else(|e| panic!("комната {id}, повтор: {e}"));
        let (room_b, objects_b) = load(&store, id);
        assert_eq!(room_a, room_b, "комната {id}: комната меняется при повторном сохранении");
        assert_eq!(objects_a, objects_b, "комната {id}: объекты меняются при повторном сохранении");
    }
}

#[test]
fn dry_run_changes_nothing() {
    let Some(base) = base_db() else { return };
    let copy = TempFile::copy_of(&base, "dry");
    let mut store = Store::open(&copy.path).unwrap();
    let before = fingerprint(&copy.path);

    let summary = store.rooms().unwrap().into_iter().find(|r| r.objects > 0).expect("комната с объектами");
    let id = summary.id;
    let (mut room, mut objects) = load(&store, id);
    room.name = format!("{} пробно", room.name);
    // Один существующий объект убираем, один новый добавляем.
    objects.remove(0);
    objects.push(RoomObject::new(id, "Room::Landscape", "RoomObject", 5, 6));

    let report = store.save(&room, &objects, SaveMode::DryRun).unwrap();
    assert!(!report.room_created);
    assert_eq!(report.objects_created.len(), 1);
    assert_eq!(report.objects_updated, objects.len() - 1);
    assert_eq!(report.objects_deleted, 1);

    assert_eq!(fingerprint(&copy.path), before, "пробный прогон изменил базу");
    let (room_after, objects_after) = load(&store, id);
    assert_eq!(room_after.name, summary.name, "пробный прогон сохранил имя комнаты");
    assert_eq!(objects_after.len(), summary.objects as usize, "пробный прогон изменил объекты");
}

#[test]
fn create_and_delete_room() {
    let Some(base) = base_db() else { return };
    let copy = TempFile::copy_of(&base, "crud");
    let mut store = Store::open(&copy.path).unwrap();
    let before = fingerprint(&copy.path);
    let world = store.rooms().unwrap()[0].world_id.clone();

    let id = store.next_room_id().unwrap();
    assert!(store.rooms().unwrap().iter().all(|r| r.id < id), "next_room_id занят");
    let conn = open_read_only(&copy.path);
    let occupied: i64 = conn
        .query_row("SELECT COUNT(*) FROM room_objects WHERE room_id = ?1", [id], |r| r.get(0))
        .unwrap();
    assert_eq!(occupied, 0, "next_room_id совпал с номером комнаты удалённых объектов");

    let room = Room::blank(id, "Тестовая комната", world);
    let object = RoomObject::new(id, "Room::Landscape", "RoomObject", 3, 4);
    let report = store.save(&room, std::slice::from_ref(&object), SaveMode::Commit).unwrap();
    assert!(report.room_created);
    assert_eq!(report.objects_created.len(), 1);
    let new_id = report.objects_created[0];

    // Сервисные ключи `attributes` (object_id, room_id, class, schema, hidden) дописываются при записи.
    let mut expected = object.clone();
    expected.id = Some(new_id);
    expected.attributes.insert("object_id".into(), json!(new_id.to_string()));
    expected.attributes.insert("room_id".into(), json!(id.to_string()));
    expected.attributes.insert("class".into(), json!(object.class));
    expected.attributes.insert("schema".into(), json!(object.schema));
    expected.attributes.insert("hidden".into(), json!(0));

    assert_eq!(store.room(id).unwrap(), room);
    assert_eq!(store.objects(id).unwrap(), vec![expected]);

    assert_eq!(store.delete_room(id).unwrap(), 1);
    assert!(matches!(store.room(id), Err(Error::NotFound(_))));
    assert!(store.objects(id).unwrap().is_empty());
    assert!(matches!(store.delete_room(id), Err(Error::NotFound(_))));
    assert_eq!(fingerprint(&copy.path), before, "после удаления числа не вернулись к исходным");
}

#[test]
fn backup_opens_with_all_rooms() {
    let Some(base) = base_db() else { return };
    let backup = TempFile::unique("backup");
    {
        // VACUUM INTO только читает исходную базу.
        let store = Store::open_read_only(&base).unwrap();
        store.backup_to(&backup.path).unwrap();
    }
    let restored = Store::open_read_only(&backup.path).unwrap();
    assert_eq!(restored.rooms().unwrap().len(), ROOMS);
    assert_eq!(fingerprint(&backup.path), fingerprint(&base));
}
