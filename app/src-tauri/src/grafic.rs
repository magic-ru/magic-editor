//! Протокол `grafic://`: отдаёт картинки и manifest.json из `data/grafic`.

use std::borrow::Cow;
use std::path::{Component, Path};

use percent_encoding::percent_decode_str;
use tauri::http::{Request, Response, StatusCode};

fn content_type(path: &Path) -> &'static str {
    match path.extension().and_then(|ext| ext.to_str()) {
        Some("png") => "image/png",
        Some("svg") => "image/svg+xml",
        Some("json") => "application/json",
        _ => "application/octet-stream",
    }
}

fn reply(status: StatusCode, content_type: &str, body: Vec<u8>) -> Response<Cow<'static, [u8]>> {
    Response::builder()
        .status(status)
        .header("Content-Type", content_type)
        .header("Access-Control-Allow-Origin", "*")
        .body(Cow::Owned(body))
        .expect("корректный ответ")
}

pub fn serve(root: Option<&Path>, request: &Request<Vec<u8>>) -> Response<Cow<'static, [u8]>> {
    let Some(root) = root else {
        return reply(StatusCode::NOT_FOUND, "text/plain", b"data/grafic not found".to_vec());
    };
    let decoded = percent_decode_str(request.uri().path().trim_start_matches('/')).decode_utf8_lossy().into_owned();
    let relative = Path::new(&decoded);
    // Только вложенные пути: никаких `..`, корня и дисков.
    if relative.components().any(|part| !matches!(part, Component::Normal(_))) {
        return reply(StatusCode::BAD_REQUEST, "text/plain", b"bad path".to_vec());
    }
    let path = root.join(relative);
    match std::fs::read(&path) {
        Ok(bytes) => reply(StatusCode::OK, content_type(&path), bytes),
        Err(_) => reply(StatusCode::NOT_FOUND, "text/plain", b"not found".to_vec()),
    }
}
