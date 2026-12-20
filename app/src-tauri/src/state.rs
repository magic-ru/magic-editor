//! Состояние приложения: каталог данных и открытая база.

use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use magic_core::Store;
use rusqlite::Connection;

pub struct AppState {
    pub data_dir: Option<PathBuf>,
    store: Mutex<Option<Store>>,
    backed_up: AtomicBool,
    entity_db: Mutex<Option<Connection>>,
    entity_error: Option<String>,
    _entity_lock: Option<File>,
}

/// Каталог `data/` с `world.db`: из MAGIC_EDITOR_DATA или поиском вверх от exe и от текущей папки.
fn find_data_dir() -> Option<PathBuf> {
    if let Some(dir) = std::env::var_os("MAGIC_EDITOR_DATA").map(PathBuf::from) {
        return dir.join("world.db").is_file().then_some(dir);
    }
    let starts = [std::env::current_exe().ok(), std::env::current_dir().ok()];
    starts
        .into_iter()
        .flatten()
        .flat_map(|start| start.ancestors().map(Path::to_path_buf).collect::<Vec<_>>())
        .map(|dir| dir.join("data"))
        .find(|dir| dir.join("world.db").is_file())
}

impl AppState {
    pub fn open() -> Self {
        let data_dir = find_data_dir();
        let store = data_dir
            .as_ref()
            .and_then(|dir| Store::open(&dir.join("world.db")).ok());
        let drafts = data_dir
            .as_ref()
            .map(|dir| Self::open_entity_workspace(dir));
        let (entity_db, entity_error, entity_lock) = match drafts {
            Some(Ok((db, lock))) => (Some(db), None, Some(lock)),
            Some(Err(error)) => (None, Some(error), None),
            None => (None, Some("нет каталога данных".into()), None),
        };
        AppState {
            data_dir,
            store: Mutex::new(store),
            backed_up: AtomicBool::new(false),
            entity_db: Mutex::new(entity_db),
            entity_error,
            _entity_lock: entity_lock,
        }
    }

    fn open_entity_workspace(data_dir: &Path) -> Result<(Connection, File), String> {
        use fs2::FileExt;
        let workspace = std::env::var_os("MAGIC_EDITOR_WORKSPACE")
            .map(PathBuf::from)
            .unwrap_or_else(|| data_dir.join("editor-workspace"));
        std::fs::create_dir_all(&workspace).map_err(|error| error.to_string())?;
        let lock = std::fs::OpenOptions::new()
            .create(true)
            .truncate(false)
            .read(true)
            .write(true)
            .open(workspace.join(".magic-editor.lock"))
            .map_err(|error| error.to_string())?;
        lock.try_lock_exclusive()
            .map_err(|_| "Рабочая папка черновиков уже открыта другим процессом".to_owned())?;
        let sidecar = workspace.join("editor.db");
        magic_core::workspace::check_sidecar(&data_dir.join("world.db"), &sidecar)
            .map_err(|error| error.to_string())?;
        let db = Connection::open(sidecar).map_err(|error| error.to_string())?;
        magic_core::entity_drafts::initialize(&db).map_err(|error| error.to_string())?;
        Ok((db, lock))
    }

    pub fn with_entity_db<T>(
        &self,
        action: impl FnOnce(&mut Connection) -> Result<T, magic_core::entity_drafts::DraftError>,
    ) -> Result<T, String> {
        let mut guard = self
            .entity_db
            .lock()
            .map_err(|_| "Хранилище черновиков недоступно".to_owned())?;
        let db = guard.as_mut().ok_or_else(|| {
            self.entity_error
                .clone()
                .unwrap_or_else(|| "Хранилище черновиков недоступно".into())
        })?;
        action(db).map_err(|error| error.to_string())
    }

    /// Выполняет действие над открытой базой.
    pub fn with_store<T>(
        &self,
        action: impl FnOnce(&mut Store) -> magic_core::Result<T>,
    ) -> Result<T, String> {
        let mut guard = self
            .store
            .lock()
            .map_err(|_| "хранилище недоступно".to_owned())?;
        let store = guard
            .as_mut()
            .ok_or("не найден data/world.db: положите базу в папку data рядом с проектом")?;
        action(store).map_err(|e| e.to_string())
    }

    /// Один раз за сеанс копирует базу в `data/backups/` перед первой записью.
    pub fn backup_once(&self) -> Result<Option<PathBuf>, String> {
        if self.backed_up.swap(true, Ordering::SeqCst) {
            return Ok(None);
        }
        let result = (|| {
            let dir = self
                .data_dir
                .as_ref()
                .ok_or("нет каталога данных")?
                .join("backups");
            std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
            let stamp = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0, |d| d.as_secs());
            let path = dir.join(format!("world-{stamp}.db"));
            self.with_store(|store| store.backup_to(&path))?;
            Ok(path)
        })();
        if result.is_err() {
            self.backed_up.store(false, Ordering::SeqCst);
        }
        result.map(Some)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failed_backup_does_not_skip_next_attempt() {
        let state = AppState {
            data_dir: None,
            store: Mutex::new(None),
            backed_up: AtomicBool::new(false),
            entity_db: Mutex::new(None),
            entity_error: None,
            _entity_lock: None,
        };
        assert!(state.backup_once().is_err());
        assert!(!state.backed_up.load(Ordering::SeqCst));
        assert!(state.backup_once().is_err());
    }
}
