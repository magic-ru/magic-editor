//! Безопасный исследовательский доступ ко всем пользовательским таблицам world.db.
//! Каталог намеренно только читает источник: JSON `attributes` сохраняется целиком, а
//! неизвестные поля не отбрасываются и не преобразуются в предположительные связи.

use std::{
    collections::{BTreeMap, HashSet},
    path::Path,
};

use rusqlite::{
    Connection, OpenFlags,
    functions::FunctionFlags,
    types::{Value as SqlValue, ValueRef},
};
use serde::Serialize;
use serde_json::Value;

use crate::{Error, Result};

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogTable {
    pub name: String,
    pub label: String,
    pub primary_key: Vec<String>,
    pub rows: u64,
    pub editable: bool,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogMismatch {
    pub field: String,
    pub column: Value,
    pub json: Value,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogRecord {
    pub id: String,
    pub name: String,
    pub columns: BTreeMap<String, Value>,
    pub attributes: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub json_error: Option<String>,
    pub effective: BTreeMap<String, Value>,
    pub mismatches: Vec<CatalogMismatch>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogRows {
    pub table: String,
    pub primary_key: Vec<String>,
    pub total: u64,
    pub offset: u64,
    pub rows: Vec<CatalogRecord>,
}
#[derive(Debug, Clone, Serialize)]
pub struct CatalogFacetValue {
    pub value: String,
    pub count: u64,
}
#[derive(Debug, Clone, Serialize)]
pub struct CatalogFacet {
    pub field: String,
    pub values: Vec<CatalogFacetValue>,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogLink {
    pub table: String,
    pub id: String,
    pub label: String,
    pub kind: String,
    pub missing: bool,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogEdge {
    pub from: CatalogLink,
    pub to: CatalogLink,
    pub kind: String,
    pub path: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogWarning {
    pub message: String,
}
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CatalogLinks {
    pub nodes: Vec<CatalogLink>,
    pub edges: Vec<CatalogEdge>,
    pub warnings: Vec<CatalogWarning>,
}

#[derive(Debug, Clone)]
struct TableMeta {
    name: String,
    columns: Vec<String>,
    pk: Vec<String>,
}
/// Read-only connection. Identifiers in generated SQL always come from this connection's schema.
pub struct Catalog {
    conn: Connection,
    tables: Vec<TableMeta>,
}

fn quote(s: &str) -> String {
    format!("\"{}\"", s.replace('"', "\"\""))
}
fn sql_value(v: ValueRef<'_>) -> Value {
    match v {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(n) => Value::from(n),
        ValueRef::Real(n) => serde_json::Number::from_f64(n)
            .map(Value::Number)
            .unwrap_or(Value::Null),
        ValueRef::Text(s) => Value::String(String::from_utf8_lossy(s).into_owned()),
        // Blob data is preserved losslessly as a tagged hex string unless it is valid UTF-8 JSON.
        ValueRef::Blob(b) => serde_json::from_slice(b)
            .unwrap_or_else(|_| Value::String(format!("hex:{}", hex_bytes(b)))),
    }
}
fn hex_bytes(b: &[u8]) -> String {
    const H: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(b.len() * 2);
    for x in b {
        s.push(H[(x >> 4) as usize] as char);
        s.push(H[(x & 15) as usize] as char);
    }
    s
}

impl Catalog {
    /// Открывает базу без возможности записи; схема обнаруживается через sqlite_master.
    pub fn open_read_only(path: impl AsRef<Path>) -> Result<Self> {
        let conn = Connection::open_with_flags(
            path,
            OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX,
        )?;
        conn.create_scalar_function(
            "catalog_lower",
            1,
            FunctionFlags::SQLITE_UTF8 | FunctionFlags::SQLITE_DETERMINISTIC,
            |context| Ok(context.get::<String>(0)?.to_lowercase()),
        )?;
        let names = {
            let mut st=conn.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")?;
            st.query_map([], |r| r.get::<_, String>(0))?
                .collect::<rusqlite::Result<Vec<_>>>()?
        };
        let mut tables = Vec::new();
        for name in names {
            let mut s = conn.prepare(&format!("PRAGMA table_info({})", quote(&name)))?;
            let info = s
                .query_map([], |r| Ok((r.get::<_, String>(1)?, r.get::<_, i64>(5)?)))?
                .collect::<rusqlite::Result<Vec<_>>>()?;
            let mut pk: Vec<(i64, String)> = info
                .iter()
                .filter(|(_, p)| *p > 0)
                .map(|(n, p)| (*p, n.clone()))
                .collect();
            pk.sort_by_key(|x| x.0);
            tables.push(TableMeta {
                name,
                columns: info.into_iter().map(|x| x.0).collect(),
                pk: pk.into_iter().map(|x| x.1).collect(),
            });
        }
        Ok(Self { conn, tables })
    }
    pub fn tables(&self) -> Result<Vec<CatalogTable>> {
        self.tables
            .iter()
            .map(|t| {
                let n: i64 = self.conn.query_row(
                    &format!("SELECT count(*) FROM {}", quote(&t.name)),
                    [],
                    |r| r.get(0),
                )?;
                Ok(CatalogTable {
                    name: t.name.clone(),
                    label: human_label(&t.name),
                    primary_key: t.pk.clone(),
                    rows: n as u64,
                    editable: false,
                })
            })
            .collect()
    }
    /// Поиск подстроки по текстовым значениям строк (без SQL-фрагментов из запроса).
    pub fn rows(
        &self,
        table: &str,
        query: Option<&str>,
        offset: u64,
        limit: u64,
    ) -> Result<CatalogRows> {
        self.rows_filtered(table, query, offset, limit, &BTreeMap::new())
    }
    pub fn rows_filtered(
        &self,
        table: &str,
        query: Option<&str>,
        offset: u64,
        limit: u64,
        filters: &BTreeMap<String, String>,
    ) -> Result<CatalogRows> {
        let t = self.table(table)?;
        let lim = limit.clamp(1, 100) as i64;
        let off = offset.min(i64::MAX as u64) as i64;
        let (where_sql, args) = self.search_where(t, query, filters)?;
        let total: i64 = self.conn.query_row(
            &format!("SELECT count(*) FROM {} {}", quote(&t.name), where_sql),
            rusqlite::params_from_iter(args.iter()),
            |r| r.get(0),
        )?;
        let sql = format!(
            "SELECT {} FROM {} {} ORDER BY {} LIMIT ? OFFSET ?",
            select_cols(t),
            quote(&t.name),
            where_sql,
            order_cols(t)
        );
        let mut st = self.conn.prepare(&sql)?;
        let mut values = args;
        values.push(SqlValue::Integer(lim));
        values.push(SqlValue::Integer(off));
        let raw = st
            .query_map(rusqlite::params_from_iter(values.iter()), |r| raw_row(r, t))?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        let rows = raw.into_iter().map(|r| self.make_record(t, r)).collect();
        Ok(CatalogRows {
            table: t.name.clone(),
            primary_key: t.pk.clone(),
            total: total as u64,
            offset: off as u64,
            rows,
        })
    }
    pub fn facets(
        &self,
        table: &str,
        fields: &[String],
        filters: &BTreeMap<String, String>,
    ) -> Result<Vec<CatalogFacet>> {
        if fields.len() > 8 {
            return Err(Error::Invalid("слишком много фильтров".into()));
        }
        let t = self.table(table)?;
        let (predicate, args) = self.search_where(t, None, filters)?;
        fields.iter().map(|field| {
            let expression = filter_expression(t, field)?;
            let sql = format!(
                "SELECT COALESCE({expression},''),count(*) FROM {} {predicate} GROUP BY 1 ORDER BY 1 LIMIT 200",
                quote(table)
            );
            let mut statement = self.conn.prepare(&sql)?;
            let values = statement.query_map(rusqlite::params_from_iter(args.iter()), |row| {
                Ok(CatalogFacetValue { value: row.get(0)?, count: row.get::<_, i64>(1)? as u64 })
            })?.collect::<rusqlite::Result<Vec<_>>>()?;
            Ok(CatalogFacet { field: field.clone(), values })
        }).collect()
    }
    pub fn record(&self, table: &str, id: &str) -> Result<CatalogRecord> {
        let t = self.table(table)?;
        let (predicate, binds) = if t.pk.is_empty() {
            ("rowid=?1".to_owned(), vec![SqlValue::Text(id.to_owned())])
        } else if t.pk.len() == 1 {
            (
                format!("CAST({} AS TEXT)=?1", quote(&t.pk[0])),
                vec![SqlValue::Text(id.to_owned())],
            )
        } else {
            let key: Vec<Value> = serde_json::from_str(id).map_err(|_| {
                Error::Invalid("составной id ожидается как JSON-массив значений".into())
            })?;
            if key.len() != t.pk.len() {
                return Err(Error::Invalid("неверное число частей составного id".into()));
            }
            let mut binds = Vec::new();
            let clauses =
                t.pk.iter()
                    .enumerate()
                    .map(|(i, c)| {
                        binds.push(SqlValue::Text(display(key.get(i))));
                        format!("CAST({} AS TEXT)=?{}", quote(c), i + 1)
                    })
                    .collect::<Vec<_>>();
            (clauses.join(" AND "), binds)
        };
        let sql = format!(
            "SELECT {} FROM {} WHERE {predicate} LIMIT 1",
            select_cols(t),
            quote(&t.name)
        );
        let mut st = self.conn.prepare(&sql)?;
        let raw = st
            .query_row(rusqlite::params_from_iter(binds.iter()), |r| raw_row(r, t))
            .map_err(|e| match e {
                rusqlite::Error::QueryReturnedNoRows => Error::NotFound(format!("{} {id}", t.name)),
                x => Error::Sql(x),
            })?;
        Ok(self.make_record(t, raw))
    }
    /// Возвращает только связи, определённые известными полями JSON/колонок и проверенные по БД.
    /// Предел 200 узлов защищает UI от больших рекурсивных графов; это одношаговый граф записи.
    pub fn links(&self, table: &str, id: &str) -> Result<CatalogLinks> {
        let t = self.table(table)?;
        let record = self.record(table, id)?;
        let from = link_for(&record, t);
        let mut out = CatalogLinks {
            nodes: vec![from.clone()],
            edges: Vec::new(),
            warnings: Vec::new(),
        };
        if let Some(err) = record.json_error {
            out.warnings.push(CatalogWarning {
                message: format!("attributes не разобран: {err}"),
            });
        }
        let mut refs: Vec<(String, String, String, String)> = Vec::new();
        let obj = record.attributes.as_ref().and_then(Value::as_object);
        match t.name.as_str() {
            "items" => {
                add_ref(
                    &mut refs,
                    "abilities",
                    record.effective.get("ability_id"),
                    "item-ability",
                    "ability_id",
                );
                if let Some(ranks) = obj
                    .and_then(|o| o.get("req_rank"))
                    .and_then(Value::as_object)
                {
                    for id in ranks.keys() {
                        add_ref(
                            &mut refs,
                            "ranks",
                            Some(&Value::String(id.clone())),
                            "item-required-rank",
                            &format!("req_rank.{id}"),
                        );
                    }
                }
                if let Some(procs) = obj.and_then(|o| o.get("procs")).and_then(Value::as_object) {
                    for id in procs.keys() {
                        add_ref(
                            &mut refs,
                            "procs",
                            Some(&Value::String(id.clone())),
                            "item-proc",
                            &format!("procs.{id}"),
                        );
                    }
                }
            }
            "ranks" => {
                let channel = obj.and_then(|o| o.get("chanel")).and_then(Value::as_str);
                let target = match channel {
                    Some("have_item") => Some("items"),
                    Some("monster_kill") => Some("monsters"),
                    _ => None,
                };
                if let Some(target) = target {
                    add_ref(
                        &mut refs,
                        target,
                        obj.and_then(|o| o.get("list")),
                        "rank-counted-entity",
                        "list",
                    );
                }
            }
            "dialog_answers" => {
                add_ref(
                    &mut refs,
                    "dialogs",
                    record.effective.get("dialog_id"),
                    "answer-dialog",
                    "dialog_id",
                );
                add_ref(
                    &mut refs,
                    "quests",
                    record.effective.get("quest_id"),
                    "answer-quest",
                    "quest_id",
                );
                if let Some(p) = obj.and_then(|o| o.get("params")).and_then(Value::as_object) {
                    for field in ["next_dialog_id", "reject_dialog_id"] {
                        add_ref(
                            &mut refs,
                            "dialogs",
                            p.get(field),
                            "answer-next-dialog",
                            &format!("params.{field}"),
                        );
                    }
                    if record.effective.get("class").and_then(Value::as_str)
                        == Some("InteractObject")
                    {
                        add_ref(
                            &mut refs,
                            "room_objects",
                            p.get("object_id"),
                            "answer-object",
                            "params.object_id",
                        )
                    }
                }
            }
            "dialogs" => {
                let idv = record.effective.get("dialog_id");
                for a in self.find_values("dialog_answers", "dialog_id", idv)? {
                    refs.push((
                        "dialog_answers".into(),
                        a,
                        "dialog-answer".into(),
                        "dialog_id".into(),
                    ));
                }
            }
            "quests" => {
                if let Some(a) = obj
                    .and_then(|o| o.get("reward"))
                    .and_then(Value::as_object)
                    .and_then(|o| o.get("items"))
                    .and_then(Value::as_array)
                {
                    for (i, v) in a.iter().enumerate() {
                        if let Some(s) = v.as_str() {
                            let n = s.split('x').next().unwrap_or(s);
                            add_ref(
                                &mut refs,
                                "items",
                                Some(&Value::String(n.to_owned())),
                                "quest-reward-item",
                                &format!("reward.items[{i}]"),
                            );
                        }
                    }
                }
                if let Some(tasks) = obj.and_then(|o| o.get("tasks")).and_then(Value::as_array) {
                    for (i, task) in tasks.iter().enumerate() {
                        for key in ["item_id", "object_id", "compass_room"] {
                            if let Some(v) = task.get(key) {
                                let target = match key {
                                    "item_id" => "items",
                                    "object_id" => {
                                        match task.get("class").and_then(Value::as_str) {
                                            Some(
                                                "CollectQuest" | "CollectHiddenQuest" | "KillMob"
                                                | "AbilityQuest",
                                            ) => "monsters",
                                            Some("FindLocation") => "rooms",
                                            Some("Dialog") => "room_objects",
                                            _ => continue,
                                        }
                                    }
                                    _ => "rooms",
                                };
                                add_ref(
                                    &mut refs,
                                    target,
                                    Some(v),
                                    "quest-task",
                                    &format!("tasks[{i}].{key}"),
                                );
                            }
                        }
                    }
                }
            }
            "loot_groups" => {
                if let Some(parent) = record.effective.get("parent_id") {
                    add_ref(
                        &mut refs,
                        "loot_groups",
                        Some(parent),
                        "loot-parent",
                        "parent_id",
                    );
                }
                if let Some(a) = obj
                    .and_then(|o| o.get("subgroups"))
                    .and_then(Value::as_array)
                {
                    for (i, v) in a.iter().enumerate() {
                        add_ref(
                            &mut refs,
                            "loot_groups",
                            v.get("group_id"),
                            "loot-subgroup",
                            &format!("subgroups[{i}].group_id"),
                        );
                    }
                }
                if let Some(a) = obj
                    .and_then(|o| o.get("subitems"))
                    .and_then(Value::as_array)
                {
                    for (i, v) in a.iter().enumerate() {
                        add_ref(
                            &mut refs,
                            "items",
                            v.get("item_id"),
                            "loot-item",
                            &format!("subitems[{i}].item_id"),
                        );
                    }
                }
            }
            "monsters" => {
                if let Some(abilities) = obj
                    .and_then(|o| o.get("abilities"))
                    .and_then(Value::as_array)
                {
                    for (index, ability) in abilities.iter().enumerate() {
                        add_ref(
                            &mut refs,
                            "abilities",
                            ability.get("ability_id"),
                            "monster-ability",
                            &format!("abilities[{index}].ability_id"),
                        );
                    }
                }
                add_ref(
                    &mut refs,
                    "perks",
                    obj.and_then(|o| o.get("perks")),
                    "monster-perk",
                    "perks",
                );
                if let Some(a) = obj
                    .and_then(|o| o.get("loot_groups"))
                    .and_then(Value::as_array)
                {
                    for (i, v) in a.iter().enumerate() {
                        add_ref(
                            &mut refs,
                            "loot_groups",
                            v.get("group_id"),
                            "monster-loot-group",
                            &format!("loot_groups[{i}].group_id"),
                        );
                    }
                }
            }
            "rooms" => {
                add_ref(
                    &mut refs,
                    "worlds",
                    record.effective.get("world_id"),
                    "room-world",
                    "world_id",
                );
                add_ref(
                    &mut refs,
                    "zones",
                    record.effective.get("zone_id"),
                    "room-zone",
                    "zone_id",
                );
                for x in self.find_room_objects("room_id", &record.id)? {
                    refs.push((
                        "room_objects".into(),
                        x,
                        "room-object".into(),
                        "room_id".into(),
                    ));
                }
            }
            "room_objects" => {
                add_ref(
                    &mut refs,
                    "rooms",
                    record.effective.get("room_id"),
                    "object-room",
                    "room_id",
                );
                add_ref(
                    &mut refs,
                    "rooms",
                    record.effective.get("dest_id"),
                    "object-destination",
                    "dest_id",
                );
            }
            _ => {}
        }
        let mut dedup = HashSet::new();
        for (target, target_id, kind, path) in refs {
            if out.nodes.len() >= 200 {
                out.warnings.push(CatalogWarning {
                    message: "Граф обрезан на 200 узлах".into(),
                });
                break;
            }
            let key = (
                target.clone(),
                target_id.clone(),
                kind.clone(),
                path.clone(),
            );
            if !dedup.insert(key) {
                continue;
            }
            let found = self.lookup_link(&target, &target_id)?;
            let to = found.unwrap_or_else(|| CatalogLink {
                table: target.clone(),
                id: target_id,
                label: target.clone(),
                kind: kind.clone(),
                missing: true,
            });
            if to.missing {
                out.warnings.push(CatalogWarning {
                    message: format!("Отсутствует ссылка: {} {} ({path})", target, to.id),
                });
            }
            out.nodes.push(to.clone());
            out.edges.push(CatalogEdge {
                from: from.clone(),
                to,
                kind,
                path,
            });
        }
        Ok(out)
    }
    fn table(&self, n: &str) -> Result<&TableMeta> {
        self.tables
            .iter()
            .find(|t| t.name == n)
            .ok_or_else(|| Error::NotFound(format!("таблица {n}")))
    }
    fn search_where(
        &self,
        t: &TableMeta,
        q: Option<&str>,
        filters: &BTreeMap<String, String>,
    ) -> Result<(String, Vec<SqlValue>)> {
        if filters.len() > 8 || filters.values().any(|value| value.len() > 256) {
            return Err(Error::Invalid("неверные фильтры каталога".into()));
        }
        let mut clauses = Vec::new();
        let mut args = Vec::new();
        if let Some(query) = q.filter(|query| !query.trim().is_empty()) {
            if query.len() > 1024 {
                return Err(Error::Invalid("слишком длинный поисковый запрос".into()));
            }
            let columns = t
                .columns
                .iter()
                .map(|column| {
                    args.push(SqlValue::Text(query.trim().to_lowercase()));
                    format!(
                        "instr(catalog_lower(COALESCE(CAST({} AS TEXT),'')),?)>0",
                        quote(column)
                    )
                })
                .collect::<Vec<_>>();
            clauses.push(format!("({})", columns.join(" OR ")));
        }
        for (field, value) in filters {
            clauses.push(format!("COALESCE({},'')=?", filter_expression(t, field)?));
            args.push(SqlValue::Text(value.clone()));
        }
        Ok((
            if clauses.is_empty() {
                String::new()
            } else {
                format!("WHERE {}", clauses.join(" AND "))
            },
            args,
        ))
    }
    fn make_record(&self, t: &TableMeta, raw: Vec<Value>) -> CatalogRecord {
        let columns: BTreeMap<String, Value> = t.columns.iter().cloned().zip(raw).collect();
        let id = if t.pk.len() == 1 {
            display(columns.get(&t.pk[0]))
        } else if t.pk.is_empty() {
            String::new()
        } else {
            serde_json::to_string(
                &t.pk
                    .iter()
                    .map(|k| columns.get(k).cloned().unwrap_or(Value::Null))
                    .collect::<Vec<_>>(),
            )
            .unwrap_or_default()
        };
        let attr_col = columns.get("attributes");
        let parsed = attr_col.and_then(|v| match v {
            Value::String(s) => serde_json::from_str::<Value>(s).ok(),
            Value::Null => None,
            _ => Some(v.clone()),
        });
        let json_error = attr_col.and_then(|v| match v {
            Value::String(s) if !s.trim().is_empty() => serde_json::from_str::<Value>(s)
                .err()
                .map(|e| e.to_string()),
            Value::String(_) | Value::Null => None,
            _ => None,
        });
        let mut effective = columns.clone();
        if let Some(Value::Object(m)) = &parsed {
            for (k, v) in m {
                effective.insert(k.clone(), v.clone());
            }
        }
        let mut mismatches = Vec::new();
        if let Some(Value::Object(m)) = &parsed {
            for (k, v) in m {
                if let Some(c) = columns.get(k) {
                    if c != v && !(c.is_string() && v.as_str() == c.as_str()) {
                        mismatches.push(CatalogMismatch {
                            field: k.clone(),
                            column: c.clone(),
                            json: v.clone(),
                        });
                    }
                }
            }
        }
        let name = ["name", "text", "comment", "message"]
            .iter()
            .find_map(|field| {
                effective
                    .get(*field)
                    .and_then(Value::as_str)
                    .filter(|s| !s.is_empty())
            })
            .map(|text| text.chars().take(160).collect())
            .unwrap_or_else(|| format!("{} {id}", human_label(&t.name)));
        CatalogRecord {
            id,
            name,
            columns,
            attributes: parsed,
            json_error,
            effective,
            mismatches,
        }
    }
    fn lookup_link(&self, table: &str, id: &str) -> Result<Option<CatalogLink>> {
        let Ok(t) = self.table(table) else {
            return Ok(None);
        };
        let Ok(r) = self.record(table, id) else {
            return Ok(None);
        };
        Ok(Some(link_for(&r, t)))
    }
    fn find_values(&self, table: &str, col: &str, val: Option<&Value>) -> Result<Vec<String>> {
        let Some(v) = val else { return Ok(vec![]) };
        let Ok(t) = self.table(table) else {
            return Ok(vec![]);
        };
        if !t.columns.iter().any(|c| c == col) {
            return Ok(vec![]);
        }
        let idcol =
            t.pk.first()
                .map(|x| quote(x))
                .unwrap_or_else(|| "rowid".into());
        let mut s = self.conn.prepare(&format!(
            "SELECT CAST({idcol} AS TEXT) FROM {} WHERE CAST({} AS TEXT)=? LIMIT 200",
            quote(table),
            quote(col)
        ))?;
        Ok(s.query_map([display(Some(v))], |r| r.get(0))?
            .collect::<rusqlite::Result<_>>()?)
    }
    fn find_room_objects(&self, col: &str, id: &str) -> Result<Vec<String>> {
        self.find_values("room_objects", col, Some(&Value::String(id.into())))
    }
}
fn display(v: Option<&Value>) -> String {
    match v {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Null) | None => String::new(),
        Some(x) => x.to_string(),
    }
}
fn filter_expression(table: &TableMeta, field: &str) -> Result<String> {
    if !matches!(
        field,
        "class"
            | "quality"
            | "equipment_type"
            | "item_group"
            | "tier"
            | "is_active"
            | "type"
            | "hidden"
            | "world_id"
            | "zone_id"
            | "parent_id"
    ) {
        return Err(Error::Invalid(format!("неподдерживаемый фильтр: {field}")));
    }
    let column = if table.columns.iter().any(|column| column == field) {
        format!("CAST({} AS TEXT)", quote(field))
    } else {
        "NULL".to_owned()
    };
    if !table.columns.iter().any(|column| column == "attributes") {
        return Ok(column);
    }
    Ok(format!(
        "CASE WHEN json_valid(CAST(attributes AS TEXT)) AND json_type(CASE WHEN json_valid(CAST(attributes AS TEXT)) THEN CAST(attributes AS TEXT) ELSE '{{}}' END,'$.{field}') IS NOT NULL THEN CAST(json_extract(CASE WHEN json_valid(CAST(attributes AS TEXT)) THEN CAST(attributes AS TEXT) ELSE '{{}}' END,'$.{field}') AS TEXT) ELSE {column} END"
    ))
}
fn human_label(s: &str) -> String {
    s.split('_')
        .map(|p| {
            let mut c = p.chars();
            c.next()
                .map(|x| x.to_uppercase().to_string() + c.as_str())
                .unwrap_or_default()
        })
        .collect::<Vec<_>>()
        .join(" ")
}
fn select_cols(t: &TableMeta) -> String {
    if t.columns.is_empty() {
        "rowid".into()
    } else {
        t.columns
            .iter()
            .map(|c| quote(c))
            .collect::<Vec<_>>()
            .join(",")
    }
}
fn order_cols(t: &TableMeta) -> String {
    if t.pk.is_empty() {
        "rowid".into()
    } else {
        t.pk.iter().map(|c| quote(c)).collect::<Vec<_>>().join(",")
    }
}
fn raw_row(r: &rusqlite::Row<'_>, t: &TableMeta) -> rusqlite::Result<Vec<Value>> {
    (0..t.columns.len())
        .map(|i| Ok(sql_value(r.get_ref(i)?)))
        .collect()
}
fn link_for(r: &CatalogRecord, t: &TableMeta) -> CatalogLink {
    CatalogLink {
        table: t.name.clone(),
        id: r.id.clone(),
        label: r.name.clone(),
        kind: t.name.clone(),
        missing: false,
    }
}
fn add_ref(
    out: &mut Vec<(String, String, String, String)>,
    table: &str,
    val: Option<&Value>,
    kind: &str,
    path: &str,
) {
    let Some(v) = val else { return };
    match v {
        Value::Array(a) => {
            for (i, x) in a.iter().enumerate() {
                add_ref(out, table, Some(x), kind, &format!("{path}[{i}]"))
            }
        }
        Value::Null => {}
        _ => {
            let id = display(Some(v));
            if !id.is_empty() {
                out.push((table.into(), id, kind.into(), path.into()))
            }
        }
    }
}
