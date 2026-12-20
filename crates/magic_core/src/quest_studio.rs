//! Named quest drafts. Engine records are created only in the exported snapshot.
use rusqlite::{Connection, OpenFlags, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::{HashMap, HashSet},
    path::Path,
};

pub(crate) fn initialize(db: &Connection) -> rusqlite::Result<()> {
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS quest_projects(
        slot INTEGER PRIMARY KEY AUTOINCREMENT, id TEXT UNIQUE NOT NULL,
        project TEXT NOT NULL, revision TEXT NOT NULL, roots TEXT NOT NULL);",
    )
}

fn world(source: &Path) -> Result<Connection, String> {
    Connection::open_with_flags(source, OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(|e| e.to_string())
}

const NPCS: &str =
    "SELECT CAST(o.object_id AS TEXT),o.name,coalesce(r.name,''),CAST(d.dialog_id AS TEXT)
 FROM room_objects o JOIN rooms r USING(room_id)
 JOIN dialogs d ON d.dialog_id=json_extract(CAST(o.attributes AS TEXT),'$.dialog')
 WHERE o.class='Room::NPC' AND coalesce(o.hidden,0)=0
 AND d.dialog_id NOT IN (
   SELECT CAST(json_extract(CAST(attributes AS TEXT),'$.dialog') AS INTEGER) AS root
   FROM room_objects WHERE class='Room::NPC' AND root IS NOT NULL GROUP BY root HAVING count(*)>1
 ) ORDER BY o.name,o.object_id";

fn choices(db: &Connection, sql: &str) -> Result<Vec<Value>, String> {
    let mut statement = db.prepare(sql).map_err(|e| e.to_string())?;
    let rows=statement.query_map([],|r|{
        Ok(json!({"id":r.get::<_,String>(0)?,"name":r.get::<_,Option<String>>(1)?.unwrap_or_default(),
          "detail":r.get::<_,Option<String>>(2)?.unwrap_or_default(),"icon":r.get::<_,Option<String>>(3)?, "kind":if r.as_ref().column_count()>4 {r.get::<_,Option<String>>(4)?}else{None}}))
    }).map_err(|e|e.to_string())?;
    rows.collect::<rusqlite::Result<Vec<_>>>()
        .map_err(|e| e.to_string())
}

pub fn catalog(source: &Path) -> Result<Value, String> {
    let w = world(source)?;
    let npcs = choices(&w, NPCS)?;
    let rooms = choices(
        &w,
        "SELECT CAST(room_id AS TEXT),name,zone_id,NULL FROM rooms ORDER BY name",
    )?;
    let monsters = choices(
        &w,
        "SELECT CAST(monster_id AS TEXT),name,NULL,NULL FROM monsters ORDER BY name",
    )?;
    let items = choices(
        &w,
        "SELECT CAST(item_id AS TEXT),name,NULL,json_extract(CAST(attributes AS TEXT),'$.icon'),class FROM items WHERE class NOT IN ('Item::Money','Item::QuestItem') ORDER BY name",
    )?;
    let quests = choices(
        &w,
        "SELECT quest_id,name,NULL,NULL FROM quests ORDER BY name",
    )?;
    Ok(json!({"npcs":npcs,"rooms":rooms,"monsters":monsters,"items":items,"quests":quests}))
}

pub fn list(db: &Connection) -> Result<Value, String> {
    let mut stmt = db
        .prepare("SELECT id,project,revision FROM quest_projects ORDER BY slot DESC")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut projects = Vec::new();
    for row in rows {
        let (id, content, revision) = row.map_err(|e| e.to_string())?;
        let project: Value = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        projects.push(json!({"id":id,"revision":revision,"project":project}));
    }
    Ok(Value::Array(projects))
}

fn text<'a>(v: &'a Value, key: &str, max: usize) -> Result<&'a str, String> {
    v[key]
        .as_str()
        .filter(|s| !s.trim().is_empty() && s.chars().count() <= max && !s.contains('\0'))
        .ok_or_else(|| format!("Поле {key} должно содержать от 1 до {max} символов"))
}
fn number(v: &Value, key: &str, min: i64, max: i64) -> Result<i64, String> {
    v[key]
        .as_i64()
        .filter(|n| (min..=max).contains(n))
        .ok_or_else(|| format!("Поле {key} должно быть от {min} до {max}"))
}
fn rows<'a>(v: &'a Value, key: &str, min: usize, max: usize) -> Result<&'a Vec<Value>, String> {
    v[key]
        .as_array()
        .filter(|a| (min..=max).contains(&a.len()))
        .ok_or_else(|| format!("Число записей {key} должно быть от {min} до {max}"))
}
fn exists(db: &Connection, table: &str, key: &str, id: &str) -> Result<bool, String> {
    // Table and column names are constants in the match below.
    db.query_row(
        &format!("SELECT EXISTS(SELECT 1 FROM {table} WHERE {key}=?1)"),
        [id],
        |r| r.get(0),
    )
    .map_err(|e| e.to_string())
}

fn target(db: &Connection, kind: &str, id: &str) -> Result<(), String> {
    let (table, key) = match kind {
        "FindLocation" => ("rooms", "room_id"),
        "KillMob" => ("monsters", "monster_id"),
        "WearItem" | "BuyItem" | "SellItem" | "ItemAdd" | "reward" => ("items", "item_id"),
        _ => return Err("Неизвестный тип цели".into()),
    };
    if !id.parse::<i32>().is_ok_and(|n| n > 0) || !exists(db, table, key, id)? {
        return Err(format!("В каталоге нет цели {id}"));
    }
    if table == "items" {
        let class: String = db
            .query_row("SELECT class FROM items WHERE item_id=?1", [id], |r| {
                r.get(0)
            })
            .map_err(|e| e.to_string())?;
        if matches!(class.as_str(), "Item::QuestItem" | "Item::Money")
            || (kind == "WearItem" && class != "Item::Equipment")
        {
            return Err("Предмет не подходит для выбранного действия".into());
        }
    }
    Ok(())
}

pub(crate) fn validate(
    w: &Connection,
    id: &str,
    p: &Value,
    known: &HashMap<String, String>,
) -> Result<String, String> {
    if id.is_empty()
        || id.len() > 30
        || !id.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
        || exists(w, "quests", "quest_id", id)?
    {
        return Err("Идентификатор задания недоступен. Создайте новый черновик.".into());
    }
    text(p, "title", 60)?;
    text(p, "description", 4096)?;
    for key in ["offer", "turnIn", "claim"] {
        text(p, key, 300)?;
    }
    for key in ["startText", "finishText"] {
        text(p, key, 4096)?;
    }
    number(p, "minLevel", 1, 1000)?;
    if !p["interval"]
        .as_f64()
        .is_some_and(|n| n.is_finite() && n >= 0.0 && n <= i32::MAX as f64)
    {
        return Err("Проверьте интервал повтора".into());
    }
    let mut previous = p["previous"].as_str().ok_or("Не указан предыдущий квест")?;
    let mut seen = HashSet::from([id]);
    while !previous.is_empty() {
        if !seen.insert(previous) {
            return Err("Циклическая зависимость заданий".into());
        }
        if let Some(parent) = known.get(previous) {
            previous = parent;
        } else if exists(w, "quests", "quest_id", previous)? {
            break;
        } else {
            return Err("Предыдущее задание не найдено".into());
        }
    }
    let npcs = choices(w, NPCS)?;
    let mut roots = Vec::new();
    for key in ["giver", "finisher"] {
        let npc = npcs
            .iter()
            .find(|npc| npc["id"] == p[key])
            .ok_or("Нужен доступный NPC с диалогом")?;
        roots.push(json!([npc["id"], npc["icon"]]));
    }
    let answers = rows(p, "answers", 1, 8)?;
    let mut has_accept = false;
    let mut labels = HashSet::new();
    for answer in answers {
        let label = text(answer, "text", 300)?;
        if !labels.insert(label.trim().to_lowercase()) {
            return Err("Варианты ответа должны отличаться".into());
        }
        match answer["action"].as_str() {
            Some("accept") => has_accept = true,
            Some("exit") => {}
            Some("more") => {
                text(answer, "reply", 4096)?;
            }
            _ => return Err("Неизвестное действие ответа".into()),
        }
    }
    if !has_accept {
        return Err("Добавьте ответ для принятия задания".into());
    }
    for objective in rows(p, "objectives", 1, 12)? {
        let kind = text(objective, "kind", 32)?;
        text(objective, "label", 300)?;
        number(
            objective,
            "count",
            1,
            if matches!(kind, "Map" | "FindLocation" | "WearItem") {
                1
            } else {
                1_000_000
            },
        )?;
        if kind != "Map" {
            target(w, kind, text(objective, "target", 12)?)?;
        }
    }
    let reward = &p["reward"];
    for field in ["money", "exp", "honour"] {
        number(reward, field, 0, i32::MAX.into())?;
    }
    for item in rows(reward, "items", 0, 8)? {
        let item_id = text(item, "id", 12)?;
        target(w, "reward", item_id)?;
        number(item, "count", 1, 10000)?;
    }
    Ok(json!(roots).to_string())
}

pub(crate) fn dependencies(db: &Connection) -> Result<HashMap<String, String>, String> {
    let mut stmt = db
        .prepare("SELECT id,json_extract(project,'$.previous') FROM quest_projects")
        .map_err(|e| e.to_string())?;
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .map_err(|e| e.to_string())?
        .collect::<rusqlite::Result<_>>()
        .map_err(|e| e.to_string())
}

pub fn save(
    source: &Path,
    db: &mut Connection,
    id: &str,
    project: &Value,
    revision: &str,
) -> Result<Value, String> {
    let tx = db.transaction().map_err(|e| e.to_string())?;
    let old: Option<String> = tx
        .query_row(
            "SELECT revision FROM quest_projects WHERE id=?1",
            [id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|e| e.to_string())?;
    if old.as_deref().unwrap_or("") != revision {
        return Err("Черновик изменён в другом окне. Обновите список.".into());
    }
    let roots = validate(&world(source)?, id, project, &dependencies(&tx)?)?;
    let content = project.to_string();
    if content.len() > 128_000 {
        return Err("Слишком большой черновик".into());
    }
    let hash = hex::encode(Sha256::digest(format!(
        "{id}\0{revision}\0{content}\0{roots}"
    )));
    tx.execute("INSERT INTO quest_projects(id,project,revision,roots) VALUES(?1,?2,?3,?4)
      ON CONFLICT(id) DO UPDATE SET project=excluded.project,revision=excluded.revision,roots=excluded.roots",
      params![id,content,hash,roots]).map_err(|e|e.to_string())?;
    tx.commit().map_err(|e| e.to_string())?;
    Ok(json!({"id":id,"project":project,"revision":hash}))
}

pub fn discard(db: &mut Connection, id: &str, revision: &str) -> Result<Value, String> {
    let tx = db.transaction().map_err(|e| e.to_string())?;
    if dependencies(&tx)?.values().any(|q| q == id) {
        return Err("На этот квест ссылается другой черновик".into());
    }
    if tx
        .execute(
            "DELETE FROM quest_projects WHERE id=?1 AND revision=?2",
            params![id, revision],
        )
        .map_err(|e| e.to_string())?
        != 1
    {
        return Err("Черновик уже изменён или удалён".into());
    }
    tx.commit().map_err(|e| e.to_string())?;
    Ok(json!({"id":id}))
}
