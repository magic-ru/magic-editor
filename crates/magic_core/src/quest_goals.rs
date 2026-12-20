//! Compilation of objective drafts using the Classic quest task semantics.
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};

const KINDS: [&str; 20] = [
    "CollectQuest",
    "CollectHiddenQuest",
    "BuyItem",
    "WearItem",
    "SellItem",
    "ItemAdd",
    "ItemUpgrade",
    "Dialog",
    "FindLocation",
    "Map",
    "KillMob",
    "KillMobLevel",
    "AbilityQuest",
    "SpellUpgrade",
    "PartArena",
    "WinArena",
    "WinArenaRow",
    "PartTourney",
    "WinTourney",
    "PrizeTourney",
];
fn s<'a>(v: &'a Value, k: &str) -> Result<&'a str, String> {
    v.get(k)
        .and_then(Value::as_str)
        .filter(|x| !x.trim().is_empty())
        .ok_or_else(|| format!("{k}: укажите значение"))
}
fn n(v: &Value, k: &str, default: i64, min: i64, max: i64) -> Result<i64, String> {
    let x = match v.get(k) {
        None => default,
        Some(value) => value
            .as_i64()
            .ok_or_else(|| format!("{k}: нужно целое число"))?,
    };
    if (min..=max).contains(&x) {
        Ok(x)
    } else {
        Err(format!("{k}: значение должно быть от {min} до {max}"))
    }
}
fn exists(db: &Connection, table: &str, key: &str, id: &str) -> Result<bool, String> {
    db.query_row(
        &format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE {key}=?1)"),
        [id],
        |r| r.get(0),
    )
    .map_err(|e| e.to_string())
}
fn id(v: &Value, key: &str, table: &str, col: &str, db: &Connection) -> Result<i64, String> {
    let raw = v.get(key).ok_or_else(|| format!("{key}: не задана цель"))?;
    let x = raw
        .as_str()
        .and_then(|s| s.parse::<i64>().ok())
        .or_else(|| raw.as_i64())
        .ok_or(format!("{key}: неверный ID"))?;
    if x <= 0 || !exists(db, table, col, &x.to_string())? {
        return Err(format!("{key}: цель {x} не найдена"));
    }
    Ok(x)
}

pub(crate) fn regular_item(db: &Connection, raw: &str, equipment: bool) -> Result<i64, String> {
    let item = raw
        .parse::<i64>()
        .ok()
        .filter(|n| *n > 0)
        .ok_or("Укажите номер предмета")?;
    let class: String = db
        .query_row("SELECT class FROM items WHERE item_id=?1", [item], |r| {
            r.get(0)
        })
        .optional()
        .map_err(|e| e.to_string())?
        .ok_or("Предмет не найден в каталоге")?;
    if matches!(class.as_str(), "Item::Money" | "Item::QuestItem") {
        return Err("Выберите обычный предмет".into());
    }
    if equipment && class != "Item::Equipment" {
        return Err("Надеть можно только предмет экипировки".into());
    }
    Ok(item)
}

/// Validates and converts draft objectives to Classic task records.
pub fn compile(db: &Connection, project: &Value) -> Result<Vec<Value>, String> {
    let list = project["objectives"]
        .as_array()
        .ok_or("objectives: ожидался список")?;
    if list.is_empty() || list.len() > 12 {
        return Err("Нужно от 1 до 12 целей".into());
    }
    let mut out = Vec::new();
    for (i, o) in list.iter().enumerate() {
        let kind = s(o, "kind")?;
        if !KINDS.contains(&kind) {
            return Err(format!("Цель {}: неизвестный тип", i + 1));
        }
        let name = s(o, "label")?;
        let limit = n(o, "count", 1, 1, 1_000_000)?;
        if name.chars().count() > 300 {
            return Err(format!("Слишком длинное название цели {}", i + 1));
        }
        let counted = matches!(
            kind,
            "CollectQuest"
                | "CollectHiddenQuest"
                | "KillMob"
                | "KillMobLevel"
                | "AbilityQuest"
                | "ItemAdd"
                | "BuyItem"
                | "SellItem"
                | "PartArena"
                | "WinArenaRow"
        );
        if !counted && limit != 1 {
            return Err(format!("Цель {} выполняется один раз", i + 1));
        }
        let mut task = json!({"class":kind,"name":name,"count":0,"done":0,"generated":0});
        if counted || kind == "FindLocation" {
            task["limit"] = json!(limit);
        }
        match kind {
            "AbilityQuest" => {
                let skill = s(o, "target")?;
                if list.iter().filter(|v| v["kind"] == "AbilityQuest").count() != 1 {
                    return Err("Одно задание можно связать только с одним боевым умением".into());
                }
                crate::quest_abilities::validate(db, skill)?;
                if o["monster"].as_str().is_some_and(|m| !m.is_empty()) {
                    let target = id(o, "monster", "monsters", "monster_id", db)?;
                    task["object_id"] = json!([target]);
                }
            }
            "CollectQuest" | "CollectHiddenQuest" => {
                let item = id(o, "target", "items", "item_id", db)?;
                let class: String = db
                    .query_row("SELECT class FROM items WHERE item_id=?1", [item], |r| {
                        r.get(0)
                    })
                    .map_err(|e| e.to_string())?;
                if class != "Item::QuestItem" {
                    return Err("Для сбора нужен предмет квестового типа".into());
                }
                let monster = id(o, "monster", "monsters", "monster_id", db)?;
                let prob = n(o, "probability", 100, 1, 100)?;
                task["item_id"] = json!(item);
                task["object_id"] = json!([monster]);
                task["prob"] = json!(prob);
            }
            "BuyItem" | "SellItem" | "WearItem" | "ItemAdd" => {
                let item = regular_item(db, s(o, "target")?, kind == "WearItem")?;
                task["item_id"] = json!(item);
            }
            "FindLocation" => {
                let room = id(o, "target", "rooms", "room_id", db)?;
                task["object_id"] = json!(room);
                task["compass_room"] = json!(room);
            }
            "KillMob" => {
                let target = id(o, "target", "monsters", "monster_id", db)?;
                task["object_id"] = json!([target]);
            }
            "KillMobLevel" => task["level_diff"] = json!(n(o, "levelDiff", 0, 0, 1000)?),
            "Dialog" => {
                let npc = id(o, "target", "room_objects", "object_id", db)?;
                let root: bool = db.query_row("SELECT EXISTS(SELECT 1 FROM room_objects o JOIN dialogs d ON d.dialog_id=json_extract(CAST(o.attributes AS TEXT),'$.dialog') WHERE o.object_id=?1 AND o.class='Room::NPC' AND coalesce(o.hidden,0)=0)",[npc],|r|r.get(0)).map_err(|e|e.to_string())?;
                if !root {
                    return Err("Выберите видимого NPC с доступным корневым диалогом".into());
                }
                let line = s(o, "line")?;
                task["object_id"] = json!(npc);
                if line.chars().count() > 300 {
                    return Err("Слишком длинный ответ игрока".into());
                }
            }
            _ => {}
        }
        out.push(task);
    }
    Ok(out)
}

/// Adds quest gated answers to the selected NPC's existing root dialog.
pub fn install_dialogs(
    db: &Connection,
    id: &str,
    project: &Value,
    base: i64,
) -> Result<(), String> {
    let objectives = project["objectives"]
        .as_array()
        .ok_or("objectives: ожидался список")?;
    for (i, o) in objectives
        .iter()
        .enumerate()
        .filter(|(_, o)| o["kind"] == "Dialog")
    {
        let npc = o["target"]
            .as_str()
            .map(str::to_owned)
            .or_else(|| o["target"].as_i64().map(|x| x.to_string()))
            .ok_or("Dialog target: неверный ID")?;
        let line = s(o, "line")?;
        let aid = base + 800 + i as i64;
        let root: Option<i64> = db.query_row("SELECT d.dialog_id FROM room_objects o JOIN dialogs d ON d.dialog_id=json_extract(CAST(o.attributes AS TEXT),'$.dialog') WHERE o.object_id=?1 AND o.class='Room::NPC' AND coalesce(o.hidden,0)=0",[npc],|r|r.get(0)).optional().map_err(|e|e.to_string())?;
        let root = root.ok_or("Выберите видимого NPC с доступным корневым диалогом")?;
        let taken: bool = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM dialog_answers WHERE answer_id=?1)",
                [aid],
                |r| r.get(0),
            )
            .map_err(|e| e.to_string())?;
        if taken {
            return Err("ID ответа цели разговора уже занят".into());
        }
        let reqs = json!([["quest_taken", id]]);
        let aa = json!({"schema":"DialogAnswer","answer_id":aid.to_string(),"dialog_id":root.to_string(),"text":line,"class":null,"quest_id":null,"quest_event":id,"reqs":reqs,"params":null});
        db.execute("INSERT INTO dialog_answers(answer_id,dialog_id,text,class,quest_id,schema,attributes,test) VALUES(?1,?2,?3,NULL,NULL,'DialogAnswer',?4,'')",params![aid,root,line,aa.to_string()]).map_err(|e|e.to_string())?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn quest_items_and_money_cannot_be_used_as_regular_items() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE items(item_id INTEGER,class TEXT);
            INSERT INTO items VALUES(1,'Item::QuestItem'),(2,'Item::Money'),(3,'Item::Equipment'),(4,'Item::Food');").unwrap();
        for kind in ["BuyItem", "SellItem", "WearItem", "ItemAdd"] {
            for target in ["1", "2"] {
                let p = json!({"objectives":[{"kind":kind,"label":"Предмет","target":target}]});
                assert!(compile(&db, &p).is_err());
            }
        }
        assert_eq!(regular_item(&db, "3", true).unwrap(), 3);
        assert!(regular_item(&db, "4", true).is_err());
        assert_eq!(regular_item(&db, "4", false).unwrap(), 4);
    }

    #[test]
    fn compiles_supported_simple_and_targeted_goals() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE items(item_id INTEGER,class TEXT);CREATE TABLE monsters(monster_id INTEGER);CREATE TABLE rooms(room_id INTEGER);CREATE TABLE dialogs(dialog_id INTEGER);CREATE TABLE room_objects(object_id INTEGER,class TEXT,hidden INTEGER,name TEXT,attributes TEXT);INSERT INTO dialogs VALUES(12);INSERT INTO items VALUES(7,'Item::QuestItem');INSERT INTO monsters VALUES(8);INSERT INTO rooms VALUES(9);INSERT INTO room_objects VALUES(10,'Room::NPC',0,'NPC','{\"dialog\":12}');").unwrap();
        let p = json!({"objectives":[{"kind":"CollectQuest","label":"Найти","target":"7","monster":"8","probability":40,"count":2},{"kind":"Dialog","label":"Спросить","target":"10","line":"Что случилось?"},{"kind":"Map","label":"Открыть карту"},{"kind":"KillMobLevel","label":"Победить","levelDiff":3}]});
        let got = compile(&db, &p).unwrap();
        assert_eq!(got[0]["object_id"], json!([8]));
        assert_eq!(got[0]["prob"], 40);
        // Dialog answers are installed separately by the writer.
        assert_eq!(got[1]["object_id"], 10);
        assert_eq!(got[2]["class"], "Map");
        assert_eq!(got[3]["level_diff"], 3);
    }
    #[test]
    fn hidden_collect_uses_the_inherited_collect_semantics() {
        let db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE items(item_id INTEGER,class TEXT);CREATE TABLE monsters(monster_id INTEGER);INSERT INTO items VALUES(7,'Item::QuestItem');INSERT INTO monsters VALUES(8);").unwrap();
        let p = json!({"objectives":[{"kind":"CollectHiddenQuest","label":"Скрытое","target":"7","monster":"8"}]});
        let got = compile(&db, &p).unwrap();
        assert_eq!(got[0]["class"], "CollectHiddenQuest");
        assert_eq!(got[0]["object_id"], json!([8]));
    }
}
