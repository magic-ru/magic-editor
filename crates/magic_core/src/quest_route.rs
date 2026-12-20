//! Quest navigation uses the saved drafts, including dialogue links not yet exported.
use rusqlite::{Connection, OpenFlags};
use serde_json::{Value, json};
use std::{
    collections::{BTreeMap, BTreeSet, HashMap, VecDeque},
    path::Path,
};

fn id(v: &Value) -> Option<String> {
    match v {
        Value::String(s) if !s.is_empty() => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

type Records = BTreeMap<String, Value>;

fn load(
    world: &Connection,
    db: &Connection,
    table: &str,
    pk: &str,
    columns: &[&str],
) -> Result<Records, String> {
    let mut drafts = db
        .prepare("SELECT entity_id,attributes FROM entity_drafts WHERE entity_table=?1")
        .map_err(|e| e.to_string())?;
    let mut overlay = drafts
        .query_map([table], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))
        })
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<HashMap<_, _>>>()
        .map_err(|e| e.to_string())?;
    // Only the fixed table and column names below enter this query.
    let fields = columns
        .iter()
        .map(|name| format!("CAST({name} AS TEXT)"))
        .collect::<Vec<_>>()
        .join(",");
    let mut query = world
        .prepare(&format!(
            "SELECT CAST({pk} AS TEXT),CAST(attributes AS TEXT),{fields} FROM {table}"
        ))
        .map_err(|e| e.to_string())?;
    let rows = query
        .query_map([], |r| {
            let key = r.get::<_, String>(0)?;
            let raw = overlay.remove(&key).or(r.get::<_, Option<String>>(1)?);
            let mut row = raw
                .and_then(|s| serde_json::from_str::<Value>(&s).ok())
                .filter(Value::is_object)
                .unwrap_or_else(|| json!({}));
            for (i, col) in columns.iter().enumerate() {
                if row.get(*col).is_none() {
                    row[*col] = json!(r.get::<_, Option<String>>(i + 2)?);
                }
            }
            Ok((key, row))
        })
        .map_err(|e| e.to_string())?;
    rows.collect::<rusqlite::Result<Records>>()
        .map_err(|e| e.to_string())
}

#[derive(Clone)]
struct PathToDialog {
    npc: String,
    room: String,
    answers: Vec<String>,
}

fn paths_from_npcs(
    world: &Connection,
    answers: &Records,
) -> Result<HashMap<String, PathToDialog>, String> {
    let mut edges: HashMap<String, Vec<(&String, String)>> = HashMap::new();
    for (key, a) in answers {
        if matches!(
            a["class"].as_str(),
            Some("NextDialog" | "NextDialogAndTakeItems" | "EnterGroupInstance")
        ) && let (Some(from), Some(to)) =
            (id(&a["dialog_id"]), id(&a["params"]["next_dialog_id"]))
        {
            edges.entry(from).or_default().push((key, to));
        }
    }
    let mut roots=world.prepare("SELECT CAST(json_extract(CAST(o.attributes AS TEXT),'$.dialog') AS TEXT),o.name,r.name
        FROM room_objects o LEFT JOIN rooms r USING(room_id)
        WHERE CASE WHEN json_valid(CAST(o.attributes AS TEXT)) THEN json_extract(CAST(o.attributes AS TEXT),'$.dialog') IS NOT NULL END
        ORDER BY o.object_id").map_err(|e|e.to_string())?;
    let mut queue = roots
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                PathToDialog {
                    npc: r.get::<_, Option<String>>(1)?.unwrap_or_default(),
                    room: r.get::<_, Option<String>>(2)?.unwrap_or_default(),
                    answers: vec![],
                },
            ))
        })
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<VecDeque<_>>>()
        .map_err(|e| e.to_string())?;
    let mut reached = HashMap::new();
    // Multi-source BFS gives one shortest path for each reachable dialogue.
    while let Some((dialog, path)) = queue.pop_front() {
        if reached.contains_key(&dialog) {
            continue;
        }
        for (answer, target) in edges.get(&dialog).into_iter().flatten() {
            if !reached.contains_key(target) {
                let mut next = path.clone();
                next.answers.push((*answer).clone());
                queue.push_back((target.clone(), next));
            }
        }
        reached.insert(dialog, path);
    }
    Ok(reached)
}

fn requirements(a: &Value) -> impl Iterator<Item = &Value> {
    a["reqs"].as_array().into_iter().flatten()
}

pub fn route(source: &Path, db: &Connection, selected: &str) -> Result<Value, String> {
    let world = Connection::open_with_flags(source, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| e.to_string())?;
    let quests = load(&world, db, "quests", "quest_id", &["name"])?;
    if !quests.contains_key(selected) {
        return Err("Задание не найдено".into());
    }
    let dialogs = load(&world, db, "dialogs", "dialog_id", &["npc_name", "name"])?;
    let answers = load(
        &world,
        db,
        "dialog_answers",
        "answer_id",
        &["dialog_id", "text", "class", "quest_id"],
    )?;
    let reached = paths_from_npcs(&world, &answers)?;
    let mut paths = Vec::new();
    let mut previous = BTreeSet::new();
    let mut next = BTreeSet::new();
    let mut included = BTreeSet::new();
    for (key, a) in &answers {
        let Some(dialog) = id(&a["dialog_id"]) else {
            continue;
        };
        let path = reached.get(&dialog);
        let action = a["class"].as_str().unwrap_or_default();
        let gives = matches!(action, "TakeQuest" | "TakeQuestAndInteract");
        let target = id(&a["quest_id"]).unwrap_or_default();
        let chain = path
            .into_iter()
            .flat_map(|p| p.answers.iter())
            .chain(std::iter::once(key));
        if gives {
            for dep in chain
                .clone()
                .flat_map(|k| requirements(&answers[k]))
                .filter(|r| r[0] == "quest_complete")
                .filter_map(|r| id(&r[1]))
            {
                if target == selected && dep != selected {
                    previous.insert(dep.clone());
                }
                if dep == selected && target != selected {
                    next.insert(target.clone());
                }
            }
        }
        let kind = if target == selected && gives {
            "give"
        } else if target == selected && action == "TurninQuest" {
            "turnin"
        } else if requirements(a)
            .any(|r| r[0].as_str().is_some_and(|k| k.starts_with("quest_")) && r[1] == selected)
        {
            "condition"
        } else {
            continue;
        };
        let mut steps = Vec::new();
        for answer_id in chain {
            if kind != "condition" {
                included.insert(answer_id.clone());
            }
            let answer = &answers[answer_id];
            let dialog_id = id(&answer["dialog_id"]).unwrap_or_default();
            let message = dialogs
                .get(&dialog_id)
                .and_then(|d| d["message"].as_str())
                .unwrap_or_default();
            steps.push(json!({"dialogId":dialog_id,"message":message,"answerId":answer_id,
                "text":answer["text"].as_str().unwrap_or_default(),"action":answer["class"].as_str().unwrap_or_default(),
                "requirements":requirements(answer).map(Value::to_string).collect::<Vec<_>>()}));
        }
        let (npc, room) = path
            .map(|p| (p.npc.as_str(), p.room.as_str()))
            .unwrap_or_default();
        paths.push(json!({"kind":kind,"npc":npc,"room":room,"steps":steps}));
    }
    paths.retain(|p| {
        p["kind"] != "condition"
            || !p["steps"]
                .as_array()
                .and_then(|s| s.last())
                .and_then(|s| s["answerId"].as_str())
                .is_some_and(|k| included.contains(k))
    });
    paths.sort_by_key(|p| match p["kind"].as_str() {
        Some("give") => 0,
        Some("turnin") => 1,
        _ => 2,
    });
    let refs = |set: BTreeSet<String>| {
        set.into_iter()
            .filter_map(|q| quests.get(&q).map(|row| json!({"id":q,"name":row["name"]})))
            .collect::<Vec<_>>()
    };
    Ok(json!({"paths":paths,"previous":refs(previous),"next":refs(next)}))
}
#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        fs,
        time::{SystemTime, UNIX_EPOCH},
    };

    fn fixture() -> (std::path::PathBuf, Connection) {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let path = std::env::temp_dir().join(format!("quest-route-{stamp}.db"));
        let w = Connection::open(&path).unwrap();
        w.execute_batch("CREATE TABLE quests(quest_id TEXT,name TEXT,attributes TEXT); CREATE TABLE dialogs(dialog_id INTEGER,npc_name TEXT,name TEXT,attributes TEXT); CREATE TABLE dialog_answers(answer_id INTEGER,dialog_id INTEGER,text TEXT,class TEXT,quest_id TEXT,attributes TEXT); CREATE TABLE room_objects(object_id INTEGER,room_id INTEGER,name TEXT,attributes TEXT); CREATE TABLE rooms(room_id INTEGER,name TEXT); INSERT INTO quests VALUES('q','Quest',NULL); INSERT INTO rooms VALUES(1,'Room'); INSERT INTO room_objects VALUES(9,1,'NPC','{\"dialog\":10}'); INSERT INTO dialogs VALUES(10,'9','start','{\"message\":\"Hello\"}'); INSERT INTO dialogs VALUES(11,'9','finish','{\"message\":\"Done\"}'); INSERT INTO dialog_answers VALUES(20,10,'Continue','NextDialog',NULL,'{\"params\":{\"next_dialog_id\":11}}'); INSERT INTO dialog_answers VALUES(21,11,'Take it','TakeQuest','q',NULL);").unwrap();
        let drafts = Connection::open_in_memory().unwrap();
        drafts.execute_batch("CREATE TABLE entity_drafts(entity_table TEXT,entity_id TEXT,attributes TEXT,revision TEXT,PRIMARY KEY(entity_table,entity_id));").unwrap();
        (path, drafts)
    }

    #[test]
    fn route_follows_next_dialog_from_npc() {
        let (path, drafts) = fixture();
        let result = route(&path, &drafts, "q").unwrap();
        assert_eq!(result["paths"][0]["kind"], "give");
        let ids: Vec<_> = result["paths"][0]["steps"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["answerId"].as_str().unwrap())
            .collect();
        assert_eq!(ids, ["20", "21"]);
        assert_eq!(result["paths"][0]["npc"], "NPC");
        assert_eq!(result["paths"][0]["room"], "Room");
        let _ = fs::remove_file(path);
    }

    #[test]
    fn live_world_has_requested_quest_route() {
        let Ok(path) = std::env::var("MAGIC_WORLD_DB") else {
            return;
        };
        let drafts = Connection::open_in_memory().unwrap();
        drafts.execute_batch("CREATE TABLE entity_drafts(entity_table TEXT,entity_id TEXT,attributes TEXT,revision TEXT,PRIMARY KEY(entity_table,entity_id));").unwrap();
        let result = route(Path::new(&path), &drafts, "d_rashif_jugle").unwrap();
        let all: Vec<String> = result["paths"]
            .as_array()
            .unwrap()
            .iter()
            .flat_map(|p| p["steps"].as_array().unwrap())
            .filter_map(|s| s["answerId"].as_str().map(str::to_owned))
            .collect();
        assert!(all.contains(&"1676".into()));
        assert!(all.contains(&"1678".into()));
        assert!(all.contains(&"1680".into()));
        assert!(all.contains(&"1677".into()));
        assert!(all.contains(&"1682".into()));
        assert!(all.contains(&"2269".into()));
        assert!(
            result["previous"]
                .as_array()
                .unwrap()
                .iter()
                .any(|q| q["id"] == "hemit_tigrmedus")
        );
    }
}
