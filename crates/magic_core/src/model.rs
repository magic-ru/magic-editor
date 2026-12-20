//! Комната и её объекты в том виде, в каком их редактирует пользователь.
//!
//! В базе у каждой строки есть колонки и JSON `attributes`, который частично их дублирует.
//! Всё, что редактор не знает (`last_updated`, `created`, `background` и т.д.), лежит в `extra`
//! и записывается обратно без изменений.

use serde::{Deserialize, Serialize};
use serde_json::{Map, Value, json};

use crate::error::{Error, Result};
use crate::grid::{self, CELLS};
use crate::rle;

pub type Attributes = Map<String, Value>;

const BLANK_TILE: &str = "blank";
const DARK: &str = "0.00";

/// Ключи `attributes` комнаты, которыми управляют типизированные поля.
///
/// `test` сюда не входит: это приватное поле-колонка, в `attributes` оно живёт в `extra`
/// и сохраняется как есть (у 150 комнат там `"test": null`).
const ROOM_KEYS: [&str; 12] = [
    "room_id", "name", "zone_id", "world_id", "coords", "cemetery", "schema", "map", "tiles", "subtiles",
    "lightmap", "lightsubmap",
];

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Room {
    pub id: i64,
    pub name: String,
    pub zone_id: Option<String>,
    pub world_id: String,
    pub world_x: Option<i64>,
    pub world_y: Option<i64>,
    pub cemetery: i64,
    pub schema: String,
    pub test: Option<String>,
    /// Типы ячеек 0..=5, построчно: `y * 37 + x`.
    pub cells: Vec<u8>,
    pub tiles: Vec<String>,
    pub subtiles: Vec<String>,
    pub light: Vec<String>,
    pub sublight: Vec<String>,
    pub extra: Attributes,
}

/// Строка таблицы `rooms` как она лежит в базе.
pub(crate) struct RoomRow {
    pub id: i64,
    pub name: String,
    pub zone_id: Option<String>,
    pub world_id: String,
    pub world_x: Option<i64>,
    pub world_y: Option<i64>,
    pub cemetery: i64,
    pub schema: String,
    pub attributes: Option<String>,
    pub test: Option<String>,
}

impl Room {
    /// Пустая комната: всё непроходимо, тайлов нет.
    pub fn blank(id: i64, name: impl Into<String>, world_id: impl Into<String>) -> Self {
        Room {
            id,
            name: name.into(),
            zone_id: None,
            world_id: world_id.into(),
            world_x: None,
            world_y: None,
            cemetery: 0,
            schema: "Room".into(),
            test: None,
            cells: vec![0; CELLS],
            tiles: vec![BLANK_TILE.into(); CELLS],
            subtiles: vec![BLANK_TILE.into(); CELLS],
            light: vec![DARK.into(); CELLS],
            sublight: vec![DARK.into(); CELLS],
            extra: Attributes::new(),
        }
    }

    pub(crate) fn from_row(row: RoomRow) -> Result<Self> {
        let mut attrs = match row.attributes.as_deref().filter(|s| !s.is_empty()) {
            Some(text) => match serde_json::from_str::<Value>(text)? {
                Value::Object(map) => map,
                _ => return Err(Error::Invalid(format!("комната {}: attributes не объект", row.id))),
            },
            None => Attributes::new(),
        };
        let layer = |attrs: &mut Attributes, key: &'static str, fallback: &str| -> Result<Vec<String>> {
            match attrs.remove(key) {
                // Оригинальный клиент шлёт `subtiles=""` для новой комнаты.
                Some(Value::String(text)) if text.is_empty() => Ok(vec![fallback.to_owned(); CELLS]),
                Some(Value::String(text)) => rle::decode(key, &text, CELLS).map(|cells| grid::from_snake(&cells)),
                Some(other) => Err(Error::Invalid(format!("комната {}: {key} не строка, а {other}", row.id))),
                None => Ok(vec![fallback.to_owned(); CELLS]),
            }
        };
        let cells = layer(&mut attrs, "map", "0")?
            .iter()
            .map(|token| token.parse::<u8>().map_err(|_| Error::Invalid(format!("тип ячейки `{token}`"))))
            .collect::<Result<Vec<u8>>>()?;
        let tiles = layer(&mut attrs, "tiles", BLANK_TILE)?;
        let subtiles = layer(&mut attrs, "subtiles", BLANK_TILE)?;
        let light = layer(&mut attrs, "lightmap", DARK)?;
        let sublight = layer(&mut attrs, "lightsubmap", DARK)?;
        for key in ROOM_KEYS {
            attrs.remove(key);
        }
        Ok(Room {
            id: row.id,
            name: row.name,
            zone_id: row.zone_id,
            world_id: row.world_id,
            world_x: row.world_x,
            world_y: row.world_y,
            cemetery: row.cemetery,
            schema: row.schema,
            test: row.test,
            cells,
            tiles,
            subtiles,
            light,
            sublight,
            extra: attrs,
        })
    }

    pub(crate) fn to_row(&self) -> Result<RoomRow> {
        self.check()?;
        let mut attrs = Attributes::new();
        attrs.insert("room_id".into(), json!(self.id.to_string()));
        attrs.insert("name".into(), json!(self.name));
        if let Some(zone) = &self.zone_id {
            attrs.insert("zone_id".into(), json!(zone));
        }
        attrs.insert("world_id".into(), json!(self.world_id));
        if let (Some(x), Some(y)) = (self.world_x, self.world_y) {
            attrs.insert("coords".into(), json!({ "x": x, "y": y }));
        }
        attrs.insert("cemetery".into(), json!(self.cemetery));
        attrs.insert("schema".into(), json!(self.schema));
        let kinds: Vec<String> = self.cells.iter().map(u8::to_string).collect();
        for (key, layer) in [
            ("map", &kinds),
            ("tiles", &self.tiles),
            ("subtiles", &self.subtiles),
            ("lightmap", &self.light),
            ("lightsubmap", &self.sublight),
        ] {
            attrs.insert(key.into(), json!(rle::encode(&grid::to_snake(layer))));
        }
        attrs.extend(self.extra.clone());
        Ok(RoomRow {
            id: self.id,
            name: self.name.clone(),
            zone_id: self.zone_id.clone(),
            world_id: self.world_id.clone(),
            world_x: self.world_x,
            world_y: self.world_y,
            cemetery: self.cemetery,
            schema: self.schema.clone(),
            attributes: Some(serde_json::to_string(&attrs)?),
            test: self.test.clone(),
        })
    }

    /// Проверка целостности самой структуры (не игровых правил).
    pub fn check(&self) -> Result<()> {
        for (name, len) in [
            ("cells", self.cells.len()),
            ("tiles", self.tiles.len()),
            ("subtiles", self.subtiles.len()),
            ("light", self.light.len()),
            ("sublight", self.sublight.len()),
        ] {
            if len != CELLS {
                return Err(Error::Invalid(format!("комната {}: {name} содержит {len} из {CELLS} ячеек", self.id)));
            }
        }
        // Пустое название не проверяем: в базе есть комнаты без названия, исходный редактор их сохранял.
        if self.world_id.trim().is_empty() {
            return Err(Error::Invalid(format!("комната {}: не указан мир", self.id)));
        }
        Ok(())
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RoomObject {
    /// `None` у нового объекта: номер выдаётся при сохранении.
    pub id: Option<i64>,
    pub room_id: i64,
    pub dest_id: Option<i64>,
    pub class: String,
    pub name: Option<String>,
    pub hidden: bool,
    pub schema: String,
    pub test: Option<String>,
    /// JSON целиком; координаты, модель и пр. правятся методами ниже.
    pub attributes: Attributes,
}

pub(crate) struct ObjectRow {
    pub id: i64,
    pub room_id: i64,
    pub dest_id: Option<i64>,
    pub class: String,
    pub name: Option<String>,
    pub hidden: i64,
    pub schema: String,
    pub attributes: Option<String>,
    pub test: Option<String>,
}

fn number(value: &Value) -> Option<i64> {
    value.as_i64().or_else(|| value.as_str()?.trim().parse().ok())
}

impl RoomObject {
    pub fn new(room_id: i64, class: impl Into<String>, schema: impl Into<String>, x: i64, y: i64) -> Self {
        let mut object = RoomObject {
            id: None,
            room_id,
            dest_id: None,
            class: class.into(),
            name: None,
            hidden: false,
            schema: schema.into(),
            test: None,
            attributes: Attributes::new(),
        };
        object.set_position(x, y);
        object
    }

    pub(crate) fn from_row(row: ObjectRow) -> Result<Self> {
        let attributes = match row.attributes.as_deref().filter(|s| !s.is_empty()) {
            Some(text) => match serde_json::from_str::<Value>(text)? {
                Value::Object(map) => map,
                _ => return Err(Error::Invalid(format!("объект {}: attributes не объект", row.id))),
            },
            None => Attributes::new(),
        };
        Ok(RoomObject {
            id: Some(row.id),
            room_id: row.room_id,
            dest_id: row.dest_id,
            class: row.class,
            name: row.name,
            hidden: row.hidden != 0,
            schema: row.schema,
            test: row.test,
            attributes,
        })
    }

    /// Строка для записи: дубли колонок в `attributes` приводятся к актуальным значениям.
    pub(crate) fn to_row(&self, id: i64) -> Result<ObjectRow> {
        let mut attrs = self.attributes.clone();
        attrs.insert("object_id".into(), json!(id.to_string()));
        attrs.insert("room_id".into(), json!(self.room_id.to_string()));
        attrs.insert("class".into(), json!(self.class));
        attrs.insert("schema".into(), json!(self.schema));
        attrs.insert("hidden".into(), json!(i64::from(self.hidden)));
        match &self.name {
            Some(name) => attrs.insert("name".into(), json!(name)),
            None => attrs.remove("name"),
        };
        // В реальной базе 11 объектов держат `dest` в attributes при пустой колонке `dest_id`:
        // такой `dest` не трогаем, иначе данные потеряются.
        if let Some(dest) = self.dest_id {
            let entry = attrs.entry("dest").or_insert_with(|| json!({}));
            if !entry.is_object() {
                *entry = json!({});
            }
            if let Some(map) = entry.as_object_mut() {
                map.insert("room_id".into(), json!(dest.to_string()));
            }
        }
        Ok(ObjectRow {
            id,
            room_id: self.room_id,
            dest_id: self.dest_id,
            class: self.class.clone(),
            name: self.name.clone(),
            hidden: i64::from(self.hidden),
            schema: self.schema.clone(),
            attributes: Some(serde_json::to_string(&attrs)?),
            test: self.test.clone(),
        })
    }

    pub fn x(&self) -> Option<i64> {
        self.attributes.get("coords")?.get("x").and_then(number)
    }

    pub fn y(&self) -> Option<i64> {
        self.attributes.get("coords")?.get("y").and_then(number)
    }

    pub fn set_position(&mut self, x: i64, y: i64) {
        self.attributes.insert("coords".into(), json!({ "x": x, "y": y }));
    }

    pub fn model(&self) -> Option<&str> {
        self.attributes.get("model")?.as_str()
    }

    /// Куда ведёт выход: комната и клетка в ней.
    pub fn set_destination(&mut self, room_id: i64, x: i64, y: i64) {
        self.dest_id = Some(room_id);
        self.attributes
            .insert("dest".into(), json!({ "room_id": room_id.to_string(), "coords": { "x": x, "y": y } }));
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::grid::SIZE;

    #[test]
    fn blank_room_roundtrips_through_row() {
        let room = Room::blank(9, "Тест", "plot");
        let back = Room::from_row(room.to_row().unwrap()).unwrap();
        assert_eq!(back, room);
    }

    #[test]
    fn unknown_attributes_survive() {
        let mut room = Room::blank(9, "Тест", "plot");
        room.extra.insert("last_updated".into(), json!(1375088150));
        let back = Room::from_row(room.to_row().unwrap()).unwrap();
        assert_eq!(back.extra["last_updated"], json!(1375088150));
    }

    #[test]
    fn layers_are_written_in_snake_order() {
        let mut room = Room::blank(9, "Тест", "plot");
        room.cells[SIZE + SIZE - 1] = 3; // клетка (36, 1): в записи 38-я
        let row = room.to_row().unwrap();
        let attrs: Value = serde_json::from_str(&row.attributes.unwrap()).unwrap();
        let written = rle::decode("map", attrs["map"].as_str().unwrap(), CELLS).unwrap();
        assert_eq!(written[SIZE], "3");
        assert_eq!(Room::from_row(room.to_row().unwrap()).unwrap().cells[SIZE + SIZE - 1], 3);
    }

    #[test]
    fn rejects_wrong_layer_size() {
        let mut room = Room::blank(9, "Тест", "plot");
        room.tiles.pop();
        assert!(room.to_row().is_err());
    }

    #[test]
    fn test_key_survives_roundtrip() {
        let mut room = Room::blank(9, "Тест", "plot");
        room.extra.insert("test".into(), json!(null));
        let back = Room::from_row(room.to_row().unwrap()).unwrap();
        assert_eq!(back.extra.get("test"), Some(&json!(null)));
    }

    #[test]
    fn rejects_non_string_layer() {
        let mut row = Room::blank(9, "Тест", "plot").to_row().unwrap();
        let mut attrs: Value = serde_json::from_str(row.attributes.as_deref().unwrap()).unwrap();
        attrs["tiles"] = json!(null);
        row.attributes = Some(serde_json::to_string(&attrs).unwrap());
        assert!(Room::from_row(row).is_err());
    }

    #[test]
    fn empty_layer_falls_back_to_blank() {
        let mut row = Room::blank(9, "Тест", "plot").to_row().unwrap();
        let mut attrs: Value = serde_json::from_str(row.attributes.as_deref().unwrap()).unwrap();
        attrs["subtiles"] = json!("");
        row.attributes = Some(serde_json::to_string(&attrs).unwrap());
        let room = Room::from_row(row).unwrap();
        assert!(room.subtiles.iter().all(|tile| tile == "blank"));
    }

    #[test]
    fn broken_destination_becomes_object() {
        let mut object = RoomObject::new(5, "Room::Exit", "RoomObject::Exit", 1, 2);
        object.dest_id = Some(7);
        object.attributes.insert("dest".into(), json!("мусор"));
        let row = object.to_row(11).unwrap();
        let attrs: Value = serde_json::from_str(row.attributes.as_deref().unwrap()).unwrap();
        assert!(attrs["dest"].is_object());
        assert_eq!(attrs["dest"]["room_id"], "7");
    }

    #[test]
    fn object_position_reads_numbers_and_strings() {
        let mut object = RoomObject::new(1, "Room::NPC", "RoomObject::NPC", 3, 4);
        assert_eq!((object.x(), object.y()), (Some(3), Some(4)));
        object.attributes.insert("coords".into(), json!({ "x": "19", "y": "12" }));
        assert_eq!((object.x(), object.y()), (Some(19), Some(12)));
    }

    #[test]
    fn row_keeps_column_duplicates_in_sync() {
        let mut object = RoomObject::new(5, "Room::Exit", "RoomObject::Exit", 1, 2);
        object.name = Some("Выход".into());
        object.hidden = true;
        object.set_destination(7, 18, 8);
        let row = object.to_row(11).unwrap();
        let attrs: Value = serde_json::from_str(&row.attributes.unwrap()).unwrap();
        assert_eq!(attrs["object_id"], "11");
        assert_eq!(attrs["hidden"], 1);
        assert_eq!(attrs["dest"]["room_id"], "7");
        assert_eq!(attrs["dest"]["coords"]["x"], 18);
    }
}
