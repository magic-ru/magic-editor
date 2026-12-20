//! Sidecar-only JSON attribute drafts for selected world catalog entities.
//! The world database is only ever read by `Catalog`; all writes in this module
//! target the editor sidecar connection supplied by the caller.

use crate::catalog::CatalogRecord;
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

pub const EDITABLE_TABLES: &[&str] = &[
    "items",
    "quests",
    "dialogs",
    "dialog_answers",
    "loot_groups",
    "monsters",
    "ranks",
];

#[derive(Debug, thiserror::Error)]
pub enum DraftError {
    #[error("{0}")]
    Invalid(&'static str),
    #[error("Черновик изменён другим участником. Локальные правки не потеряны.")]
    Conflict,
    #[error("Хранилище черновиков недоступно")]
    Storage,
}

pub fn initialize(db: &Connection) -> rusqlite::Result<()> {
    crate::quest_studio::initialize(db)?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS entity_drafts(\
         entity_table TEXT NOT NULL, entity_id TEXT NOT NULL, attributes TEXT NOT NULL, revision TEXT NOT NULL,\
         PRIMARY KEY(entity_table,entity_id));",
    )?;
    let columns: Vec<String> = db
        .prepare("PRAGMA table_info(entity_drafts)")?
        .query_map([], |row| row.get(1))?
        .collect::<rusqlite::Result<_>>()?;
    if !columns.iter().any(|name| name == "source_revision") {
        db.execute(
            "ALTER TABLE entity_drafts ADD COLUMN source_revision TEXT",
            [],
        )?;
    }
    Ok(())
}

fn hash(s: &str) -> String {
    hex::encode(Sha256::digest(s.as_bytes()))
}

fn base_revision(table: &str, record: &CatalogRecord) -> String {
    let attrs = record
        .attributes
        .as_ref()
        .map(Value::to_string)
        .unwrap_or_default();
    hash(&format!(
        "{table}\0{}\0{attrs}\0{}",
        record.id,
        serde_json::to_string(&record.columns).unwrap_or_default()
    ))
}

pub(crate) fn source_revision(table: &str, record: &CatalogRecord) -> String {
    hash(&format!(
        "{table}\0{}\0{}",
        record.id,
        serde_json::to_string(&record.columns).unwrap_or_default()
    ))
}

fn eligible(table: &str) -> bool {
    EDITABLE_TABLES.contains(&table)
}

/// JSON задаёт рабочие значения, колонки источника остаются отдельно для сравнения.
pub fn overlay_record(
    db: &Connection,
    table: &str,
    record: CatalogRecord,
) -> Result<Value, DraftError> {
    let base = base_revision(table, &record);
    let source_fingerprint = source_revision(table, &record);
    let saved: Option<(String, String)> = db
        .query_row(
            "SELECT attributes,revision FROM entity_drafts WHERE entity_table=?1 AND entity_id=?2",
            params![table, record.id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|_| DraftError::Storage)?;
    let mut value = serde_json::to_value(record).map_err(|_| DraftError::Storage)?;
    if let Some((attrs, revision)) = saved {
        let parsed: Value = serde_json::from_str(&attrs).map_err(|_| DraftError::Storage)?;
        value["attributes"] = parsed.clone();
        refresh_mismatches(&mut value, &parsed);
        value["revision"] = json!(revision);
        value["draft"] = json!(true);
        let fingerprint: Option<String> = db
            .query_row(
                "SELECT source_revision FROM entity_drafts WHERE entity_table=?1 AND entity_id=?2",
                params![table, value["id"].as_str().unwrap_or_default()],
                |row| row.get(0),
            )
            .map_err(|_| DraftError::Storage)?;
        value["sourceChanged"] =
            json!(fingerprint.is_some_and(|stored| stored != source_fingerprint));
    } else {
        value["revision"] = json!(base);
        value["draft"] = json!(false);
    }
    Ok(value)
}

fn refresh_mismatches(record: &mut Value, attrs: &Value) {
    let Some(columns) = record["columns"].as_object().cloned() else {
        return;
    };
    let Some(attrs) = attrs.as_object() else {
        return;
    };
    let mismatches: Vec<Value> = columns
        .iter()
        .filter_map(|(field, column)| {
            attrs
                .get(field)
                .filter(|json| *json != column)
                .map(|json| json!({"field":field,"column":column,"json":json}))
        })
        .collect();
    record["mismatches"] = json!(mismatches);
    let mut effective = columns.clone();
    for (key, value) in attrs {
        effective.insert(key.clone(), value.clone());
    }
    record["effective"] = json!(effective);
    if let Some(name) = effective.get("name").and_then(Value::as_str) {
        record["name"] = json!(name);
    }
}

pub(crate) fn validate_attributes(
    table: &str,
    record: &CatalogRecord,
    current: &Value,
    attrs: &Value,
) -> Result<(), DraftError> {
    if !eligible(table) {
        return Err(DraftError::Invalid("table is not editable"));
    }
    if record.json_error.is_some()
        || record
            .attributes
            .as_ref()
            .is_some_and(|value| !value.is_object() && !value.is_null())
    {
        return Err(DraftError::Invalid(
            "source attributes cannot be safely edited",
        ));
    }
    if table == "ranks"
        && record.effective.get("class").and_then(Value::as_str) == Some("Rank::PvP")
    {
        return Err(DraftError::Invalid("PvP rank is read-only"));
    }
    let object = attrs
        .as_object()
        .ok_or(DraftError::Invalid("attributes must be a JSON object"))?;
    if object.len() > 20_000 || attrs.to_string().len() > 2_000_000 {
        return Err(DraftError::Invalid("attributes are too large"));
    }
    let original = record.attributes.as_ref().and_then(Value::as_object);
    let primary = match table {
        "items" => "item_id",
        "quests" => "quest_id",
        "dialogs" => "dialog_id",
        "dialog_answers" => "answer_id",
        "loot_groups" => "group_id",
        "monsters" => "monster_id",
        "ranks" => "rank_id",
        _ => "id",
    };
    for identity in [primary, "class", "schema"] {
        let original_value = original.and_then(|value| value.get(identity));
        let expected = original_value.or_else(|| record.effective.get(identity));
        // These three actions share the same answer identity and schema.
        let switchable = |v: Option<&Value>| {
            matches!(
                v.and_then(Value::as_str),
                Some("TakeQuest" | "TurninQuest" | "NextDialog")
            )
        };
        if table == "dialog_answers"
            && identity == "class"
            && switchable(expected)
            && switchable(object.get(identity))
        {
            continue;
        }
        if (original_value.is_some() && object.get(identity) != expected)
            || object
                .get(identity)
                .is_some_and(|value| Some(value) != expected)
        {
            return Err(DraftError::Invalid(
                "identity and schema fields cannot be changed",
            ));
        }
    }
    // Поля предыдущего черновика тоже сохраняются, а не только исходного attributes.
    if let Some(original) = current.as_object() {
        for key in original.keys() {
            if !object.contains_key(key) {
                return Err(DraftError::Invalid(
                    "attributes cannot omit existing fields",
                ));
            }
        }
    }
    Ok(())
}

pub fn save(
    db: &mut Connection,
    table: &str,
    record: &CatalogRecord,
    attrs: &Value,
    expected: &str,
) -> Result<Value, DraftError> {
    if !eligible(table) {
        return Err(DraftError::Invalid("table is not editable"));
    }
    let tx = db.transaction().map_err(|_| DraftError::Storage)?;
    let current: Option<(String, String, Option<String>)> = tx
        .query_row(
            "SELECT revision,attributes,source_revision FROM entity_drafts WHERE entity_table=?1 AND entity_id=?2",
            params![table, record.id],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )
        .optional()
        .map_err(|_| DraftError::Storage)?;
    let actual = current
        .as_ref()
        .map(|value| value.0.clone())
        .unwrap_or_else(|| base_revision(table, record));
    if actual != expected {
        return Err(DraftError::Conflict);
    }
    let source = source_revision(table, record);
    if current
        .as_ref()
        .and_then(|value| value.2.as_ref())
        .is_some_and(|fingerprint| fingerprint != &source)
    {
        return Err(DraftError::Conflict);
    }
    let current_attrs = match current {
        Some((_, content, _)) => serde_json::from_str(&content).map_err(|_| DraftError::Storage)?,
        None => record.attributes.clone().unwrap_or_else(|| json!({})),
    };
    validate_attributes(table, record, &current_attrs, attrs)?;
    let content = attrs.to_string();
    // Revision incorporates the previous revision, so consecutive saves are unique
    // even when the resulting JSON happens to be identical.
    let revision = hash(&format!("{actual}\0{content}"));
    tx.execute(
        "INSERT INTO entity_drafts(entity_table,entity_id,attributes,revision,source_revision) VALUES(?1,?2,?3,?4,?5) \
         ON CONFLICT(entity_table,entity_id) DO UPDATE SET attributes=excluded.attributes,revision=excluded.revision,source_revision=excluded.source_revision",
        params![table, record.id, content, revision, source],
    ).map_err(|_| DraftError::Storage)?;
    tx.commit().map_err(|_| DraftError::Storage)?;
    let mut out = serde_json::to_value(record).map_err(|_| DraftError::Storage)?;
    out["attributes"] = attrs.clone();
    refresh_mismatches(&mut out, attrs);
    out["revision"] = json!(revision);
    out["draft"] = json!(true);
    Ok(out)
}

pub fn discard(
    db: &mut Connection,
    table: &str,
    record: &CatalogRecord,
    expected: &str,
) -> Result<Value, DraftError> {
    if !eligible(table) {
        return Err(DraftError::Invalid("table is not editable"));
    }
    let tx = db.transaction().map_err(|_| DraftError::Storage)?;
    let current: Option<String> = tx
        .query_row(
            "SELECT revision FROM entity_drafts WHERE entity_table=?1 AND entity_id=?2",
            params![table, record.id],
            |r| r.get(0),
        )
        .optional()
        .map_err(|_| DraftError::Storage)?;
    let actual = current.unwrap_or_else(|| base_revision(table, record));
    if actual != expected {
        return Err(DraftError::Conflict);
    }
    tx.execute(
        "DELETE FROM entity_drafts WHERE entity_table=?1 AND entity_id=?2",
        params![table, record.id],
    )
    .map_err(|_| DraftError::Storage)?;
    tx.commit().map_err(|_| DraftError::Storage)?;
    let mut out = serde_json::to_value(record).map_err(|_| DraftError::Storage)?;
    out["revision"] = json!(base_revision(table, record));
    out["draft"] = json!(false);
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn record(table: &str, id: &str) -> CatalogRecord {
        let primary = match table {
            "items" => "item_id",
            "dialog_answers" => "answer_id",
            _ => "rank_id",
        };
        let attrs = json!({primary:id,"class":"fixture","schema":"fixture","name":"Исходник","unknown":{"keep":[null,"001"]},"dialog_id":"1","quest_id":"old","source_only":"old"});
        let columns: BTreeMap<String, Value> = [
            (primary.into(), json!(id)),
            ("name".into(), json!("Колонка")),
        ]
        .into();
        let mut effective = columns.clone();
        for (field, value) in attrs.as_object().unwrap() {
            effective.insert(field.clone(), value.clone());
        }
        CatalogRecord {
            id: id.into(),
            name: "Исходник".into(),
            columns,
            attributes: Some(attrs),
            json_error: None,
            effective,
            mismatches: vec![],
        }
    }
    fn db() -> Connection {
        let db = Connection::open_in_memory().unwrap();
        initialize(&db).unwrap();
        db
    }
    #[test]
    fn drafts_leave_source_untouched_and_discard_requires_current_revision() {
        let mut db = db();
        let source = record("items", "10");
        let original = source.attributes.clone().unwrap();
        let loaded = overlay_record(&db, "items", source.clone()).unwrap();
        let mut edited = original.clone();
        edited["name"] = json!("Черновик");
        let saved = save(
            &mut db,
            "items",
            &source,
            &edited,
            loaded["revision"].as_str().unwrap(),
        )
        .unwrap();
        assert_eq!(saved["effective"]["name"], "Черновик");
        assert_eq!(saved["attributes"]["unknown"], original["unknown"]);
        assert_eq!(source.attributes, Some(original));
        assert!(matches!(
            discard(
                &mut db,
                "items",
                &source,
                loaded["revision"].as_str().unwrap()
            ),
            Err(DraftError::Conflict)
        ));
        let restored = discard(
            &mut db,
            "items",
            &source,
            saved["revision"].as_str().unwrap(),
        )
        .unwrap();
        assert_eq!(restored["draft"], false);
        assert_eq!(restored["effective"]["name"], "Исходник");
    }
    #[test]
    fn protects_only_actual_identity_not_answer_foreign_keys() {
        let mut db = db();
        let source = record("dialog_answers", "20");
        let loaded = overlay_record(&db, "dialog_answers", source.clone()).unwrap();
        let revision = loaded["revision"].as_str().unwrap();
        let mut edited = source.attributes.clone().unwrap();
        edited["dialog_id"] = json!("2");
        edited["quest_id"] = json!("new");
        assert!(save(&mut db, "dialog_answers", &source, &edited, revision).is_ok());
        let current = overlay_record(&db, "dialog_answers", source.clone()).unwrap();
        edited["answer_id"] = json!("21");
        assert!(matches!(
            save(
                &mut db,
                "dialog_answers",
                &source,
                &edited,
                current["revision"].as_str().unwrap()
            ),
            Err(DraftError::Invalid(_))
        ));
    }
    #[test]
    fn rejects_stale_updates_and_preserves_fields_added_by_previous_draft() {
        let mut db = db();
        let source = record("items", "10");
        let loaded = overlay_record(&db, "items", source.clone()).unwrap();
        let revision = loaded["revision"].as_str().unwrap();
        let mut edited = source.attributes.clone().unwrap();
        edited["future"] = json!({"opaque":"01"});
        let saved = save(&mut db, "items", &source, &edited, revision).unwrap();
        assert!(matches!(
            save(&mut db, "items", &source, &edited, revision),
            Err(DraftError::Conflict)
        ));
        edited.as_object_mut().unwrap().remove("future");
        assert!(matches!(
            save(
                &mut db,
                "items",
                &source,
                &edited,
                saved["revision"].as_str().unwrap()
            ),
            Err(DraftError::Invalid(_))
        ));
    }
    #[test]
    fn overlay_rebuilds_effective_instead_of_retaining_removed_source_keys() {
        let db = db();
        let source = record("items", "10");
        let mut edited = source.attributes.clone().unwrap();
        edited.as_object_mut().unwrap().remove("source_only");
        db.execute(
            "INSERT INTO entity_drafts(entity_table,entity_id,attributes,revision) VALUES(?1,?2,?3,?4)",
            params!["items", "10", edited.to_string(), "fixture-rev"],
        )
        .unwrap();
        let value = overlay_record(&db, "items", source).unwrap();
        assert!(value["effective"].get("source_only").is_none());
    }
    #[test]
    fn no_writes_to_readonly_tables_or_invalid_attributes() {
        let mut db = db();
        let source = record("items", "10");
        let revision = base_revision("items", &source);
        assert!(matches!(
            save(&mut db, "abilities", &source, &json!({}), &revision),
            Err(DraftError::Invalid(_))
        ));
        assert!(matches!(
            save(&mut db, "items", &source, &json!([]), &revision),
            Err(DraftError::Invalid(_))
        ));
        let mut missing = source.attributes.clone().unwrap();
        missing.as_object_mut().unwrap().remove("unknown");
        assert!(matches!(
            save(&mut db, "items", &source, &missing, &revision),
            Err(DraftError::Invalid(_))
        ));
    }
    #[test]
    fn source_changes_block_existing_draft_and_legacy_schema_is_migrated() {
        let mut db = Connection::open_in_memory().unwrap();
        db.execute_batch("CREATE TABLE entity_drafts(entity_table TEXT NOT NULL,entity_id TEXT NOT NULL,attributes TEXT NOT NULL,revision TEXT NOT NULL,PRIMARY KEY(entity_table,entity_id));").unwrap();
        initialize(&db).unwrap();
        initialize(&db).unwrap();
        let source = record("items", "10");
        let loaded = overlay_record(&db, "items", source.clone()).unwrap();
        let attrs = source.attributes.clone().unwrap();
        let saved = save(
            &mut db,
            "items",
            &source,
            &attrs,
            loaded["revision"].as_str().unwrap(),
        )
        .unwrap();
        let mut changed = source.clone();
        changed
            .columns
            .insert("name".into(), json!("Новая колонка"));
        let overlay = overlay_record(&db, "items", changed.clone()).unwrap();
        assert_eq!(overlay["sourceChanged"], true);
        assert!(matches!(
            save(
                &mut db,
                "items",
                &changed,
                &attrs,
                saved["revision"].as_str().unwrap()
            ),
            Err(DraftError::Conflict)
        ));
        assert!(
            discard(
                &mut db,
                "items",
                &changed,
                saved["revision"].as_str().unwrap()
            )
            .is_ok()
        );
    }
}
