//! Package saved quest and dialogue changes as an independent Classic world.
use crate::{Catalog, CatalogRecord, entity_drafts, quest_validation};
use rusqlite::{Connection, OpenFlags, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    fs,
    path::Path,
    time::{SystemTime, UNIX_EPOCH},
};

type Result<T> = std::result::Result<T, String>;
struct Change {
    table: String,
    id: String,
    attrs: Value,
    revision: String,
    source: Option<String>,
    slot: Option<i64>,
}

fn changes(db: &Connection) -> Result<Vec<Change>> {
    let mut statement = db
        .prepare(
            "SELECT entity_table,entity_id,attributes,revision,source_revision
        FROM entity_drafts WHERE entity_table IN ('quests','dialogs','dialog_answers')
        ORDER BY entity_table,entity_id",
        )
        .map_err(|e| e.to_string())?;
    let rows = statement
        .query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get(3)?,
                r.get(4)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    let mut all: Vec<Change> = rows
        .map(|row| {
            let (table, id, attrs, revision, source) = row.map_err(|e| e.to_string())?;
            let attrs = serde_json::from_str(&attrs)
                .map_err(|_| format!("{table} {id}: повреждён черновик"))?;
            Ok::<Change, String>(Change {
                table,
                id,
                attrs,
                revision,
                source,
                slot: None,
            })
        })
        .collect::<Result<_>>()?;
    let mut stmt = db
        .prepare("SELECT id,project,revision,roots,slot FROM quest_projects ORDER BY slot")
        .map_err(|e| e.to_string())?;
    let projects = stmt
        .query_map([], |r| {
            Ok((
                r.get(0)?,
                r.get::<_, String>(1)?,
                r.get(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
            ))
        })
        .map_err(|e| e.to_string())?;
    for project in projects {
        let (id, content, revision, roots, slot) = project.map_err(|e| e.to_string())?;
        let attrs: Value = serde_json::from_str(&content).map_err(|e| e.to_string())?;
        all.push(Change {
            table: "quest_projects".into(),
            id,
            revision,
            attrs,
            source: Some(roots),
            slot: Some(slot),
        });
    }
    Ok(all)
}

fn summary(rows: &[Change]) -> Value {
    let mut hash = Sha256::new();
    let mut records = Vec::new();
    for row in rows {
        hash.update(json!([row.table, row.id, row.revision, row.source, row.attrs]).to_string());
        records.push(json!({"table":row.table,"id":row.id,"label":row.attrs.get("title").or_else(||row.attrs.get("text")).or_else(||row.attrs.get("name"))}));
    }
    json!({"records":records,"revision":hex::encode(hash.finalize())})
}

pub fn plan(db: &Connection) -> Result<Value> {
    Ok(summary(&changes(db)?))
}

fn scalar(value: &Value) -> Result<Option<String>> {
    match value {
        Value::String(s) => Ok(Some(s.clone())),
        Value::Number(n) => Ok(Some(n.to_string())),
        Value::Null => Ok(None),
        _ => Err("вместо строки или числа получено составное значение".into()),
    }
}

fn amount(v: &Value) -> Result<i64> {
    let n = match v {
        Value::Null => Some(0),
        Value::String(s) if s.trim().is_empty() => Some(0),
        Value::String(s) => s.parse::<i64>().ok(),
        _ => v.as_i64(),
    };
    n.filter(|n| (0..=i32::MAX as i64).contains(n))
        .ok_or_else(|| "деньги и опыт должны быть целыми неотрицательными числами".into())
}

fn apply(db: &Connection, change: &Change, original: &CatalogRecord) -> Result<Value> {
    let a = &change.attrs;
    let field = |key: &str| {
        a.get(key)
            .or_else(|| original.columns.get(key))
            .unwrap_or(&Value::Null)
    };
    let id = &change.id;
    let serialized = a.to_string();
    // Perl uses JSON, while some Rust loaders read the corresponding SQL columns.
    // Preserve the original storage class of the JSON for both kinds of world dump.
    let payload = match original.columns.get("attributes") {
        Some(Value::Object(_)) => rusqlite::types::Value::Blob(serialized.into_bytes()),
        _ => rusqlite::types::Value::Text(serialized),
    };
    let test = scalar(field("test"))?;
    let modified = match change.table.as_str() {
        "quests" => {
            let reward = |key: &str| {
                a["reward"]
                    .get(key)
                    .or_else(|| original.columns.get(key))
                    .unwrap_or(&Value::Null)
            };
            let name = scalar(field("name"))?;
            let money = amount(reward("money"))?;
            let exp = amount(reward("exp"))?;
            db.execute(
                "UPDATE quests SET attributes=?1, name=?2, money=?3, exp=?4, test=?5
                 WHERE quest_id=?6",
                params![payload, name, money, exp, test, id],
            )
        }
        "dialogs" => {
            let name = scalar(field("name"))?;
            let npc = scalar(field("npc_name"))?;
            let group = scalar(field("dialog_group"))?;
            db.execute(
                "UPDATE dialogs SET attributes=?1, name=?2, npc_name=?3, dialog_group=?4, test=?5
                 WHERE dialog_id=?6",
                params![payload, name, npc, group, test, id],
            )
        }
        "dialog_answers" => {
            let dialog = scalar(field("dialog_id"))?
                .and_then(|s| s.parse::<i64>().ok())
                .filter(|n| *n > 0)
                .ok_or("не указан диалог")?;
            let text = scalar(field("text"))?;
            let class = scalar(field("class"))?;
            let quest = scalar(field("quest_id"))?;
            db.execute(
                "UPDATE dialog_answers SET attributes=?1, dialog_id=?2, text=?3,
                 class=?4, quest_id=?5, test=?6 WHERE answer_id=?7",
                params![payload, dialog, text, class, quest, test, id],
            )
        }
        _ => return Err("неподдерживаемая таблица".into()),
    }
    .map_err(|e| e.to_string())?;
    if modified != 1 {
        return Err("исходная запись отсутствует".into());
    }
    let mut effective = json!(original.columns);
    let fields = effective.as_object_mut().ok_or("нет колонок")?;
    fields.remove("attributes");
    fields.extend(a.as_object().ok_or("неверный формат черновика")?.clone());
    Ok(effective)
}

fn build(source: &Path, file: &Path, rows: &[Change]) -> Result<()> {
    let src = Connection::open_with_flags(source, OpenFlags::SQLITE_OPEN_READ_ONLY)
        .map_err(|e| e.to_string())?;
    src.backup("main", file, None::<fn(rusqlite::backup::Progress)>)
        .map_err(|e| e.to_string())?;
    drop(src);
    let catalog = Catalog::open_read_only(file).map_err(|e| e.to_string())?;
    let mut checked = Vec::new();
    let existing = rows.iter().filter(|r| r.slot.is_none());
    for row in existing.clone() {
        let record = catalog
            .record(&row.table, &row.id)
            .map_err(|e| e.to_string())?;
        if row.source.as_ref() != Some(&entity_drafts::source_revision(&row.table, &record)) {
            return Err(format!(
                "{} {}: исходная запись изменилась. Сверьте черновик с миром.",
                row.table, row.id
            ));
        }
        entity_drafts::validate_attributes(
            &row.table,
            &record,
            record.attributes.as_ref().unwrap_or(&Value::Null),
            &row.attrs,
        )
        .map_err(|e| format!("{} {}: {e}", row.table, row.id))?;
        checked.push(record);
    }
    drop(catalog);
    let mut output = Connection::open_with_flags(file, OpenFlags::SQLITE_OPEN_READ_WRITE)
        .map_err(|e| e.to_string())?;
    output
        .pragma_update(None, "journal_mode", "DELETE")
        .map_err(|e| e.to_string())?;
    let tx = output.transaction().map_err(|e| e.to_string())?;
    let mut effective = Vec::new();
    for (row, record) in existing.clone().zip(&checked) {
        effective
            .push(apply(&tx, row, record).map_err(|e| format!("{} {}: {e}", row.table, row.id))?);
    }
    let parents = rows
        .iter()
        .filter(|r| r.slot.is_some())
        .map(|r| {
            (
                r.id.clone(),
                r.attrs["previous"].as_str().unwrap_or("").to_owned(),
            )
        })
        .collect();
    for row in rows.iter().filter(|r| r.slot.is_some()) {
        let roots = crate::quest_studio::validate(&tx, &row.id, &row.attrs, &parents)?;
        if Some(&roots) != row.source.as_ref() {
            return Err(format!(
                "{}: изменился диалог NPC. Откройте и сохраните квест заново.",
                row.id
            ));
        }
        let slot = row
            .slot
            .filter(|s| (1..=990000).contains(s))
            .ok_or("Некорректный диапазон диалогов")?;
        crate::quest_writer::write(&tx, &row.id, &row.attrs, 1_000_000 + slot * 1000)?;
    }
    for (row, attrs) in existing.zip(&effective) {
        quest_validation::validate(&tx, &row.table, &row.id, attrs)
            .map_err(|e| format!("{} {}: {e}", row.table, row.id))?;
    }
    tx.commit().map_err(|e| e.to_string())
}

/// Produce a new world only for the exact saved set reviewed in the dialog.
pub fn export(source: &Path, db: &Connection, expected: &str) -> Result<Value> {
    let rows = changes(db)?;
    let plan = summary(&rows);
    if plan["revision"] != expected {
        return Err("Список черновиков изменился. Обновите его перед экспортом.".into());
    }
    if rows.is_empty() {
        return Err("Нет сохранённых правок квестов и диалогов.".into());
    }
    let root = Path::new(db.path().ok_or("нет пути к базе черновиков")?)
        .parent()
        .ok_or("нет рабочей папки")?
        .join("exports");
    fs::create_dir_all(&root).map_err(|e| e.to_string())?;
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos();
    let directory = root.join(format!("quests-{stamp}"));
    fs::create_dir(&directory).map_err(|e| e.to_string())?;
    let staging = directory.join("world.partial");
    let file = directory.join("world.db");
    if let Err(error) = build(source, &staging, &rows)
        .and_then(|()| fs::rename(&staging, &file).map_err(|e| e.to_string()))
    {
        let _ = fs::remove_file(&staging);
        let _ = fs::remove_dir(&directory);
        return Err(error);
    }
    Ok(json!({"path":format!("exports/quests-{stamp}/world.db"),"count":rows.len()}))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Fixture {
        dir: PathBuf,
        source: PathBuf,
        db: Connection,
    }
    impl Fixture {
        fn new() -> Self {
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos();
            let dir = std::env::temp_dir().join(format!("magic-quest-test-{stamp}"));
            fs::create_dir(&dir).unwrap();
            let source = dir.join("world.db");
            let world = Connection::open(&source).unwrap();
            world.execute_batch(r#"
             CREATE TABLE quests(quest_id TEXT PRIMARY KEY, name TEXT, money INTEGER, exp INTEGER, attributes BLOB, test TEXT);
             CREATE TABLE dialogs(dialog_id INTEGER PRIMARY KEY, name TEXT, npc_name TEXT, dialog_group TEXT, attributes BLOB, test TEXT);
             CREATE TABLE dialog_answers(answer_id INTEGER PRIMARY KEY, dialog_id INTEGER, text TEXT, class TEXT, quest_id TEXT, attributes BLOB, test TEXT);
             INSERT INTO quests VALUES('q','Old',1,2,'{"quest_id":"q","tasks":[{"class":"Map"}],"reward":{"money":1,"exp":2},"future":42}', '');
             INSERT INTO dialogs VALUES(1,'hello','9','group',CAST('{"dialog_id":"1","message":"hello"}' AS BLOB),'');
             INSERT INTO dialog_answers VALUES(2,1,'go','NextDialog',NULL,'{"answer_id":"2","class":"NextDialog","dialog_id":"1","params":{"next_dialog_id":1}}','');
            "#).unwrap();
            let db = Connection::open(dir.join("editor.db")).unwrap();
            entity_drafts::initialize(&db).unwrap();
            Self { dir, source, db }
        }
        fn edit(&mut self, table: &str, id: &str, change: impl FnOnce(&mut Value)) {
            let record = Catalog::open_read_only(&self.source)
                .unwrap()
                .record(table, id)
                .unwrap();
            let current = entity_drafts::overlay_record(&self.db, table, record.clone()).unwrap();
            let mut attrs = current["attributes"].clone();
            change(&mut attrs);
            entity_drafts::save(
                &mut self.db,
                table,
                &record,
                &attrs,
                current["revision"].as_str().unwrap(),
            )
            .unwrap();
        }
        fn export(&self) -> Result<Value> {
            export(
                &self.source,
                &self.db,
                plan(&self.db)?["revision"].as_str().unwrap(),
            )
        }
        fn finish(self) {
            drop(self.db);
            fs::remove_dir_all(self.dir).unwrap();
        }
    }

    #[test]
    fn packages_a_consistent_world_without_changing_source_or_drafts() {
        let mut f = Fixture::new();
        let initial = fs::read(&f.source).unwrap();
        f.edit("quests", "q", |a| {
            a["name"] = json!("Путь");
            a["expire_minutes"] = json!("0.02");
            a["reward"]["money"] = json!("38");
            a["reward"]["exp"] = json!(7);
        });
        let stale = plan(&f.db).unwrap();
        f.edit("dialogs", "1", |a| a["message"] = json!("Идём?"));
        f.edit("dialog_answers", "2", |a| {
            a["text"] = json!("Да");
            a["class"] = json!("TakeQuest");
            a["quest_id"] = json!("q")
        });
        assert!(export(&f.source, &f.db, stale["revision"].as_str().unwrap()).is_err());
        let release = f.export().unwrap();
        assert_eq!(release["count"], 3);
        let path = f.dir.join(release["path"].as_str().unwrap());
        let copy = Catalog::open_read_only(path).unwrap();
        let q = copy.record("quests", "q").unwrap();
        assert_eq!(q.columns["money"], 38);
        assert_eq!(q.columns["exp"], 7);
        assert_eq!(q.columns["name"], "Путь");
        assert_eq!(q.effective["future"], 42);
        assert_eq!(q.effective["expire_minutes"], "0.02");
        assert_eq!(
            copy.record("dialogs", "1").unwrap().effective["message"],
            "Идём?"
        );
        let answer = copy.record("dialog_answers", "2").unwrap();
        assert_eq!(answer.columns["text"], "Да");
        assert_eq!(answer.columns["quest_id"], "q");
        assert_eq!(answer.columns["class"], "TakeQuest");
        drop(copy);
        assert_eq!(fs::read(&f.source).unwrap(), initial);
        assert_eq!(plan(&f.db).unwrap()["records"].as_array().unwrap().len(), 3);
        f.finish();
    }

    #[test]
    fn invalid_links_and_changed_sources_leave_no_export() {
        let mut f = Fixture::new();
        f.edit("dialog_answers", "2", |a| {
            a["params"]["next_dialog_id"] = json!(999)
        });
        assert!(f.export().unwrap_err().contains("999"));
        Connection::open(&f.source)
            .unwrap()
            .execute("UPDATE dialog_answers SET text='new'", [])
            .unwrap();
        assert!(f.export().unwrap_err().contains("изменилась"));
        assert_eq!(fs::read_dir(f.dir.join("exports")).unwrap().count(), 0);
        f.finish();
    }
}
