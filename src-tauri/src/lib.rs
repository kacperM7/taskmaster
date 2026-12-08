mod commands;
mod error;
mod state;

use tauri::Manager;

use crate::state::{AppState, resolve_database_path};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let db_path = resolve_database_path(app.handle())?;
            app.manage(AppState::open(db_path)?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::health,
            commands::list_tasks,
            commands::get_task,
            commands::view_counts,
            commands::create_task,
            commands::update_task,
            commands::set_status,
            commands::reorder_task,
            commands::archive_task,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
