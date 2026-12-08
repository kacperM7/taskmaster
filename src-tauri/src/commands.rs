use serde::Serialize;
use taskmaster_core::{DEFAULT_ACTOR, NewTask, Status, Task, TaskFilter, TaskPatch, ViewCounts};
use tauri::State;

use crate::{error::CommandError, state::AppState};

// Commands are thin: deserialize input, call the core service, map errors.
// All business rules live in `taskmaster-core`.

#[derive(Debug, Serialize)]
pub struct Health {
    pub ok: bool,
    pub version: String,
    pub db_path: String,
}

#[tauri::command]
pub fn health(state: State<'_, AppState>) -> Health {
    Health {
        ok: true,
        version: env!("CARGO_PKG_VERSION").to_owned(),
        db_path: state.db_path().display().to_string(),
    }
}

#[tauri::command]
pub fn list_tasks(
    state: State<'_, AppState>,
    filter: TaskFilter,
) -> Result<Vec<Task>, CommandError> {
    list(&state, &filter)
}

#[tauri::command]
pub fn get_task(state: State<'_, AppState>, id: String) -> Result<Option<Task>, CommandError> {
    get(&state, &id)
}

#[tauri::command]
pub fn view_counts(state: State<'_, AppState>) -> Result<ViewCounts, CommandError> {
    let service = state.lock()?;
    Ok(service.counts()?)
}

#[tauri::command]
pub fn create_task(state: State<'_, AppState>, input: NewTask) -> Result<Task, CommandError> {
    create(&state, input)
}

#[tauri::command]
pub fn update_task(
    state: State<'_, AppState>,
    id: String,
    patch: TaskPatch,
) -> Result<Task, CommandError> {
    update(&state, &id, patch)
}

#[tauri::command]
pub fn set_status(
    state: State<'_, AppState>,
    id: String,
    status: Status,
    expected_rev: i64,
) -> Result<Task, CommandError> {
    set_status_inner(&state, &id, status, expected_rev)
}

#[tauri::command]
pub fn reorder_task(
    state: State<'_, AppState>,
    id: String,
    before_id: Option<String>,
    after_id: Option<String>,
) -> Result<Task, CommandError> {
    reorder(&state, &id, before_id.as_deref(), after_id.as_deref())
}

#[tauri::command]
pub fn archive_task(
    state: State<'_, AppState>,
    id: String,
    expected_rev: i64,
) -> Result<Task, CommandError> {
    archive(&state, &id, expected_rev)
}

fn list(state: &AppState, filter: &TaskFilter) -> Result<Vec<Task>, CommandError> {
    let service = state.lock()?;
    Ok(service.list(filter)?)
}

fn get(state: &AppState, id: &str) -> Result<Option<Task>, CommandError> {
    let service = state.lock()?;
    Ok(service.get(id)?)
}

fn create(state: &AppState, input: NewTask) -> Result<Task, CommandError> {
    let mut service = state.lock()?;
    Ok(service.create(input, DEFAULT_ACTOR)?)
}

fn update(state: &AppState, id: &str, patch: TaskPatch) -> Result<Task, CommandError> {
    let mut service = state.lock()?;
    Ok(service.update(id, patch, DEFAULT_ACTOR)?)
}

fn set_status_inner(
    state: &AppState,
    id: &str,
    status: Status,
    expected_rev: i64,
) -> Result<Task, CommandError> {
    let mut service = state.lock()?;
    Ok(service.set_status(id, status, expected_rev, DEFAULT_ACTOR)?)
}

fn reorder(
    state: &AppState,
    id: &str,
    before_id: Option<&str>,
    after_id: Option<&str>,
) -> Result<Task, CommandError> {
    let mut service = state.lock()?;
    Ok(service.reorder(id, before_id, after_id, DEFAULT_ACTOR)?)
}

fn archive(state: &AppState, id: &str, expected_rev: i64) -> Result<Task, CommandError> {
    let mut service = state.lock()?;
    Ok(service.archive(id, expected_rev, DEFAULT_ACTOR)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn state() -> AppState {
        AppState::in_memory()
    }

    fn input(title: &str) -> NewTask {
        NewTask {
            title: title.to_owned(),
            notes: None,
            priority: None,
            due_at: None,
        }
    }

    #[test]
    fn create_then_list_round_trips_through_the_command_layer() {
        let state = state();
        let created = create(&state, input("first task")).expect("create");
        create(&state, input("second task")).expect("create");

        let tasks = list(&state, &TaskFilter::default()).expect("list");

        assert_eq!(tasks.len(), 2);
        assert_eq!(tasks[0].id, created.id);
        assert_eq!(tasks[0].title, "first task");
        assert_eq!(tasks[1].title, "second task");
    }

    #[test]
    fn stale_revision_maps_to_conflict_with_current_task() {
        let state = state();
        let task = create(&state, input("draft")).expect("create");

        let updated = update(
            &state,
            &task.id,
            TaskPatch {
                rev: task.rev,
                title: Some("renamed".to_owned()),
                ..Default::default()
            },
        )
        .expect("update");

        let error = update(
            &state,
            &task.id,
            TaskPatch {
                rev: task.rev,
                notes: Some("stale".to_owned()),
                ..Default::default()
            },
        )
        .expect_err("stale update must conflict");

        match error {
            CommandError::Conflict { task, .. } => {
                assert_eq!(task.rev, updated.rev);
                assert_eq!(task.title, "renamed");
            }
            other => panic!("expected conflict, got {other:?}"),
        }
    }

    #[test]
    fn validation_errors_map_to_invalid() {
        let state = state();
        let error = create(&state, input("   ")).expect_err("blank title must fail");

        assert!(matches!(error, CommandError::Invalid { .. }));
    }

    #[test]
    fn missing_task_maps_to_not_found() {
        let state = state();
        let error = archive(&state, "does-not-exist", 0).expect_err("missing task");

        assert!(matches!(error, CommandError::NotFound { .. }));
    }
}
