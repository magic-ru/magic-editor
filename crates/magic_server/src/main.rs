use std::{
    convert::Infallible,
    fs::File,
    net::SocketAddr,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use axum::{
    Json, Router,
    body::Body,
    extract::DefaultBodyLimit,
    extract::{Path as UrlPath, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{
        IntoResponse, Response,
        sse::{Event, Sse},
    },
    routing::{get, post},
};
use clap::Parser;
use magic_core::{
    Catalog, Store, entity_drafts,
    model::{Room, RoomObject},
    validate::{KnownRefs, validate_with},
};
use rusqlite::{Connection, OptionalExtension, params};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

#[derive(Parser)]
struct Args {
    #[arg(long, default_value = "127.0.0.1:20310")]
    bind: SocketAddr,
    #[arg(long, value_name = "HOST:PORT")]
    allow_host: Vec<String>,
    #[arg(long, default_value = "data")]
    data_dir: PathBuf,
    #[arg(long, default_value = "workspace")]
    workspace: PathBuf,
    #[arg(long, default_value = "app/dist")]
    frontend: PathBuf,
}
#[derive(Clone)]
struct App {
    source: PathBuf,
    graphics: PathBuf,
    frontend: PathBuf,
    token: String,
    viewer_token: Option<String>,
    sessions: Arc<Mutex<std::collections::HashMap<String, WebSession>>>,
    db: Arc<Mutex<Connection>>,
    _lock: Arc<File>,
    events: tokio::sync::broadcast::Sender<String>,
    allowed_hosts: Arc<std::collections::HashSet<String>>,
}
#[derive(Clone)]
struct WebSession {
    role: &'static str,
    csrf: String,
    client_id: String,
    expires: std::time::Instant,
}
#[derive(Serialize)]
struct ApiError {
    message: String,
    code: &'static str,
}
fn err(status: StatusCode, code: &'static str, msg: &str) -> Response {
    (
        status,
        Json(ApiError {
            message: msg.into(),
            code,
        }),
    )
        .into_response()
}
fn session_entry(app: &App, h: &HeaderMap) -> Option<WebSession> {
    h.get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| {
            s.split(';')
                .find_map(|p| p.trim().strip_prefix("magic_session="))
        })
        .and_then(|v| app.sessions.lock().unwrap().get(v).cloned())
        .filter(|session| session.expires > std::time::Instant::now())
}
fn origin_ok(h: &HeaderMap) -> bool {
    let Some(o) = h.get(header::ORIGIN).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let Some(host) = h.get(header::HOST).and_then(|v| v.to_str().ok()) else {
        return false;
    };
    let Some((scheme, authority)) = o.split_once("://") else {
        return false;
    };
    (scheme == "http" || scheme == "https")
        && !authority.is_empty()
        && !authority.contains('/')
        && authority.eq_ignore_ascii_case(host)
}
fn host_ok(a: &App, h: &HeaderMap) -> bool {
    h.get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| a.allowed_hosts.contains(&v.to_ascii_lowercase()))
}
async fn session(State(a): State<App>, h: HeaderMap) -> Response {
    if !host_ok(&a, &h) {
        return err(StatusCode::BAD_REQUEST, "host", "Host rejected");
    }
    if let Some(session) = session_entry(&a, &h) {
        Json(json!({"authenticated":true,"role":session.role,"csrf":session.csrf,"clientId":session.client_id}))
            .into_response()
    } else {
        Json(json!({"authenticated":false,"role":"viewer"})).into_response()
    }
}
#[derive(Deserialize)]
struct Pair {
    token: String,
}
async fn pair(State(a): State<App>, h: HeaderMap, Json(p): Json<Pair>) -> Response {
    let role = if p.token == a.token {
        "editor"
    } else if a.viewer_token.as_deref() == Some(&p.token) {
        "viewer"
    } else {
        ""
    };
    if p.token.len() > 512 || !host_ok(&a, &h) || !origin_ok(&h) || role.is_empty() {
        return err(StatusCode::UNAUTHORIZED, "unauthorized", "Pairing rejected");
    };
    let id = hex::encode(rand::random::<[u8; 32]>());
    let session = WebSession {
        role,
        csrf: hex::encode(rand::random::<[u8; 32]>()),
        client_id: hex::encode(rand::random::<[u8; 8]>()),
        expires: std::time::Instant::now() + std::time::Duration::from_secs(86400),
    };
    let mut sessions = a.sessions.lock().unwrap();
    sessions.retain(|_, session| session.expires > std::time::Instant::now());
    if sessions.len() >= 256 {
        return err(
            StatusCode::TOO_MANY_REQUESTS,
            "sessions",
            "Too many sessions",
        );
    }
    sessions.insert(id.clone(), session.clone());
    drop(sessions);
    let mut r = Json(
        json!({"authenticated":true,"role":role,"csrf":session.csrf,"clientId":session.client_id}),
    )
    .into_response();
    let secure = h
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|s| s.starts_with("https://"));
    let cookie = format!(
        "magic_session={id}; HttpOnly; SameSite=Strict; Path=/{}",
        if secure { "; Secure" } else { "" }
    );
    r.headers_mut()
        .insert(header::SET_COOKIE, HeaderValue::from_str(&cookie).unwrap());
    r
}
fn guard(a: &App, h: &HeaderMap, write: bool) -> Result<(), Response> {
    if !host_ok(a, h) {
        return Err(err(StatusCode::BAD_REQUEST, "host", "Host rejected"));
    }
    let Some(session) = session_entry(a, h) else {
        return Err(err(
            StatusCode::UNAUTHORIZED,
            "unauthorized",
            "Authentication required",
        ));
    };
    if write && session.role != "editor" {
        return Err(err(StatusCode::FORBIDDEN, "role", "Только просмотр"));
    }
    if write
        && (!origin_ok(h)
            || h.get("x-csrf-token").and_then(|v| v.to_str().ok()) != Some(session.csrf.as_str()))
    {
        return Err(err(StatusCode::FORBIDDEN, "csrf", "Request rejected"));
    }
    Ok(())
}
fn source(a: &App) -> Result<Store, Response> {
    Store::open_read_only(&a.source).map_err(|_| {
        err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "storage",
            "Unable to read world data",
        )
    })
}
async fn command(
    State(a): State<App>,
    h: HeaderMap,
    UrlPath(cmd): UrlPath<String>,
    body: Option<Json<Value>>,
) -> Response {
    match tokio::task::spawn_blocking(move || run_command(a, h, cmd, body)).await {
        Ok(response) => response,
        Err(_) => err(
            StatusCode::INTERNAL_SERVER_ERROR,
            "command",
            "Command failed",
        ),
    }
}

fn run_command(a: App, h: HeaderMap, cmd: String, body: Option<Json<Value>>) -> Response {
    let writing = matches!(
        cmd.as_str(),
        "save_room"
            | "delete_room"
            | "new_room_id"
            | "catalog_save"
            | "catalog_discard"
            | "quest_save"
            | "quest_delete"
            | "quest_export"
            | "quest_plan"
    );
    if let Err(r) = guard(&a, &h, writing) {
        return r;
    }
    let args = body.map(|x| x.0).unwrap_or(Value::Null);
    let s = match source(&a) {
        Ok(s) => s,
        Err(e) => return e,
    };
    let result: Result<Value, Response> = (|| match cmd.as_str() {
        "presence" => {
            let session = session_entry(&a, &h).ok_or_else(|| {
                err(
                    StatusCode::UNAUTHORIZED,
                    "unauthorized",
                    "Authentication required",
                )
            })?;
            if !origin_ok(&h)
                || h.get("x-csrf-token").and_then(|v| v.to_str().ok())
                    != Some(session.csrf.as_str())
            {
                return Err(err(StatusCode::FORBIDDEN, "csrf", "Request rejected"));
            }
            let room_id = args["roomId"]
                .as_i64()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "roomId required"))?;
            let cursor = match (args["cursor"]["x"].as_i64(), args["cursor"]["y"].as_i64()) {
                (Some(x), Some(y)) if (0..37).contains(&x) && (0..37).contains(&y) => {
                    json!({"x":x,"y":y})
                }
                _ => Value::Null,
            };
            let event = json!({"type":"presence","roomId":room_id,"clientId":session.client_id,"name":format!("{} {}",if session.role=="viewer" {"Наблюдатель"} else {"Редактор"},&session.client_id[..4]),"role":session.role,"cursor":cursor});
            let _ = a.events.send(event.to_string());
            Ok(json!({"clientId":session.client_id}))
        }
        "catalog_tables" => {
            let c = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            let mut tables = c.tables().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog read failed",
                )
            })?;
            for table in &mut tables {
                table.editable = entity_drafts::EDITABLE_TABLES.contains(&table.name.as_str());
            }
            serde_json::to_value(tables).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog response failed",
                )
            })
        }
        "catalog_rows" => {
            let table = args["table"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "table required"))?;
            let query = args["query"].as_str();
            let offset = args["offset"].as_u64().unwrap_or(0);
            let limit = args["limit"].as_u64().unwrap_or(50).clamp(1, 100);
            let c = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            let filters = catalog_filters(&args)?;
            let rows = c
                .rows_filtered(table, query, offset, limit, &filters)
                .map_err(|_| err(StatusCode::BAD_REQUEST, "catalog", "Invalid table or query"))?;
            let db = a.db.lock().unwrap();
            let entries: Result<Vec<Value>, _> = rows
                .rows
                .into_iter()
                .map(|record| entity_drafts::overlay_record(&db, table, record))
                .collect();
            Ok(
                json!({"table":rows.table,"primaryKey":rows.primary_key,"total":rows.total,"offset":rows.offset,"rows":entries.map_err(|_|err(StatusCode::INTERNAL_SERVER_ERROR,"draft","Draft overlay failed"))?}),
            )
        }
        "catalog_facets" => {
            let table = args["table"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "table required"))?;
            let fields: Vec<String> =
                serde_json::from_value(args["fields"].clone()).map_err(|_| {
                    err(
                        StatusCode::BAD_REQUEST,
                        "invalid",
                        "fields must be an array of strings",
                    )
                })?;
            let filters = catalog_filters(&args)?;
            let catalog = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            serde_json::to_value(catalog.facets(table, &fields, &filters).map_err(|_| {
                err(
                    StatusCode::BAD_REQUEST,
                    "catalog",
                    "Invalid table or filters",
                )
            })?)
            .map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog response failed",
                )
            })
        }
        "catalog_record" => {
            let table = args["table"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "table required"))?;
            let id = args["id"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "id must be a string"))?;
            let c = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            let record = c.record(table, id).map_err(|_| {
                err(
                    StatusCode::NOT_FOUND,
                    "not_found",
                    "Catalog record not found",
                )
            })?;
            entity_drafts::overlay_record(&a.db.lock().unwrap(), table, record).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "draft",
                    "Draft overlay failed",
                )
            })
        }
        "catalog_save" | "catalog_discard" => {
            let table = args["table"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "table required"))?;
            let id = args["id"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "id required"))?;
            let expected = args["baseRevision"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "baseRevision required"))?;
            let catalog = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            let record = catalog
                .record(table, id)
                .map_err(|_| err(StatusCode::NOT_FOUND, "not_found", "Record not found"))?;
            let mut db = a.db.lock().unwrap();
            let result = if cmd == "catalog_save" {
                entity_drafts::save(&mut db, table, &record, &args["attributes"], expected)
            } else {
                entity_drafts::discard(&mut db, table, &record, expected)
            };
            let value = result.map_err(|error| match error {
                entity_drafts::DraftError::Invalid(message) => {
                    err(StatusCode::BAD_REQUEST, "invalid", message)
                }
                entity_drafts::DraftError::Conflict => err(
                    StatusCode::CONFLICT,
                    "conflict",
                    "Черновик изменён другим участником. Локальный текст не потерян.",
                ),
                entity_drafts::DraftError::Storage => err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "draft",
                    "Draft storage failed",
                ),
            })?;
            drop(db);
            let _ = a.events.send(json!({"type":"entity-saved","table":table,"id":id,"revision":value["revision"],"draft":value["draft"]}).to_string());
            Ok(value)
        }
        "quest_choices" => magic_core::quest_studio::catalog(&a.source)
            .map_err(|msg| err(StatusCode::UNPROCESSABLE_ENTITY, "quest", &msg)),
        "quest_save" | "quest_delete" => {
            let id = args["id"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "quest", "Не указано задание"))?;
            let revision = args["revision"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "quest", "Не указана версия"))?;
            let mut db = a.db.lock().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "storage",
                    "Хранилище недоступно",
                )
            })?;
            if cmd == "quest_save" {
                magic_core::quest_studio::save(&a.source, &mut db, id, &args["project"], revision)
            } else {
                magic_core::quest_studio::discard(&mut db, id, revision)
            }
            .map_err(|msg| err(StatusCode::UNPROCESSABLE_ENTITY, "quest", &msg))
        }
        "quest_projects" | "quest_route" | "quest_plan" | "quest_export" => {
            let db = a.db.lock().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "storage",
                    "Хранилище недоступно",
                )
            })?;
            match cmd.as_str() {
                "quest_route" => magic_core::quest_route::route(
                    &a.source,
                    &db,
                    args["id"].as_str().ok_or_else(|| {
                        err(StatusCode::BAD_REQUEST, "invalid", "Не указано задание")
                    })?,
                ),
                "quest_projects" => magic_core::quest_studio::list(&db),
                "quest_plan" => magic_core::quest_export::plan(&db),
                _ => magic_core::quest_export::export(
                    &a.source,
                    &db,
                    args["revision"].as_str().ok_or_else(|| {
                        err(StatusCode::BAD_REQUEST, "invalid", "Не указана версия")
                    })?,
                ),
            }
            .map_err(|msg| err(StatusCode::UNPROCESSABLE_ENTITY, "quest", &msg))
        }
        "catalog_links" => {
            let table = args["table"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "table required"))?;
            let id = args["id"]
                .as_str()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "id must be a string"))?;
            let c = Catalog::open_read_only(&a.source).map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog unavailable",
                )
            })?;
            serde_json::to_value(c.links(table, id).map_err(|_| {
                err(
                    StatusCode::NOT_FOUND,
                    "not_found",
                    "Catalog record not found",
                )
            })?)
            .map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "catalog",
                    "Catalog response failed",
                )
            })
        }
        "world_info" => Ok(
            json!({"data_dir":null,"rooms":s.rooms().map_err(|_|err(StatusCode::INTERNAL_SERVER_ERROR,"storage","Read failed"))?.len()}),
        ),
        "list_rooms" => {
            let mut v: Vec<Value> = s
                .rooms()
                .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "storage", "Read failed"))?
                .into_iter()
                .map(|r| json!(r))
                .collect();
            let db = a.db.lock().unwrap();
            let mut q = db
                .prepare("SELECT room_id, payload FROM drafts ORDER BY room_id")
                .unwrap();
            let rows = q
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .unwrap();
            for row in rows.flatten() {
                if let Ok(x) = serde_json::from_str::<Value>(&row.1) {
                    v.retain(|r| r["id"] != row.0);
                    v.push(json!({"id":row.0,"name":x["room"]["name"],"zone_id":x["room"]["zone_id"],"world_id":x["room"]["world_id"],"world_x":x["room"]["world_x"],"world_y":x["room"]["world_y"],"objects":x["objects"].as_array().map_or(0,|a|a.len()),"draft":true}));
                }
            }
            Ok(json!(v))
        }
        "new_room_id" => {
            let n = s
                .next_room_id()
                .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "storage", "Read failed"))?;
            let mut db = a.db.lock().unwrap();
            let tx = db.transaction().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "storage",
                    "Reservation failed",
                )
            })?;
            let mut id = n.max(1);
            while tx
                .query_row("SELECT 1 FROM drafts WHERE room_id=?1 UNION ALL SELECT 1 FROM room_reservations WHERE room_id=?1", [id], |_| Ok(()))
                .optional()
                .unwrap()
                .is_some()
            {
                id += 1
            }
            tx.execute("INSERT INTO room_reservations(room_id) VALUES(?1)", [id])
                .map_err(|_| {
                    err(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "storage",
                        "Reservation failed",
                    )
                })?;
            tx.commit().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "storage",
                    "Reservation failed",
                )
            })?;
            Ok(json!(id))
        }
        "load_room" => {
            let id = args["id"]
                .as_i64()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "Missing id"))?;
            let db = a.db.lock().unwrap();
            if let Some((payload, rev)) = db
                .query_row(
                    "SELECT payload,revision FROM drafts WHERE room_id=?1",
                    [id],
                    |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)),
                )
                .optional()
                .unwrap()
            {
                let mut val: Value = serde_json::from_str(&payload).unwrap();
                val["revision"] = json!(rev);
                return Ok(val);
            }
            drop(db);
            let room = s
                .room(id)
                .map_err(|_| err(StatusCode::NOT_FOUND, "not_found", "Room not found"))?;
            let objects = s
                .objects(id)
                .map_err(|_| err(StatusCode::NOT_FOUND, "not_found", "Room not found"))?;
            let rev = hash(&json!([room, objects]));
            Ok(json!({"room":room,"objects":objects,"revision":rev}))
        }
        "validate_room" => {
            let room: Room = serde_json::from_value(args["room"].clone())
                .map_err(|_| err(StatusCode::BAD_REQUEST, "invalid", "Invalid room"))?;
            let objects: Vec<RoomObject> = serde_json::from_value(args["objects"].clone())
                .map_err(|_| err(StatusCode::BAD_REQUEST, "invalid", "Invalid objects"))?;
            let ids = s.room_ids().unwrap_or_default();
            let worlds = s.world_ids().unwrap_or_default();
            let zones = s.zone_ids().unwrap_or_default();
            let refs = KnownRefs {
                rooms: &ids,
                worlds: Some(&worlds),
                zones: Some(&zones),
            };
            Ok(json!(validate_with(&room, &objects, &refs)))
        }
        "save_room" => {
            let mut room: Room = serde_json::from_value(args["room"].clone())
                .map_err(|_| err(StatusCode::BAD_REQUEST, "invalid", "Invalid room"))?;
            let mut objects: Vec<RoomObject> = serde_json::from_value(args["objects"].clone())
                .map_err(|_| err(StatusCode::BAD_REQUEST, "invalid", "Invalid objects"))?;
            let base = args
                .get("baseRevision")
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "baseRevision required"))?;
            if !base.is_null() && !base.is_string() {
                return Err(err(
                    StatusCode::BAD_REQUEST,
                    "invalid",
                    "Invalid baseRevision",
                ));
            }
            room.check().map_err(|_| {
                err(
                    StatusCode::UNPROCESSABLE_ENTITY,
                    "structure",
                    "Invalid room structure",
                )
            })?;
            let mut seen = std::collections::HashSet::new();
            for object in &objects {
                if object.room_id != room.id || object.id.is_some_and(|id| !seen.insert(id)) {
                    return Err(err(
                        StatusCode::UNPROCESSABLE_ENTITY,
                        "structure",
                        "Invalid object structure",
                    ));
                }
            }
            let base = base.as_str();
            let ids = s.room_ids().unwrap_or_default();
            let mut db = a.db.lock().unwrap();
            let tx = db.transaction().map_err(|_| {
                err(
                    StatusCode::INTERNAL_SERVER_ERROR,
                    "storage",
                    "Draft save failed",
                )
            })?;
            let old: Option<String> = tx
                .query_row(
                    "SELECT revision FROM drafts WHERE room_id=?1",
                    [room.id],
                    |r| r.get(0),
                )
                .optional()
                .map_err(|_| {
                    err(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "storage",
                        "Draft save failed",
                    )
                })?;
            let initial = if ids.contains(&room.id) {
                let sr = s
                    .room(room.id)
                    .map_err(|_| err(StatusCode::NOT_FOUND, "not_found", "Room not found"))?;
                let so = s
                    .objects(room.id)
                    .map_err(|_| err(StatusCode::NOT_FOUND, "not_found", "Room not found"))?;
                hash(&json!([sr, so]))
            } else {
                String::new()
            };
            let expected = old.as_deref().unwrap_or(&initial);
            if base.unwrap_or("") != expected {
                let ancestor = &args["baseSnapshot"];
                let trusted = base.is_some_and(|revision| {
                    revision == hash(ancestor)
                        || revision == hash(&json!([ancestor["room"], ancestor["objects"]]))
                });
                let remote_payload: Option<String> = tx
                    .query_row(
                        "SELECT payload FROM drafts WHERE room_id=?1",
                        [room.id],
                        |r| r.get(0),
                    )
                    .optional()
                    .map_err(|_| {
                        err(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "storage",
                            "Draft read failed",
                        )
                    })?;
                if !trusted || remote_payload.is_none() {
                    return Err((StatusCode::CONFLICT,Json(json!({"message":"Черновик изменён другим участником. Локальные правки не потеряны.","code":"conflict","revision":expected}))).into_response());
                }
                let remote: Value =
                    serde_json::from_str(&remote_payload.unwrap()).map_err(|_| {
                        err(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "storage",
                            "Draft read failed",
                        )
                    })?;
                let merged = magic_core::collaboration::merge_draft(ancestor, &json!({"room":room,"objects":objects}), &remote)
                    .map_err(|paths| (StatusCode::CONFLICT,Json(json!({"message":"Конфликт правок: изменены одни и те же поля. Ваши изменения сохранены локально.","code":"conflict","revision":expected,"paths":paths}))).into_response())?;
                room = serde_json::from_value(merged["room"].clone())
                    .map_err(|_| err(StatusCode::BAD_REQUEST, "invalid", "Invalid merged room"))?;
                objects = serde_json::from_value(merged["objects"].clone()).map_err(|_| {
                    err(StatusCode::BAD_REQUEST, "invalid", "Invalid merged objects")
                })?;
            }
            if args["dryRun"] != true {
                let mut next: i64 = tx
                    .query_row(
                        "SELECT value FROM editor_meta WHERE key='next_object_id'",
                        [],
                        |r| r.get(0),
                    )
                    .map_err(|_| {
                        err(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "storage",
                            "Draft save failed",
                        )
                    })?;
                let mut created = Vec::new();
                for o in &mut objects {
                    if o.id.is_none() {
                        loop {
                            let used:bool=tx.query_row("SELECT EXISTS(SELECT 1 FROM draft_object_ids WHERE object_id=?1)",[next],|r|r.get(0)).unwrap_or(true);
                            if !used {
                                break;
                            }
                            next -= 1;
                        }
                        o.id = Some(next);
                        created.push(next);
                        next -= 1;
                    }
                }
                for o in &objects {
                    if let Some(id) = o.id.filter(|id| *id < 0) {
                        let owner: Option<i64> = tx
                            .query_row(
                                "SELECT room_id FROM draft_object_ids WHERE object_id=?1",
                                [id],
                                |r| r.get(0),
                            )
                            .optional()
                            .unwrap_or(None);
                        if owner.is_some_and(|x| x != room.id) {
                            return Err(err(
                                StatusCode::CONFLICT,
                                "object_id_conflict",
                                "Draft object ID already in use",
                            ));
                        }
                    }
                }
                tx.execute("DELETE FROM draft_object_ids WHERE room_id=?1", [room.id])
                    .map_err(|_| {
                        err(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "storage",
                            "Draft save failed",
                        )
                    })?;
                for o in &objects {
                    if let Some(id) = o.id.filter(|id| *id < 0) {
                        tx.execute(
                            "INSERT INTO draft_object_ids(object_id,room_id) VALUES(?1,?2)",
                            params![id, room.id],
                        )
                        .map_err(|_| {
                            err(
                                StatusCode::CONFLICT,
                                "object_id_conflict",
                                "Draft object ID already in use",
                            )
                        })?;
                    }
                }
                tx.execute(
                    "UPDATE editor_meta SET value=?1 WHERE key='next_object_id'",
                    [next],
                )
                .map_err(|_| {
                    err(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "storage",
                        "Draft save failed",
                    )
                })?;
                tx.execute("DELETE FROM room_reservations WHERE room_id=?1", [room.id])
                    .map_err(|_| {
                        err(
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "storage",
                            "Draft save failed",
                        )
                    })?;
                let payload = json!({"room":room,"objects":objects});
                let rev = hash(&payload);
                tx.execute("INSERT INTO drafts(room_id,payload,revision) VALUES(?1,?2,?3) ON CONFLICT(room_id) DO UPDATE SET payload=excluded.payload,revision=excluded.revision",params![room.id,payload.to_string(),rev]).map_err(|_|err(StatusCode::INTERNAL_SERVER_ERROR,"storage","Draft save failed"))?;
                tx.commit().map_err(|_| {
                    err(
                        StatusCode::INTERNAL_SERVER_ERROR,
                        "storage",
                        "Draft save failed",
                    )
                })?;
                let _ = a
                    .events
                    .send(json!({"type":"room-saved","roomId":room.id,"revision":rev}).to_string());
                Ok(
                    json!({"report":{"room_created":old.is_none(),"objects_created":created,"objects_updated":objects.len(),"objects_deleted":0},"backup":null,"revision":rev,"snapshot":payload}),
                )
            } else {
                tx.rollback().ok();
                Ok(
                    json!({"report":{"room_created":old.is_none(),"objects_created":[],"objects_updated":objects.len(),"objects_deleted":0},"backup":null,"revision":expected}),
                )
            }
        }
        "delete_room" => {
            let id = args["id"]
                .as_i64()
                .ok_or_else(|| err(StatusCode::BAD_REQUEST, "invalid", "Missing id"))?;
            if s.room_ids()
                .map_err(|_| err(StatusCode::INTERNAL_SERVER_ERROR, "storage", "Read failed"))?
                .contains(&id)
            {
                return Err(err(
                    StatusCode::CONFLICT,
                    "published",
                    "Published rooms cannot be deleted",
                ));
            }
            let mut db = a.db.lock().unwrap();
            let tx = db.transaction().unwrap();
            let rev: Option<String> = tx
                .query_row("SELECT revision FROM drafts WHERE room_id=?1", [id], |r| {
                    r.get(0)
                })
                .optional()
                .unwrap();
            if rev.as_deref() != args["baseRevision"].as_str() {
                return Err((
                    StatusCode::CONFLICT,
                    Json(json!({"message":"Draft changed","code":"conflict","revision":rev})),
                )
                    .into_response());
            }
            tx.execute("DELETE FROM drafts WHERE room_id=?1", [id])
                .unwrap();
            tx.execute("DELETE FROM draft_object_ids WHERE room_id=?1", [id])
                .unwrap();
            tx.execute("DELETE FROM room_reservations WHERE room_id=?1", [id])
                .unwrap();
            tx.commit().unwrap();
            let _ = a
                .events
                .send(json!({"type":"room-deleted","roomId":id}).to_string());
            Ok(json!(0))
        }
        _ => Err(err(StatusCode::NOT_FOUND, "not_found", "Unknown command")),
    })();
    match result {
        Ok(v) => Json(v).into_response(),
        Err(e) => e,
    }
}
fn hash(v: &Value) -> String {
    hex::encode(Sha256::digest(serde_json::to_vec(v).unwrap_or_default()))
}
fn catalog_filters(args: &Value) -> Result<std::collections::BTreeMap<String, String>, Response> {
    if args.get("filters").is_none_or(Value::is_null) {
        return Ok(Default::default());
    }
    serde_json::from_value(args["filters"].clone()).map_err(|_| {
        err(
            StatusCode::BAD_REQUEST,
            "invalid",
            "filters must be string values",
        )
    })
}
async fn asset(State(a): State<App>, h: HeaderMap, UrlPath(path): UrlPath<String>) -> Response {
    if let Err(e) = guard(&a, &h, false) {
        return e;
    }
    serve_file(&a.graphics, &path)
}
fn serve_file(root: &Path, path: &str) -> Response {
    if path.is_empty() || path.contains('\\') || path.split('/').any(|s| s == ".." || s.is_empty())
    {
        return err(StatusCode::NOT_FOUND, "not_found", "Not found");
    }
    let root = match root.canonicalize() {
        Ok(p) => p,
        Err(_) => return err(StatusCode::NOT_FOUND, "not_found", "Not found"),
    };
    let mut current = root.clone();
    for part in path.split('/') {
        current.push(part);
        let md = match std::fs::symlink_metadata(&current) {
            Ok(m) => m,
            Err(_) => return err(StatusCode::NOT_FOUND, "not_found", "Not found"),
        };
        if md.file_type().is_symlink() {
            return err(StatusCode::NOT_FOUND, "not_found", "Not found");
        }
    }
    let full = match current.canonicalize() {
        Ok(p) if p.starts_with(&root) => p,
        _ => return err(StatusCode::NOT_FOUND, "not_found", "Not found"),
    };
    let bytes = match std::fs::read(full) {
        Ok(b) => b,
        Err(_) => return err(StatusCode::NOT_FOUND, "not_found", "Not found"),
    };
    let mime = match Path::new(path)
        .extension()
        .and_then(|s| s.to_str())
        .unwrap_or("")
    {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "svg" => "image/svg+xml",
        "webp" => "image/webp",
        "json" => "application/json",
        "js" => "text/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "ttf" => "font/ttf",
        "html" => "text/html; charset=utf-8",
        _ => "application/octet-stream",
    };
    ([(header::CONTENT_TYPE, mime)], Body::from(bytes)).into_response()
}
async fn spa(State(a): State<App>, h: HeaderMap) -> Response {
    if !host_ok(&a, &h) {
        return err(StatusCode::BAD_REQUEST, "host", "Host rejected");
    }
    match serve_file(&a.frontend, "index.html") {
        r if r.status().is_success() => r,
        _ => err(
            StatusCode::NOT_FOUND,
            "not_found",
            "Frontend build not found",
        ),
    }
}
async fn frontend_asset(
    State(a): State<App>,
    h: HeaderMap,
    UrlPath(path): UrlPath<String>,
) -> Response {
    if !host_ok(&a, &h) {
        return err(StatusCode::BAD_REQUEST, "host", "Host rejected");
    }
    serve_file(&a.frontend, &format!("assets/{path}"))
}
async fn events_stream(State(a): State<App>, h: HeaderMap) -> Response {
    if let Err(e) = guard(&a, &h, false) {
        return e;
    }
    let rx = a.events.subscribe();
    let stream = futures_util::stream::unfold(rx, |mut rx| async move {
        loop {
            match rx.recv().await {
                Ok(s) => {
                    let name = serde_json::from_str::<Value>(&s)
                        .ok()
                        .and_then(|v| v.get("type").and_then(Value::as_str).map(str::to_owned))
                        .unwrap_or_else(|| "message".into());
                    return Some((
                        Ok::<Event, Infallible>(Event::default().event(name).data(s)),
                        rx,
                    ));
                }
                Err(tokio::sync::broadcast::error::RecvError::Lagged(_)) => continue,
                Err(_) => return None,
            }
        }
    });
    Sse::new(stream)
        .keep_alive(axum::response::sse::KeepAlive::default())
        .into_response()
}
#[tokio::main]
async fn main() {
    use fs2::FileExt;
    let args = Args::parse();
    let source = args.data_dir.join("world.db");
    if !args.workspace.exists() {
        std::fs::create_dir_all(&args.workspace).expect("create workspace")
    }
    let source_real = source.canonicalize().expect("source world.db missing");
    let work_real = args
        .workspace
        .canonicalize()
        .expect("workspace unavailable");
    assert_ne!(source_real, work_real, "source and workspace must differ");
    let sidecar = work_real.join("editor.db");
    magic_core::workspace::check_sidecar(&source_real, &sidecar).expect("unsafe editor workspace");
    let lock_path = work_real.join(".magic-editor.lock");
    let lock_file = std::fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(lock_path)
        .expect("open workspace lock");
    lock_file
        .try_lock_exclusive()
        .expect("workspace already locked");
    let token = std::env::var("MAGIC_EDITOR_WEB_TOKEN").unwrap_or_else(|_| {
        if !args.bind.ip().is_loopback() {
            panic!("MAGIC_EDITOR_WEB_TOKEN required for non-loopback bind")
        };
        let t = hex::encode(rand::random::<[u8; 16]>());
        eprintln!("Pairing token (shown once): {t}");
        t
    });
    assert!(
        !token.is_empty() && token.len() <= 512,
        "MAGIC_EDITOR_WEB_TOKEN must contain 1..512 bytes"
    );
    let conn = Connection::open(work_real.join("editor.db")).expect("open sidecar");
    entity_drafts::initialize(&conn).expect("initialize entity drafts");
    conn.execute_batch("CREATE TABLE IF NOT EXISTS drafts(room_id INTEGER PRIMARY KEY,payload TEXT NOT NULL,revision TEXT NOT NULL); CREATE TABLE IF NOT EXISTS room_reservations(room_id INTEGER PRIMARY KEY); CREATE TABLE IF NOT EXISTS draft_object_ids(object_id INTEGER PRIMARY KEY,room_id INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS editor_meta(key TEXT PRIMARY KEY,value INTEGER NOT NULL); INSERT OR IGNORE INTO editor_meta(key,value) VALUES('next_object_id',-1);").unwrap();
    let (event_tx, _) = tokio::sync::broadcast::channel(128);
    let mut hosts = std::collections::HashSet::new();
    if !args.bind.ip().is_unspecified() {
        hosts.insert(args.bind.to_string().to_ascii_lowercase());
    }
    if args.bind.ip().is_loopback() || args.bind.ip().is_unspecified() {
        hosts.insert(format!("localhost:{}", args.bind.port()));
        hosts.insert(format!("127.0.0.1:{}", args.bind.port()));
        hosts.insert(format!("[::1]:{}", args.bind.port()));
    }
    for host in &args.allow_host {
        let authority: http::uri::Authority = host.parse().expect("invalid --allow-host authority");
        assert!(
            !host.contains('@') && authority.port_u16() == Some(args.bind.port()),
            "--allow-host requires a hostname and the listener port"
        );
        hosts.insert(host.to_ascii_lowercase());
    }
    let app = App {
        source: source_real,
        graphics: args.data_dir.join("grafic"),
        frontend: args.frontend,
        token,
        viewer_token: std::env::var("MAGIC_EDITOR_VIEWER_TOKEN")
            .ok()
            .filter(|value| !value.is_empty() && value.len() <= 512),
        sessions: Arc::new(Mutex::new(Default::default())),
        db: Arc::new(Mutex::new(conn)),
        _lock: Arc::new(lock_file),
        events: event_tx,
        allowed_hosts: Arc::new(hosts),
    };
    let router = Router::new()
        .route("/", get(spa))
        .route("/assets/{*path}", get(frontend_asset))
        .route("/api/v1/session", get(session).post(pair))
        .route("/api/v1/events", get(events_stream))
        .route("/api/v1/commands/{command}", post(command))
        .route("/game-assets/{*path}", get(asset))
        .fallback(spa)
        .layer(axum::middleware::from_fn(security_headers))
        .layer(DefaultBodyLimit::max(4 * 1024 * 1024))
        .with_state(app);
    let listener = tokio::net::TcpListener::bind(args.bind).await.unwrap();
    axum::serve(listener, router)
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await
        .unwrap();
}

async fn security_headers(
    request: axum::extract::Request,
    next: axum::middleware::Next,
) -> Response {
    let mut response = next.run(request).await;
    let headers = response.headers_mut();
    headers.insert(
        "x-content-type-options",
        HeaderValue::from_static("nosniff"),
    );
    headers.insert("referrer-policy", HeaderValue::from_static("same-origin"));
    headers.insert("x-frame-options", HeaderValue::from_static("DENY"));
    headers.insert("content-security-policy", HeaderValue::from_static("default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"));
    if response
        .headers()
        .get(header::CONTENT_TYPE)
        .is_some_and(|value| value.as_bytes().starts_with(b"text/html"))
    {
        response
            .headers_mut()
            .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-cache"));
    }
    response
}
