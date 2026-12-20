//! Игровые правила комнаты, которые проверяются перед сохранением.
//!
//! Функция только возвращает замечания и ничего не меняет. Координаты и `dest` читаются через `Option`,
//! индексы слоёв берутся через `get`, поэтому на испорченных данных она не паникует.

use std::collections::{BTreeMap, HashSet};

use serde::Serialize;
use serde_json::Value;

use crate::grid::{SIZE, is_walkable};
use crate::model::{Room, RoomObject};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub enum Severity {
    Error,
    Warning,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Issue {
    pub severity: Severity,
    pub code: &'static str,
    pub message: String,
    /// Номер объекта в базе; у нового объекта `None`.
    pub object: Option<i64>,
    /// Клетка `(x, y)`, к которой относится замечание.
    pub cell: Option<(usize, usize)>,
}

/// NPC и инкубаторам нужна проходимая клетка; активные объекты доступны с соседней.
const LIVE_CLASSES: [&str; 5] = [
    "Room::NPC",
    "Room::Incubator",
    "Room::HiddenIncubator",
    "Room::DungeonIncubator",
    "Room::DungeonBossIncubator",
];

/// Классы, которые можно ставить в одну клетку сколько угодно раз.
const STACKABLE_CLASSES: [&str; 2] = ["Room::Tilesprite", "Room::Landscape"];

/// Последняя координата поля 37x37.
const LAST: i64 = SIZE as i64 - 1;

/// Для готовой к игре локации нужно десять стартовых клеток каждого цвета.
const MAX_START_CELLS: usize = 10;

/// Колонка `name` в базе объявлена как `varchar(60)`.
const MAX_NAME: usize = 60;

/// Справочники из базы, с которыми сверяются ссылки комнаты.
///
/// Миры и зоны передаются отдельно и необязательны: у старых вызовов их нет,
/// и тогда проверки ссылок пропускаются.
pub struct KnownRefs<'a> {
    pub rooms: &'a HashSet<i64>,
    /// Миры из таблицы `worlds`; `None` — проверка мира не выполняется.
    pub worlds: Option<&'a HashSet<String>>,
    /// Зоны из таблицы `zones`; `None` — проверка зоны не выполняется.
    pub zones: Option<&'a HashSet<String>>,
}

/// Проверки без обращения к базе: ссылки на миры и зоны не проверяются.
pub fn validate(room: &Room, objects: &[RoomObject], known_rooms: &HashSet<i64>) -> Vec<Issue> {
    let refs = KnownRefs { rooms: known_rooms, worlds: None, zones: None };
    validate_with(room, objects, &refs)
}

/// Полный набор проверок: к номерам комнат добавляются существующие миры и зоны.
pub fn validate_with(room: &Room, objects: &[RoomObject], known: &KnownRefs) -> Vec<Issue> {
    let mut issues = Vec::new();
    check_room(room, known, &mut issues);
    check_cells(room, &mut issues);
    check_start_cells(room, &mut issues);
    check_tiles(room, &mut issues);
    for object in objects {
        check_object(room, object, known.rooms, &mut issues);
    }
    check_duplicates(objects, &mut issues);
    issues
}

fn check_room(room: &Room, known: &KnownRefs, out: &mut Vec<Issue>) {
    if room.name.trim().is_empty() {
        out.push(Issue {
            severity: Severity::Warning,
            code: "room-name-empty",
            message: "название локации пустое".to_owned(),
            object: None,
            cell: None,
        });
    } else if room.name.chars().count() > MAX_NAME {
        out.push(Issue {
            severity: Severity::Error,
            code: "room-name-long",
            message: format!("название длиннее {MAX_NAME} символов"),
            object: None,
            cell: None,
        });
    }

    // Пустой мир сохранение всё равно не пропустит (`Room::check`), поэтому это ошибка.
    if room.world_id.trim().is_empty() {
        out.push(Issue {
            severity: Severity::Error,
            code: "room-world-empty",
            message: "мир не указан".to_owned(),
            object: None,
            cell: None,
        });
    } else if let Some(worlds) = known.worlds
        && !worlds.contains(&room.world_id)
    {
        // В реальной базе есть комнаты с мирами, которых нет в `worlds`;
        // оригинальный редактор их сохранял, поэтому только предупреждение.
        out.push(Issue {
            severity: Severity::Warning,
            code: "room-world-missing",
            message: format!("мир `{}` не найден в базе", room.world_id),
            object: None,
            cell: None,
        });
    }

    if let Some(zone) = room.zone_id.as_deref().filter(|zone| !zone.is_empty())
        && let Some(zones) = known.zones
        && !zones.contains(zone)
    {
        // Висячих ссылок на зоны в базе много, сохранение они не блокируют.
        out.push(Issue {
            severity: Severity::Warning,
            code: "room-zone-missing",
            message: format!("зона `{zone}` не найдена в базе"),
            object: None,
            cell: None,
        });
    }
}

fn check_cells(room: &Room, out: &mut Vec<Issue>) {
    for (index, &kind) in room.cells.iter().enumerate() {
        if kind > 5 {
            out.push(Issue {
                severity: Severity::Error,
                code: "cell-kind",
                message: format!("тип ячейки {kind} больше 5"),
                object: None,
                cell: Some(cell_at(index)),
            });
        }
    }
    if !room.cells.iter().any(|&kind| is_walkable(kind)) {
        out.push(Issue {
            severity: Severity::Warning,
            code: "room-no-walkable-cells",
            message: "нет проходимых клеток: локация не готова к игре".to_owned(),
            object: None,
            cell: None,
        });
    }
}

fn check_start_cells(room: &Room, out: &mut Vec<Issue>) {
    let (blue, red) = room.cells.iter().fold((0, 0), |(blue, red), &kind| match kind {
        3 => (blue + 1, red),
        4 => (blue, red + 1),
        _ => (blue, red),
    });
    for (count, color) in [(blue, "синих"), (red, "красных")] {
        if count > MAX_START_CELLS {
            out.push(Issue {
                severity: Severity::Error,
                code: "start-cells",
                message: format!("{color} стартовых клеток {count}, больше {MAX_START_CELLS}"),
                object: None,
                cell: None,
            });
        } else if count < MAX_START_CELLS {
            out.push(Issue {
                severity: Severity::Warning,
                code: "start-cells-missing",
                message: format!("{color} стартовых клеток {count}, для готовой локации нужно {MAX_START_CELLS}"),
                object: None,
                cell: None,
            });
        }
    }
}

fn check_tiles(room: &Room, out: &mut Vec<Issue>) {
    for (layer, values) in [("tiles", &room.tiles), ("subtiles", &room.subtiles)] {
        for (index, value) in values.iter().enumerate() {
            if !tile_ok(value) {
                out.push(Issue {
                    severity: Severity::Warning,
                    code: "tile-format",
                    message: format!("{layer}: `{value}` не похоже на Имя_кадр_сдвиг"),
                    object: None,
                    cell: Some(cell_at(index)),
                });
            }
        }
    }
}

fn check_object(room: &Room, object: &RoomObject, known_rooms: &HashSet<i64>, out: &mut Vec<Issue>) {
    let id = object.id;
    let class = object.class.as_str();
    let cell = cell_of(object.x(), object.y());

    if cell.is_none() {
        out.push(Issue {
            severity: Severity::Error,
            code: "object-position",
            message: format!("{class}: позиция не задана или вне 0..=36"),
            object: id,
            cell: None,
        });
    }

    // Клетка есть только у объекта с корректной позицией; иначе её проверит object-position.
    if let Some(&kind) = cell.and_then(|(x, y)| room.cells.get(y * SIZE + x))
        && kind <= 1
        && LIVE_CLASSES.contains(&class)
    {
        out.push(Issue {
            severity: Severity::Warning,
            code: "object-blocked",
            message: format!("{class}: стоит на непроходимой клетке (тип {kind})"),
            object: id,
            cell,
        });
    }

    if matches!(class, "Room::Exit" | "Room::InstanceExit") {
        match object.dest_id {
            None => out.push(Issue {
                severity: Severity::Warning,
                code: "exit-no-target",
                message: format!("{class}: не задана локация назначения"),
                object: id,
                cell,
            }),
            Some(dest) if !known_rooms.contains(&dest) => out.push(Issue {
                severity: Severity::Warning,
                code: "exit-target-missing",
                message: format!("{class}: локация назначения {dest} не найдена"),
                object: id,
                cell,
            }),
            Some(_) => {}
        }
    }

    // Координаты назначения проверяются у любого объекта с `dest`, а не только у выходов.
    if let Some(coords) = object.attributes.get("dest").and_then(|dest| dest.get("coords")) {
        let x = coords.get("x").and_then(number);
        let y = coords.get("y").and_then(number);
        if !(x.is_some_and(in_grid) && y.is_some_and(in_grid)) {
            out.push(Issue {
                severity: Severity::Error,
                code: "exit-target-cell",
                message: format!("{class}: клетка назначения вне 0..=36 или не число"),
                object: id,
                cell: None,
            });
        }
    }
}

fn check_duplicates(objects: &[RoomObject], out: &mut Vec<Issue>) {
    let mut groups: BTreeMap<(&str, usize, usize), Vec<&RoomObject>> = BTreeMap::new();
    for object in objects {
        if STACKABLE_CLASSES.contains(&object.class.as_str()) {
            continue;
        }
        if let Some((x, y)) = cell_of(object.x(), object.y()) {
            groups.entry((object.class.as_str(), x, y)).or_default().push(object);
        }
    }
    for (&(class, x, y), group) in &groups {
        if group.len() < 2 {
            continue;
        }
        let ids: Vec<String> = group.iter().map(|o| o.id.map_or("новый".to_owned(), |id| id.to_string())).collect();
        out.push(Issue {
            severity: Severity::Warning,
            code: "duplicate-cell-objects",
            message: format!("{class} в клетке ({x}, {y}): {} объектов: {}", group.len(), ids.join(", ")),
            object: group[0].id,
            cell: Some((x, y)),
        });
    }
}

/// Клетка по индексу слоя `y * SIZE + x`.
fn cell_at(index: usize) -> (usize, usize) {
    (index % SIZE, index / SIZE)
}

fn in_grid(value: i64) -> bool {
    (0..=LAST).contains(&value)
}

fn cell_of(x: Option<i64>, y: Option<i64>) -> Option<(usize, usize)> {
    let (x, y) = (x?, y?);
    (in_grid(x) && in_grid(y)).then_some((x as usize, y as usize))
}

/// Число или строка-число: так координаты лежат в базе.
fn number(value: &Value) -> Option<i64> {
    value.as_i64().or_else(|| value.as_str()?.trim().parse().ok())
}

/// Значение тайла или подтайла: `blank`/`cycle` с любым продолжением, либо `Имя_кадр_сдвиг`, `Имя_кадр`.
fn tile_ok(value: &str) -> bool {
    if value.starts_with("blank") || value.starts_with("cycle") {
        return true;
    }
    let parts: Vec<&str> = value.split('_').collect();
    let (name, frame, shift) = match parts[..] {
        [name, frame] => (name, frame, None),
        [name, frame, shift] => (name, frame, Some(shift)),
        _ => return false,
    };
    !name.is_empty()
        && (frame.is_empty() || is_unsigned(frame))
        && shift.is_none_or(|s| s.is_empty() || is_signed(s))
}

fn is_unsigned(text: &str) -> bool {
    !text.is_empty() && text.bytes().all(|b| b.is_ascii_digit())
}

fn is_signed(text: &str) -> bool {
    is_unsigned(text.strip_prefix(['-', '+']).unwrap_or(text))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn room() -> Room {
        let mut room = Room::blank(1, "Тест", "plot");
        start_cells(&mut room, 10, 10);
        room
    }

    fn object(id: i64, class: &str, x: i64, y: i64) -> RoomObject {
        let mut object = RoomObject::new(1, class, "RoomObject", x, y);
        object.id = Some(id);
        object
    }

    fn known(ids: &[i64]) -> HashSet<i64> {
        ids.iter().copied().collect()
    }

    fn names(values: &[&str]) -> HashSet<String> {
        values.iter().map(|value| (*value).to_owned()).collect()
    }

    fn refs<'a>(rooms: &'a HashSet<i64>, worlds: &'a HashSet<String>, zones: &'a HashSet<String>) -> KnownRefs<'a> {
        KnownRefs { rooms, worlds: Some(worlds), zones: Some(zones) }
    }

    fn codes(issues: &[Issue]) -> Vec<(&'static str, Severity)> {
        issues.iter().map(|i| (i.code, i.severity)).collect()
    }

    #[test]
    fn empty_room_name_warns() {
        let mut room = room();
        room.name = "   ".into();
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("room-name-empty", Severity::Warning)]);
        assert_eq!(issues[0].cell, None);
    }

    #[test]
    fn room_name_fits_varchar_sixty() {
        let mut room = room();
        room.name = "я".repeat(MAX_NAME);
        assert!(validate(&room, &[], &known(&[])).is_empty());
        room.name = "я".repeat(MAX_NAME + 1);
        assert_eq!(codes(&validate(&room, &[], &known(&[]))), [("room-name-long", Severity::Error)]);
    }

    #[test]
    fn world_must_exist_in_base() {
        let rooms = known(&[]);
        let worlds = names(&["plot"]);
        let zones = names(&[]);
        let refs = refs(&rooms, &worlds, &zones);
        assert!(validate_with(&room(), &[], &refs).is_empty());

        let mut missing = room();
        missing.world_id = "нет_такого".into();
        assert_eq!(
            codes(&validate_with(&missing, &[], &refs)),
            [("room-world-missing", Severity::Warning)]
        );
        // Без справочника миров ссылка не проверяется: так работают старые вызовы `validate`.
        assert!(validate(&missing, &[], &rooms).is_empty());

        missing.world_id = "  ".into();
        assert_eq!(codes(&validate_with(&missing, &[], &refs)), [("room-world-empty", Severity::Error)]);
    }

    #[test]
    fn zone_must_exist_when_set() {
        let rooms = known(&[]);
        let worlds = names(&["plot"]);
        let zones = names(&["Лагерь"]);
        let refs = refs(&rooms, &worlds, &zones);
        let mut room = room();
        assert!(validate_with(&room, &[], &refs).is_empty());

        room.zone_id = Some("Лагерь".into());
        assert!(validate_with(&room, &[], &refs).is_empty());

        room.zone_id = Some("Нет такой".into());
        assert_eq!(
            codes(&validate_with(&room, &[], &refs)),
            [("room-zone-missing", Severity::Warning)]
        );

        // Пустая строка — та же отсутствующая зона, предупреждения нет.
        room.zone_id = Some(String::new());
        assert!(validate_with(&room, &[], &refs).is_empty());
    }

    #[test]
    fn object_count_has_no_arbitrary_limit() {
        let objects: Vec<RoomObject> =
            (0..1001).map(|id| object(id, "Room::Tilesprite", 0, 0)).collect();
        assert!(validate(&room(), &objects, &known(&[])).is_empty());
    }

    #[test]
    fn cell_kind_above_five_is_error() {
        let mut room = room();
        room.cells[5 * SIZE + 3] = 5;
        assert!(validate(&room, &[], &known(&[])).is_empty());
        room.cells[5 * SIZE + 3] = 6;
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("cell-kind", Severity::Error)]);
        assert_eq!(issues[0].cell, Some((3, 5)));
    }

    /// Раскладывает по полю `blue` синих и `red` красных стартовых клеток.
    fn start_cells(room: &mut Room, blue: usize, red: usize) {
        room.cells.fill(2);
        for (index, kind) in (0..blue).map(|i| (i, 3)).chain((blue..blue + red).map(|i| (i, 4))) {
            room.cells[index] = kind;
        }
    }

    #[test]
    fn ten_start_cells_of_each_color_is_fine() {
        let mut room = room();
        start_cells(&mut room, 10, 10);
        assert!(validate(&room, &[], &known(&[])).is_empty());
    }

    #[test]
    fn eleven_blue_start_cells_is_error() {
        let mut room = room();
        start_cells(&mut room, 11, 10);
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("start-cells", Severity::Error)]);
        assert_eq!(issues[0].message, "синих стартовых клеток 11, больше 10");
        assert_eq!(issues[0].cell, None);
    }

    #[test]
    fn eleven_red_start_cells_is_error() {
        let mut room = room();
        start_cells(&mut room, 10, 11);
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("start-cells", Severity::Error)]);
        assert_eq!(issues[0].message, "красных стартовых клеток 11, больше 10");
    }

    #[test]
    fn nine_start_cells_of_each_color_warns() {
        let mut room = room();
        start_cells(&mut room, 9, 9);
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("start-cells-missing", Severity::Warning), ("start-cells-missing", Severity::Warning)]);
        assert_eq!(issues[0].message, "синих стартовых клеток 9, для готовой локации нужно 10");
        assert_eq!(issues[1].message, "красных стартовых клеток 9, для готовой локации нужно 10");
    }

    #[test]
    fn each_color_is_checked_independently_when_starts_are_missing() {
        let mut room = room();
        for count in 0..10 {
            for (blue, red, color) in [(count, 10, "синих"), (10, count, "красных")] {
                start_cells(&mut room, blue, red);
                let issues = validate(&room, &[], &known(&[]));
                assert_eq!(codes(&issues), [("start-cells-missing", Severity::Warning)]);
                assert_eq!(issues[0].message, format!("{color} стартовых клеток {count}, для готовой локации нужно 10"));
            }
        }
    }

    #[test]
    fn no_walkable_cells_and_no_starts_warn_without_blocking_a_draft() {
        let mut room = Room::blank(1, "Черновик", "plot");
        for kind in [0, 1] {
            room.cells.fill(kind);
            let issues = validate(&room, &[], &known(&[]));
            assert_eq!(codes(&issues), [
                ("room-no-walkable-cells", Severity::Warning),
                ("start-cells-missing", Severity::Warning),
                ("start-cells-missing", Severity::Warning),
            ]);
            assert!(issues.iter().all(|issue| issue.cell.is_none() && issue.object.is_none()));
        }
    }

    #[test]
    fn every_walkable_cell_kind_removes_no_walkable_cells_warning() {
        let mut room = Room::blank(1, "Черновик", "plot");
        for kind in 2..=5 {
            room.cells[30] = kind;
            assert_eq!(codes(&validate(&room, &[], &known(&[]))), [
                ("start-cells-missing", Severity::Warning),
                ("start-cells-missing", Severity::Warning),
            ]);
        }
    }

    #[test]
    fn unknown_cell_kind_does_not_make_a_room_walkable() {
        let mut room = room();
        room.cells.fill(0);
        room.cells[30] = 6;
        let issues = validate(&room, &[], &known(&[]));
        assert!(issues.iter().any(|issue| issue.code == "cell-kind"));
        assert!(issues.iter().any(|issue| issue.code == "room-no-walkable-cells"));
        room.cells[30] = 2;
        assert!(!validate(&room, &[], &known(&[])).iter().any(|issue| issue.code == "room-no-walkable-cells"));
    }

    #[test]
    fn tile_format_accepts_known_shapes() {
        for ok in ["blank", "blank__0", "blankfoo", "cycle", "cycle_3", "Water_1_-32", "Water_1", "Water__0", "Water_2_+4", "Water_1_"] {
            assert!(tile_ok(ok), "{ok}");
        }
        for bad in ["", "Water", "_1_0", "Water_x_0", "Water_1_x", "Water_1_-", "Water_-1", "Water_1_0_2"] {
            assert!(!tile_ok(bad), "{bad}");
        }
    }

    #[test]
    fn tile_format_warns_on_room_layer() {
        let mut room = room();
        room.tiles[10] = "Water_a_0".into();
        room.subtiles[37] = "Water_1_0".into();
        let issues = validate(&room, &[], &known(&[]));
        assert_eq!(codes(&issues), [("tile-format", Severity::Warning)]);
        assert_eq!(issues[0].cell, Some((10, 0)));
    }

    #[test]
    fn object_position_must_be_inside_grid() {
        let known = known(&[]);
        let edge = object(1, "Room::Landscape", 36, 36);
        assert!(validate(&room(), &[edge], &known).is_empty());
        let outside = object(2, "Room::Landscape", 37, 0);
        assert_eq!(codes(&validate(&room(), &[outside], &known)), [("object-position", Severity::Error)]);
        let mut missing = object(3, "Room::Landscape", 1, 1);
        missing.attributes.remove("coords");
        assert_eq!(codes(&validate(&room(), &[missing], &known)), [("object-position", Severity::Error)]);
    }

    #[test]
    fn live_object_on_impassable_cell_warns() {
        let mut room = room();
        room.cells[4 * SIZE + 4] = 0;
        let known = known(&[]);
        assert_eq!(
            codes(&validate(&room, &[object(1, "Room::NPC", 4, 4)], &known)),
            [("object-blocked", Severity::Warning)]
        );
        room.cells[4 * SIZE + 4] = 2;
        assert!(validate(&room, &[object(1, "Room::NPC", 4, 4)], &known).is_empty());
        // Ландшафт не относится к живым классам, даже на непроходимой клетке.
        room.cells[4 * SIZE + 4] = 0;
        assert!(validate(&room, &[object(1, "Room::Landscape", 4, 4)], &known).is_empty());
    }

    #[test]
    fn interactive_objects_can_stand_on_impassable_cells() {
        let mut room = room();
        let known = known(&[]);
        for class in ["Room::ActiveObject", "Room::ActiveObjectLandscape", "Room::LootObject"] {
            for kind in [0, 1] {
                room.cells[4 * SIZE + 4] = kind;
                assert!(validate(&room, &[object(1, class, 4, 4)], &known).is_empty(), "{class}, тип {kind}");
            }
            let outside = object(1, class, 37, 4);
            assert_eq!(codes(&validate(&room, &[outside], &known)), [("object-position", Severity::Error)]);
        }
    }

    #[test]
    fn all_live_classes_still_need_walkable_cells() {
        let mut room = room();
        let known = known(&[]);
        for class in LIVE_CLASSES {
            for kind in [0, 1] {
                room.cells[4 * SIZE + 4] = kind;
                assert_eq!(codes(&validate(&room, &[object(1, class, 4, 4)], &known)), [("object-blocked", Severity::Warning)]);
            }
            for kind in 2..=5 {
                start_cells(&mut room, if kind == 3 { 9 } else { 10 }, if kind == 4 { 9 } else { 10 });
                room.cells[4 * SIZE + 4] = kind;
                assert!(validate(&room, &[object(1, class, 4, 4)], &known).is_empty(), "{class}, тип {kind}");
            }
        }
    }

    #[test]
    fn exit_needs_existing_target() {
        let known = known(&[1, 2]);
        let mut exit = object(1, "Room::Exit", 1, 1);
        assert_eq!(codes(&validate(&room(), &[exit.clone()], &known)), [("exit-no-target", Severity::Warning)]);
        exit.set_destination(2, 10, 10);
        assert!(validate(&room(), &[exit.clone()], &known).is_empty());
        exit.set_destination(99, 10, 10);
        assert_eq!(codes(&validate(&room(), &[exit], &known)), [("exit-target-missing", Severity::Warning)]);

        let instance = object(2, "Room::InstanceExit", 2, 2);
        assert_eq!(codes(&validate(&room(), &[instance], &known)), [("exit-no-target", Severity::Warning)]);

        // Ландшафт с dest_id не выход: ссылка на чужую комнату его не трогает.
        let mut landscape = object(3, "Room::Landscape", 3, 3);
        landscape.dest_id = Some(99);
        assert!(validate(&room(), &[landscape], &known).is_empty());
    }

    #[test]
    fn exit_target_cell_must_be_inside_grid() {
        let known = known(&[2]);
        let mut exit = object(1, "Room::Exit", 1, 1);
        exit.set_destination(2, 18, 8);
        assert!(validate(&room(), &[exit.clone()], &known).is_empty());
        exit.set_destination(2, 40, 8);
        assert_eq!(codes(&validate(&room(), &[exit.clone()], &known)), [("exit-target-cell", Severity::Error)]);

        // Строка-число читается как число, мусор даёт замечание без паники.
        exit.attributes.insert("dest".into(), json!({ "room_id": "2", "coords": { "x": "12", "y": "abc" } }));
        assert_eq!(codes(&validate(&room(), &[exit.clone()], &known)), [("exit-target-cell", Severity::Error)]);
        exit.attributes.insert("dest".into(), json!({ "room_id": "2", "coords": { "x": "12", "y": "7" } }));
        assert!(validate(&room(), &[exit], &known).is_empty());
    }

    #[test]
    fn duplicate_objects_in_one_cell() {
        let room = room();
        let objects = [
            object(1, "Room::NPC", 5, 5),
            object(2, "Room::NPC", 5, 5),
            object(3, "Room::Tilesprite", 6, 6),
            object(4, "Room::Tilesprite", 6, 6),
            object(5, "Room::Landscape", 7, 7),
            object(6, "Room::Landscape", 7, 7),
            object(7, "Room::NPC", 8, 8),
            object(8, "Room::Incubator", 8, 8),
        ];
        let issues = validate(&room, &objects, &known(&[]));
        assert_eq!(codes(&issues), [("duplicate-cell-objects", Severity::Warning)]);
        assert_eq!(issues[0].object, Some(1));
        assert_eq!(issues[0].cell, Some((5, 5)));
    }

    #[test]
    fn garbage_data_does_not_panic() {
        let mut room = room();
        room.cells.truncate(10);
        room.cells.push(200);
        room.tiles.clear();
        let mut odd = object(1, "Room::Exit", -5, 99);
        odd.attributes.insert("coords".into(), json!({ "x": null, "y": [1] }));
        odd.attributes.insert("dest".into(), json!("строка"));
        let mut odd_dest = object(2, "Room::Exit", 3, 3);
        odd_dest.attributes.insert("dest".into(), json!({ "coords": [1, 2] }));
        odd_dest.dest_id = Some(7);
        let issues = validate(&room, &[odd, odd_dest], &known(&[]));
        assert!(issues.iter().any(|i| i.code == "cell-kind" && i.cell == Some((10, 0))));
    }
}
