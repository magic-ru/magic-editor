//! Команды, которые вызывает интерфейс.

use magic_core::store::RoomSummary;
use magic_core::validate::{Issue, KnownRefs, validate_with};
use magic_core::{Room, RoomObject, SaveMode, SaveReport};
use serde::Serialize;
use tauri::State;

use crate::state::AppState;
use magic_core::catalog::{Catalog, CatalogFacet, CatalogLinks, CatalogTable};
use magic_core::entity_drafts;
use serde_json::{Value, json};

fn catalog(state: &AppState) -> Result<Catalog, String> {
    let dir = state.data_dir.as_ref().ok_or("Каталог данных не найден")?;
    Catalog::open_read_only(dir.join("world.db")).map_err(|error| error.to_string())
}

#[tauri::command]
pub async fn catalog_tables(state: State<'_, AppState>) -> Result<Vec<CatalogTable>, String> {
    let mut tables = catalog(&state)?
        .tables()
        .map_err(|error| error.to_string())?;
    for table in &mut tables {
        table.editable = entity_drafts::EDITABLE_TABLES.contains(&table.name.as_str());
    }
    Ok(tables)
}
#[tauri::command]
pub async fn catalog_rows(
    state: State<'_, AppState>,
    table: String,
    query: Option<String>,
    offset: Option<u64>,
    limit: Option<u64>,
    filters: Option<std::collections::BTreeMap<String, String>>,
) -> Result<Value, String> {
    let rows = catalog(&state)?
        .rows_filtered(
            &table,
            query.as_deref(),
            offset.unwrap_or(0),
            limit.unwrap_or(50),
            &filters.unwrap_or_default(),
        )
        .map_err(|error| error.to_string())?;
    let mut entries = Vec::new();
    for record in rows.rows {
        entries.push(state.with_entity_db(|db| entity_drafts::overlay_record(db, &table, record))?);
    }
    Ok(
        json!({"table":rows.table,"primaryKey":rows.primary_key,"total":rows.total,"offset":rows.offset,"rows":entries}),
    )
}
#[tauri::command]
pub async fn catalog_facets(
    state: State<'_, AppState>,
    table: String,
    fields: Vec<String>,
    filters: Option<std::collections::BTreeMap<String, String>>,
) -> Result<Vec<CatalogFacet>, String> {
    catalog(&state)?
        .facets(&table, &fields, &filters.unwrap_or_default())
        .map_err(|error| error.to_string())
}
#[tauri::command]
pub async fn catalog_record(
    state: State<'_, AppState>,
    table: String,
    id: String,
) -> Result<Value, String> {
    let record = catalog(&state)?
        .record(&table, &id)
        .map_err(|error| error.to_string())?;
    state.with_entity_db(|db| entity_drafts::overlay_record(db, &table, record))
}
#[tauri::command]
pub async fn catalog_save(
    state: State<'_, AppState>,
    table: String,
    id: String,
    attributes: Value,
    base_revision: String,
) -> Result<Value, String> {
    let record = catalog(&state)?
        .record(&table, &id)
        .map_err(|error| error.to_string())?;
    state.with_entity_db(|db| entity_drafts::save(db, &table, &record, &attributes, &base_revision))
}
#[tauri::command]
pub async fn catalog_discard(
    state: State<'_, AppState>,
    table: String,
    id: String,
    base_revision: String,
) -> Result<Value, String> {
    let record = catalog(&state)?
        .record(&table, &id)
        .map_err(|error| error.to_string())?;
    state.with_entity_db(|db| entity_drafts::discard(db, &table, &record, &base_revision))
}
#[tauri::command]
pub async fn catalog_links(
    state: State<'_, AppState>,
    table: String,
    id: String,
) -> Result<CatalogLinks, String> {
    catalog(&state)?
        .links(&table, &id)
        .map_err(|error| error.to_string())
}

#[derive(Serialize)]
pub struct WorldInfo {
    pub data_dir: Option<String>,
    pub rooms: usize,
}

#[derive(Serialize)]
pub struct RoomData {
    pub room: Room,
    pub objects: Vec<RoomObject>,
}

#[derive(Serialize)]
pub struct SaveResult {
    pub report: SaveReport,
    /// Путь к бэкапу, если он создан именно этим сохранением.
    pub backup: Option<String>,
}

fn mode(dry_run: bool) -> SaveMode {
    if dry_run {
        SaveMode::DryRun
    } else {
        SaveMode::Commit
    }
}

#[tauri::command]
pub async fn world_info(state: State<'_, AppState>) -> Result<WorldInfo, String> {
    let rooms = state.with_store(|store| store.rooms())?.len();
    Ok(WorldInfo {
        data_dir: state.data_dir.as_ref().map(|dir| dir.display().to_string()),
        rooms,
    })
}

#[tauri::command]
pub async fn list_rooms(state: State<'_, AppState>) -> Result<Vec<RoomSummary>, String> {
    state.with_store(|store| store.rooms())
}

#[tauri::command]
pub async fn load_room(state: State<'_, AppState>, id: i64) -> Result<RoomData, String> {
    state.with_store(|store| {
        Ok(RoomData {
            room: store.room(id)?,
            objects: store.objects(id)?,
        })
    })
}

#[tauri::command]
pub async fn new_room_id(state: State<'_, AppState>) -> Result<i64, String> {
    state.with_store(|store| store.next_room_id())
}

/// Проверка игровых правил: замечания не мешают сохранению, их показывает интерфейс.
#[tauri::command]
pub async fn validate_room(
    state: State<'_, AppState>,
    room: Room,
    objects: Vec<RoomObject>,
) -> Result<Vec<Issue>, String> {
    state.with_store(|store| {
        let mut rooms = store.room_ids()?;
        rooms.insert(room.id);
        let worlds = store.world_ids()?;
        let zones = store.zone_ids()?;
        let known = KnownRefs {
            rooms: &rooms,
            worlds: Some(&worlds),
            zones: Some(&zones),
        };
        Ok(validate_with(&room, &objects, &known))
    })
}

#[tauri::command]
pub async fn save_room(
    state: State<'_, AppState>,
    room: Room,
    objects: Vec<RoomObject>,
    dry_run: bool,
) -> Result<SaveResult, String> {
    let backup = if dry_run { None } else { state.backup_once()? };
    let report = state.with_store(|store| store.save(&room, &objects, mode(dry_run)))?;
    Ok(SaveResult {
        report,
        backup: backup.map(|path| path.display().to_string()),
    })
}

#[tauri::command]
pub async fn delete_room(state: State<'_, AppState>, id: i64) -> Result<usize, String> {
    state.backup_once()?;
    state.with_store(|store| store.delete_room(id))
}

#[tauri::command]
pub async fn quest_route(state: State<'_, AppState>, id: String) -> Result<Value, String> {
    let source = state
        .data_dir
        .as_ref()
        .ok_or("Каталог данных не найден")?
        .join("world.db");
    state.with_entity_db(|db| magic_core::quest_route::route(&source, db, &id))
}

#[tauri::command]
pub async fn quest_plan(state: State<'_, AppState>) -> Result<Value, String> {
    state.with_entity_db(|db| magic_core::quest_export::plan(db))
}

#[tauri::command]
pub async fn quest_export(state: State<'_, AppState>, revision: String) -> Result<Value, String> {
    let source = state
        .data_dir
        .as_ref()
        .ok_or("Каталог данных не найден")?
        .join("world.db");
    state.with_entity_db(|db| magic_core::quest_export::export(&source, db, &revision))
}

#[tauri::command]
pub async fn quest_choices(state: State<'_, AppState>) -> Result<Value, String> {
    let source = state
        .data_dir
        .as_ref()
        .ok_or("Каталог данных не найден")?
        .join("world.db");
    magic_core::quest_studio::catalog(&source)
}

#[tauri::command]
pub async fn quest_projects(state: State<'_, AppState>) -> Result<Value, String> {
    state.with_entity_db(|db| magic_core::quest_studio::list(db))
}

#[tauri::command]
pub async fn quest_save(
    state: State<'_, AppState>,
    id: String,
    project: Value,
    revision: String,
) -> Result<Value, String> {
    let source = state
        .data_dir
        .as_ref()
        .ok_or("Каталог данных не найден")?
        .join("world.db");
    state.with_entity_db(|db| magic_core::quest_studio::save(&source, db, &id, &project, &revision))
}

#[tauri::command]
pub async fn quest_delete(
    state: State<'_, AppState>,
    id: String,
    revision: String,
) -> Result<Value, String> {
    state.with_entity_db(|db| magic_core::quest_studio::discard(db, &id, &revision))
}
