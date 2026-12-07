use std::{
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
};

use taskmaster_core::TaskService;
use tauri::{AppHandle, Manager, Runtime};

use crate::error::CommandError;

/// Shared application state: one SQLite connection behind a mutex.
pub struct AppState {
    service: Mutex<TaskService>,
    db_path: PathBuf,
}

impl AppState {
    pub fn open(db_path: PathBuf) -> Result<Self, taskmaster_core::Error> {
        Ok(Self {
            service: Mutex::new(TaskService::open(&db_path)?),
            db_path,
        })
    }

    pub fn lock(&self) -> Result<MutexGuard<'_, TaskService>, CommandError> {
        self.service
            .lock()
            .map_err(|_| CommandError::internal("task database lock was poisoned"))
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    #[cfg(test)]
    pub fn in_memory() -> Self {
        Self {
            service: Mutex::new(TaskService::in_memory().expect("in-memory task service")),
            db_path: PathBuf::from(":memory:"),
        }
    }
}

/// Uses `TASKMASTER_DB` when set (useful for a scratch database during
/// development); otherwise stores the database in the platform app-data dir.
pub fn resolve_database_path<R: Runtime>(
    app: &AppHandle<R>,
) -> Result<PathBuf, Box<dyn std::error::Error>> {
    if let Some(override_path) = std::env::var_os("TASKMASTER_DB") {
        let path = PathBuf::from(override_path);
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        return Ok(path);
    }

    let dir = app.path().app_data_dir()?;
    std::fs::create_dir_all(&dir)?;
    Ok(dir.join("taskmaster.db"))
}
