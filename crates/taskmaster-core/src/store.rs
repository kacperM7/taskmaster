use std::path::Path;

use rusqlite::{Connection, OptionalExtension, Row, params, params_from_iter};
use rusqlite_migration::{M, Migrations};

use crate::error::{Error, Result};
use crate::model::{Status, Task, TaskFilter, View, ViewCounts};
use crate::time::tomorrow_start_iso;

/// Spacing between adjacent tasks when appending or renormalizing.
pub const ORDER_STEP: f64 = 1024.0;

const COLUMNS: &str = "id, title, notes, status, priority, due_at, sort_order, \
                       archived_at, completed_at, created_at, updated_at, rev, \
                       created_by, updated_by";

pub fn open(path: impl AsRef<Path>) -> Result<Connection> {
    let mut conn = Connection::open(path)?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

pub fn open_in_memory() -> Result<Connection> {
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    migrate(&mut conn)?;
    Ok(conn)
}

fn configure(conn: &Connection) -> Result<()> {
    conn.execute_batch("PRAGMA busy_timeout = 5000; PRAGMA synchronous = NORMAL;")?;
    let _mode: String = conn.query_row("PRAGMA journal_mode = WAL", [], |row| row.get(0))?;
    Ok(())
}

fn migrate(conn: &mut Connection) -> Result<()> {
    let migrations = Migrations::new(vec![M::up(include_str!("../migrations/0001_init.sql"))]);
    migrations.to_latest(conn)?;
    Ok(())
}

fn row_to_task(row: &Row<'_>) -> rusqlite::Result<Task> {
    let raw_status: String = row.get("status")?;
    let status = Status::parse(&raw_status).ok_or_else(|| {
        rusqlite::Error::InvalidColumnType(3, "status".to_owned(), rusqlite::types::Type::Text)
    })?;
    Ok(Task {
        id: row.get("id")?,
        title: row.get("title")?,
        notes: row.get("notes")?,
        status,
        priority: row.get("priority")?,
        due_at: row.get("due_at")?,
        sort_order: row.get("sort_order")?,
        archived_at: row.get("archived_at")?,
        completed_at: row.get("completed_at")?,
        created_at: row.get("created_at")?,
        updated_at: row.get("updated_at")?,
        rev: row.get("rev")?,
        created_by: row.get("created_by")?,
        updated_by: row.get("updated_by")?,
    })
}

pub fn get(conn: &Connection, id: &str) -> Result<Option<Task>> {
    let mut stmt = conn.prepare(&format!("SELECT {COLUMNS} FROM tasks WHERE id = ?1"))?;
    let task = stmt.query_row([id], row_to_task).optional()?;
    Ok(task)
}

pub fn list(conn: &Connection, filter: &TaskFilter) -> Result<Vec<Task>> {
    let mut clauses: Vec<&str> = Vec::new();
    let mut parameters: Vec<String> = Vec::new();

    match filter.view {
        View::Inbox => clauses.push("archived_at IS NULL"),
        View::Doing => clauses.push("archived_at IS NULL AND status = 'doing'"),
        View::Done => clauses.push("archived_at IS NULL AND status = 'done'"),
        View::Archived => clauses.push("archived_at IS NOT NULL"),
        View::Today => {
            clauses.push("archived_at IS NULL AND due_at IS NOT NULL AND due_at < ?");
            parameters.push(tomorrow_start_iso());
        }
    }

    if let Some(query) = filter
        .query
        .as_deref()
        .map(str::trim)
        .filter(|q| !q.is_empty())
    {
        clauses.push("(instr(lower(title), lower(?)) > 0 OR instr(lower(notes), lower(?)) > 0)");
        parameters.push(query.to_owned());
        parameters.push(query.to_owned());
    }

    let sql = format!(
        "SELECT {COLUMNS} FROM tasks WHERE {} ORDER BY sort_order ASC, id ASC",
        clauses.join(" AND ")
    );
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(params_from_iter(parameters.iter()), row_to_task)?;

    let mut tasks = Vec::new();
    for row in rows {
        tasks.push(row?);
    }
    Ok(tasks)
}

/// Counts for the sidebar, matching the definitions used by [`list`].
pub fn counts(conn: &Connection) -> Result<ViewCounts> {
    let tomorrow = tomorrow_start_iso();
    conn.query_row(
        "SELECT
            COALESCE(SUM(CASE WHEN archived_at IS NULL THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN archived_at IS NULL
                              AND due_at IS NOT NULL
                              AND due_at < ?1 THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN archived_at IS NULL AND status = 'doing' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN archived_at IS NULL AND status = 'done' THEN 1 ELSE 0 END), 0),
            COALESCE(SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END), 0)
         FROM tasks",
        [tomorrow],
        |row| {
            Ok(ViewCounts {
                inbox: row.get(0)?,
                today: row.get(1)?,
                doing: row.get(2)?,
                done: row.get(3)?,
                archived: row.get(4)?,
            })
        },
    )
    .map_err(Into::into)
}

pub fn insert(conn: &Connection, task: &Task) -> Result<()> {
    conn.execute(
        "INSERT INTO tasks (
            id, title, notes, status, priority, due_at, sort_order,
            archived_at, completed_at, created_at, updated_at, rev,
            created_by, updated_by
         ) VALUES (
            ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14
         )",
        params![
            task.id,
            task.title,
            task.notes,
            task.status.as_str(),
            task.priority,
            task.due_at,
            task.sort_order,
            task.archived_at,
            task.completed_at,
            task.created_at,
            task.updated_at,
            task.rev,
            task.created_by,
            task.updated_by,
        ],
    )?;
    Ok(())
}

pub fn update(conn: &Connection, task: &Task) -> Result<()> {
    let changed = conn.execute(
        "UPDATE tasks SET
            title = ?2,
            notes = ?3,
            status = ?4,
            priority = ?5,
            due_at = ?6,
            sort_order = ?7,
            archived_at = ?8,
            completed_at = ?9,
            updated_at = ?10,
            rev = ?11,
            updated_by = ?12
         WHERE id = ?1",
        params![
            task.id,
            task.title,
            task.notes,
            task.status.as_str(),
            task.priority,
            task.due_at,
            task.sort_order,
            task.archived_at,
            task.completed_at,
            task.updated_at,
            task.rev,
            task.updated_by,
        ],
    )?;
    if changed == 0 {
        return Err(Error::NotFound(task.id.clone()));
    }
    Ok(())
}

/// Highest active rank, or 0 when there are no active tasks.
pub fn max_sort_order(conn: &Connection) -> Result<f64> {
    let max: Option<f64> = conn.query_row(
        "SELECT MAX(sort_order) FROM tasks WHERE archived_at IS NULL",
        [],
        |row| row.get(0),
    )?;
    Ok(max.unwrap_or(0.0))
}

/// Active tasks as `(id, sort_order)` in manual order.
pub fn active_ordered(conn: &Connection) -> Result<Vec<(String, f64)>> {
    let mut stmt = conn.prepare(
        "SELECT id, sort_order FROM tasks
         WHERE archived_at IS NULL
         ORDER BY sort_order ASC, id ASC",
    )?;
    let rows = stmt.query_map([], |row| Ok((row.get(0)?, row.get(1)?)))?;
    let mut tasks = Vec::new();
    for row in rows {
        tasks.push(row?);
    }
    Ok(tasks)
}

pub fn set_sort_order(conn: &Connection, id: &str, sort_order: f64) -> Result<()> {
    conn.execute(
        "UPDATE tasks SET sort_order = ?2 WHERE id = ?1",
        params![id, sort_order],
    )?;
    Ok(())
}

/// Rewrites active ranks to 1024, 2048, ... preserving visual order.
pub fn renormalize_active(conn: &Connection) -> Result<()> {
    let order = active_ordered(conn)?;
    for (index, (id, _)) in order.iter().enumerate() {
        let rank = (index as f64 + 1.0) * ORDER_STEP;
        set_sort_order(conn, id, rank)?;
    }
    Ok(())
}
