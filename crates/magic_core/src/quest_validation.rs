//! Validation for quest and dialog drafts against the post-draft SQLite snapshot.
use rusqlite::{Connection, OptionalExtension};
use serde_json::Value;

const TASK_CLASSES: [&str; 20] = [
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

pub fn validate(db: &Connection, table: &str, id: &str, attrs: &Value) -> Result<(), String> {
    match table {
        "quests" => validate_quest(db, id, attrs),
        "dialogs" => validate_dialog(db, id, attrs),
        "dialog_answers" => validate_answer(db, attrs),
        _ => Ok(()),
    }
}
fn exists(db: &Connection, table: &str, key: &str, value: &str) -> Result<bool, String> {
    let sql = format!("SELECT 1 FROM {table} WHERE {key}=?1 LIMIT 1");
    db.query_row(&sql, [value], |r| r.get::<_, i64>(0))
        .optional()
        .map(|v| v.is_some())
        .map_err(|e| e.to_string())
}
fn id_value(v: &Value) -> Option<String> {
    match v {
        Value::String(s) if !s.trim().is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}
fn field_id(a: &Value, k: &str) -> Option<String> {
    a.get(k).and_then(id_value)
}
fn refcheck(
    db: &Connection,
    t: &str,
    k: &str,
    v: Option<String>,
    label: &str,
) -> Result<(), String> {
    if let Some(v) = v
        && !exists(db, t, k, &v)?
    {
        return Err(format!("ссылка на {label} `{v}` не найдена"));
    }
    Ok(())
}
fn validate_dialog(db: &Connection, id: &str, a: &Value) -> Result<(), String> {
    let parent = field_id(a, "parent_id");
    refcheck(
        db,
        "dialogs",
        "dialog_id",
        parent.clone(),
        "родительский диалог",
    )?;
    let mut current = parent;
    let mut seen = vec![id.to_owned()];
    while let Some(v) = current {
        if seen.contains(&v) {
            return Err("обнаружен цикл родителей диалогов".into());
        }
        seen.push(v.clone());
        current = db
            .query_row(
                "SELECT CAST(json_extract(CAST(attributes AS TEXT),'$.parent_id') AS TEXT) FROM dialogs WHERE dialog_id=?1",
                [v],
                |r| r.get::<_, Option<String>>(0),
            )
            .optional()
            .map_err(|e| e.to_string())?
            .flatten();
    }
    Ok(())
}
fn validate_answer(db: &Connection, a: &Value) -> Result<(), String> {
    refcheck(
        db,
        "dialogs",
        "dialog_id",
        field_id(a, "dialog_id"),
        "диалог",
    )?;
    let class = a.get("class").and_then(Value::as_str).unwrap_or("");
    if matches!(class, "TakeQuest" | "TurninQuest" | "TakeQuestAndInteract") {
        refcheck(db, "quests", "quest_id", field_id(a, "quest_id"), "задание")?;
        if field_id(a, "quest_id").is_none() {
            return Err(format!("для {class} требуется quest_id"));
        }
    }
    if matches!(class, "NextDialog" | "NextDialogAndTakeItems") {
        let target = a.pointer("/params/next_dialog_id").and_then(id_value);
        refcheck(db, "dialogs", "dialog_id", target.clone(), "целевой диалог")?;
        if target.is_none() {
            return Err("для NextDialog требуется params.next_dialog_id".into());
        }
    }
    if let Some(reqs) = a.get("reqs").and_then(Value::as_array) {
        for req in reqs {
            let Some(pair) = req.as_array() else { continue };
            let Some(kind) = pair.first().and_then(Value::as_str) else {
                continue;
            };
            if QUEST_REQS.contains(&kind) {
                refcheck(
                    db,
                    "quests",
                    "quest_id",
                    pair.get(1).and_then(id_value),
                    "задание в требовании",
                )?;
                if pair.get(1).and_then(id_value).is_none() {
                    return Err(format!("для требования {kind} требуется ID задания"));
                }
            }
        }
    }
    Ok(())
}
const QUEST_REQS: [&str; 14] = [
    "quest_exist",
    "quest_exists",
    "quest_not_taken",
    "quest_not_taken_or_complete",
    "quest_ready",
    "quest_taken",
    "quest_taken_or_ready",
    "quest_ready_or_complete",
    "quest_completed",
    "quest_complete",
    "quest_not_complete",
    "task_done",
    "task_not_done",
    "quest_not_completed",
];
fn validate_quest(db: &Connection, _id: &str, a: &Value) -> Result<(), String> {
    if let Some(v) = a.get("expire_minutes").filter(|v| !v.is_null()) {
        let n = v
            .as_f64()
            .or_else(|| v.as_str().and_then(|s| s.trim().parse::<f64>().ok()))
            .ok_or("expire_minutes должен быть числом или null")?;
        if !n.is_finite() || n < 0.0 {
            return Err("expire_minutes не может быть отрицательным или бесконечным".into());
        }
    }
    let Some(tasks) = a.get("tasks").and_then(Value::as_array) else {
        return Err("у задания должен быть массив tasks".into());
    };
    let count = tasks.len();
    let mut edges = vec![Vec::<usize>::new(); count];
    for (i, t) in tasks.iter().enumerate() {
        let class = t.get("class").and_then(Value::as_str).unwrap_or("");
        if class == "AbilityFight" {
            return Err("тип задачи AbilityFight не поддерживается сервером".into());
        }
        if !TASK_CLASSES.contains(&class) {
            return Err(format!("неподдерживаемый тип задачи `{class}`"));
        }
        if let Some(parents) = t.get("parents").filter(|p| !p.is_null()) {
            let Some(parents) = parents.as_array() else {
                return Err(format!("tasks[{i}].parents должен быть массивом индексов"));
            };
            for p in parents {
                let n = p
                    .as_u64()
                    .and_then(|n| usize::try_from(n).ok())
                    .or_else(|| p.as_str().and_then(|s| s.parse().ok()))
                    .ok_or_else(|| format!("tasks[{i}].parents содержит неверный индекс"))?;
                if n >= count {
                    return Err(format!(
                        "tasks[{i}].parents: индекс {n} вне диапазона 0..{count}"
                    ));
                }
                edges[i].push(n)
            }
        }
        if matches!(class, "CollectQuest" | "CollectHiddenQuest" | "WearItem")
            && t.get("item_id").and_then(id_value).is_none()
        {
            return Err(format!("tasks[{i}] требует item_id"));
        }
        if let Some(item) = t.get("item_id").and_then(id_value)
            && !(item == "0" && matches!(class, "BuyItem" | "SellItem" | "ItemAdd"))
        {
            refcheck(db, "items", "item_id", Some(item), "предмет задачи")?
        }
        if let Some(limit) = t.get("limit").filter(|v| !v.is_null()) {
            let n = limit
                .as_f64()
                .or_else(|| limit.as_str().and_then(|s| s.parse().ok()))
                .ok_or_else(|| format!("tasks[{i}].limit должен быть числом"))?;
            if !n.is_finite() || n.fract() != 0.0 || n <= 0.0 {
                return Err(format!(
                    "tasks[{i}].limit должен быть положительным целым числом"
                ));
            }
        }
    }
    let mut state = vec![0u8; count];
    for i in 0..count {
        if cycle(i, &edges, &mut state) {
            return Err("обнаружен цикл зависимостей tasks.parents".into());
        }
    }
    let items = a["reward"]["items"].as_array().into_iter().flatten();
    let alternatives = a["reward"]["alter"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_array)
        .flatten();
    for item in items.chain(alternatives) {
        let spec = id_value(item).ok_or("неверный предмет награды")?;
        let (proto, count) = spec.split_once('x').unwrap_or((&spec, "1"));
        if count.parse::<u32>().ok().is_none_or(|n| n == 0) {
            return Err(format!("неверное количество в награде {spec}"));
        }
        refcheck(
            db,
            "items",
            "item_id",
            Some(proto.to_owned()),
            "предмет награды",
        )?;
    }
    Ok(())
}
fn cycle(i: usize, e: &[Vec<usize>], state: &mut [u8]) -> bool {
    if state[i] == 1 {
        return true;
    }
    if state[i] == 2 {
        return false;
    }
    state[i] = 1;
    for &j in &e[i] {
        if cycle(j, e, state) {
            return true;
        }
    }
    state[i] = 2;
    false
}
#[cfg(test)]
mod tests {
    use super::*;
    fn db() -> Connection {
        let d = Connection::open_in_memory().unwrap();
        d.execute_batch("CREATE TABLE quests(quest_id TEXT PRIMARY KEY,attributes TEXT); CREATE TABLE dialogs(dialog_id INTEGER PRIMARY KEY,attributes TEXT); CREATE TABLE dialog_answers(answer_id INTEGER PRIMARY KEY); CREATE TABLE items(item_id INTEGER PRIMARY KEY);").unwrap();
        d.execute("INSERT INTO quests VALUES('q1','{}')", [])
            .unwrap();
        d.execute("INSERT INTO dialogs VALUES(1,'{}')", []).unwrap();
        d.execute("INSERT INTO items VALUES(7)", []).unwrap();
        d
    }
    #[test]
    fn accepts_empty_and_positive_editor_values() {
        let d = db();
        for v in [
            Value::Null,
            serde_json::json!(0),
            serde_json::json!(0.01),
            serde_json::json!("0.02"),
            serde_json::json!("1200"),
        ] {
            assert!(
                validate(
                    &d,
                    "quests",
                    "q1",
                    &serde_json::json!({"expire_minutes":v,"tasks":[]})
                )
                .is_ok()
            )
        }
        assert!(validate(&d,"quests","q1",&serde_json::json!({"tasks":[{"class":"CollectQuest","item_id":7,"parents":[]}],"reward":{"items":["7x3"]}})).is_ok())
    }
    #[test]
    fn rejects_bad_durations_unknown_classes_bad_parent_indices_and_cycles() {
        let d = db();
        for v in [serde_json::json!(-1), serde_json::json!("nope")] {
            assert!(
                validate(
                    &d,
                    "quests",
                    "q1",
                    &serde_json::json!({"expire_minutes":v,"tasks":[]})
                )
                .is_err()
            )
        }
        assert!(
            validate(
                &d,
                "quests",
                "q1",
                &serde_json::json!({"tasks":[{"class":"wat"}]})
            )
            .is_err()
        );
        assert!(
            validate(
                &d,
                "quests",
                "q1",
                &serde_json::json!({"tasks":[{"class":"Map","parents":[1]}]})
            )
            .is_err()
        );
        assert!(validate(&d,"quests","q1",&serde_json::json!({"tasks":[{"class":"Map","parents":[1]},{"class":"Map","parents":[0]}]})).is_err());
        assert!(
            validate(
                &d,
                "quests",
                "q1",
                &serde_json::json!({"tasks":[{"class":"AbilityFight"}]})
            )
            .unwrap_err()
            .contains("AbilityFight")
        )
    }
    #[test]
    fn checks_answer_references_and_required_ids() {
        let d = db();
        assert!(
            validate(
                &d,
                "dialog_answers",
                "1",
                &serde_json::json!({"dialog_id":1,"class":"TakeQuest","quest_id":"q1"})
            )
            .is_ok()
        );
        assert!(
            validate(
                &d,
                "dialog_answers",
                "1",
                &serde_json::json!({"dialog_id":"1","class":"TakeQuest"})
            )
            .is_err()
        );
        assert!(validate(&d,"dialog_answers","1",&serde_json::json!({"dialog_id":1,"class":"NextDialog","params":{"next_dialog_id":9}})).is_err());
        assert!(
            validate(
                &d,
                "dialog_answers",
                "1",
                &serde_json::json!({"dialog_id":1,"reqs":[["quest_complete","missing"]]})
            )
            .is_err()
        )
    }
    #[test]
    fn validates_world_data_when_requested() {
        let Some(path) = std::env::var_os("MAGIC_WORLD_DB") else {
            return;
        };
        let d =
            Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        for q in ["d_rashif_jugle", "q1"] {
            let a: Value = d
                .query_row(
                    "SELECT attributes FROM quests WHERE quest_id=?1",
                    [q],
                    |r| r.get::<_, String>(0),
                )
                .map(|s| serde_json::from_str(&s).unwrap())
                .unwrap();
            assert!(validate(&d, "quests", q, &a).is_ok(), "{q}")
        }
        for id in [1676, 1680, 1682] {
            let a: Value = d
                .query_row(
                    "SELECT attributes FROM dialog_answers WHERE answer_id=?1",
                    [id],
                    |r| r.get::<_, String>(0),
                )
                .map(|s| serde_json::from_str(&s).unwrap())
                .unwrap();
            assert!(
                validate(&d, "dialog_answers", &id.to_string(), &a).is_ok(),
                "{id}"
            )
        }
    }
}
