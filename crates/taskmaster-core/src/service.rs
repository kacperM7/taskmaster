use std::path::Path;

use rusqlite::Connection;
use ulid::Ulid;

use crate::error::{Error, Result};
use crate::model::{NewTask, Status, Task, TaskFilter, TaskPatch, ViewCounts};
use crate::store::{self, ORDER_STEP};
use crate::time::{normalize_utc, now_iso};

/// Refuse to place tasks closer than this; renormalize instead.
const MIN_GAP: f64 = 1e-6;

pub struct TaskService {
    conn: Connection,
}

impl TaskService {
    pub fn open(path: impl AsRef<Path>) -> Result<Self> {
        Ok(Self {
            conn: store::open(path)?,
        })
    }

    pub fn in_memory() -> Result<Self> {
        Ok(Self {
            conn: store::open_in_memory()?,
        })
    }

    pub fn list(&self, filter: &TaskFilter) -> Result<Vec<Task>> {
        store::list(&self.conn, filter)
    }

    pub fn counts(&self) -> Result<ViewCounts> {
        store::counts(&self.conn)
    }

    pub fn get(&self, id: &str) -> Result<Option<Task>> {
        store::get(&self.conn, id)
    }

    pub fn create(&mut self, input: NewTask, actor: &str) -> Result<Task> {
        let title = input.title.trim();
        if title.is_empty() {
            return Err(Error::Invalid("title must not be empty".into()));
        }
        let priority = input.priority.unwrap_or(0);
        validate_priority(priority)?;
        let due_at = match input.due_at {
            Some(raw) => Some(normalize_utc(&raw)?),
            None => None,
        };

        let now = now_iso();
        let task = Task {
            id: Ulid::generate().to_string(),
            title: title.to_owned(),
            notes: input.notes.unwrap_or_default(),
            status: Status::Todo,
            priority,
            due_at,
            sort_order: store::max_sort_order(&self.conn)? + ORDER_STEP,
            archived_at: None,
            completed_at: None,
            created_at: now.clone(),
            updated_at: now,
            rev: 0,
            created_by: actor.to_owned(),
            updated_by: actor.to_owned(),
        };
        store::insert(&self.conn, &task)?;
        Ok(task)
    }

    pub fn update(&mut self, id: &str, patch: TaskPatch, actor: &str) -> Result<Task> {
        let mut task = self
            .get(id)?
            .ok_or_else(|| Error::NotFound(id.to_owned()))?;
        ensure_rev(&task, patch.rev)?;

        if let Some(raw_title) = patch.title {
            let title = raw_title.trim();
            if title.is_empty() {
                return Err(Error::Invalid("title must not be empty".into()));
            }
            task.title = title.to_owned();
        }
        if let Some(notes) = patch.notes {
            task.notes = notes;
        }
        if let Some(priority) = patch.priority {
            validate_priority(priority)?;
            task.priority = priority;
        }
        if patch.clear_due_at {
            task.due_at = None;
        } else if let Some(raw_due) = patch.due_at {
            task.due_at = Some(normalize_utc(&raw_due)?);
        }
        if let Some(status) = patch.status {
            apply_status(&mut task, status);
        }

        touch(&mut task, actor);
        store::update(&self.conn, &task)?;
        Ok(task)
    }

    pub fn set_status(
        &mut self,
        id: &str,
        status: Status,
        expected_rev: i64,
        actor: &str,
    ) -> Result<Task> {
        let mut task = self
            .get(id)?
            .ok_or_else(|| Error::NotFound(id.to_owned()))?;
        ensure_rev(&task, expected_rev)?;
        apply_status(&mut task, status);
        touch(&mut task, actor);
        store::update(&self.conn, &task)?;
        Ok(task)
    }

    /// Archives a task. Idempotent: archiving twice returns the current state
    /// without bumping the revision.
    pub fn archive(&mut self, id: &str, expected_rev: i64, actor: &str) -> Result<Task> {
        let mut task = self
            .get(id)?
            .ok_or_else(|| Error::NotFound(id.to_owned()))?;
        ensure_rev(&task, expected_rev)?;
        if task.archived_at.is_none() {
            task.archived_at = Some(now_iso());
            touch(&mut task, actor);
            store::update(&self.conn, &task)?;
        }
        Ok(task)
    }

    /// Moves a task next to a neighbor. Exactly one of `before_id` / `after_id`
    /// must be provided.
    pub fn reorder(
        &mut self,
        id: &str,
        before_id: Option<&str>,
        after_id: Option<&str>,
        actor: &str,
    ) -> Result<Task> {
        let (neighbor_id, insert_before) = match (before_id, after_id) {
            (Some(before), None) => (before, true),
            (None, Some(after)) => (after, false),
            _ => {
                return Err(Error::Invalid(
                    "provide exactly one of before_id or after_id".into(),
                ));
            }
        };
        if neighbor_id == id {
            return Err(Error::Invalid(
                "cannot position a task relative to itself".into(),
            ));
        }

        let tx = self.conn.transaction()?;
        let mut task = store::get(&tx, id)?.ok_or_else(|| Error::NotFound(id.to_owned()))?;
        if task.archived_at.is_some() {
            return Err(Error::Invalid("cannot reorder an archived task".into()));
        }

        let neighbor =
            store::get(&tx, neighbor_id)?.ok_or_else(|| Error::NotFound(neighbor_id.to_owned()))?;
        if neighbor.archived_at.is_some() {
            return Err(Error::Invalid(
                "cannot position a task next to an archived task".into(),
            ));
        }

        let mut order = store::active_ordered(&tx)?;
        if is_already_adjacent(&order, id, neighbor_id, insert_before) {
            return Ok(task);
        }

        let mut attempts = 0;
        let new_rank = loop {
            if let Some(rank) = placement_rank(&order, id, neighbor_id, insert_before) {
                break rank;
            }
            attempts += 1;
            if attempts > 2 {
                return Err(Error::Invalid(
                    "could not compute an ordering position".into(),
                ));
            }
            store::renormalize_active(&tx)?;
            order = store::active_ordered(&tx)?;
        };

        task.sort_order = new_rank;
        touch(&mut task, actor);
        store::update(&tx, &task)?;
        tx.commit()?;
        Ok(task)
    }
}

fn validate_priority(priority: i64) -> Result<()> {
    if (0..=3).contains(&priority) {
        Ok(())
    } else {
        Err(Error::Invalid(format!(
            "priority must be between 0 and 3, got {priority}"
        )))
    }
}

fn apply_status(task: &mut Task, status: Status) {
    if status == Status::Done && task.completed_at.is_none() {
        task.completed_at = Some(now_iso());
    }
    if status != Status::Done {
        task.completed_at = None;
    }
    task.status = status;
}

fn touch(task: &mut Task, actor: &str) {
    task.rev += 1;
    task.updated_at = now_iso();
    task.updated_by = actor.to_owned();
}

fn ensure_rev(task: &Task, expected: i64) -> Result<()> {
    if task.rev == expected {
        Ok(())
    } else {
        Err(Error::Conflict(Box::new(task.clone())))
    }
}

fn is_already_adjacent(
    order: &[(String, f64)],
    id: &str,
    neighbor_id: &str,
    insert_before: bool,
) -> bool {
    let Some(index) = order.iter().position(|(task_id, _)| task_id == id) else {
        return false;
    };
    let Some(neighbor_index) = order.iter().position(|(task_id, _)| task_id == neighbor_id) else {
        return false;
    };
    if insert_before {
        neighbor_index == index + 1
    } else {
        index == neighbor_index + 1
    }
}

/// Computes a fractional rank for `id` placed next to `neighbor_id`, ignoring
/// the task's current position. Returns `None` when the gap is too small and a
/// renormalization is required.
fn placement_rank(
    order: &[(String, f64)],
    id: &str,
    neighbor_id: &str,
    insert_before: bool,
) -> Option<f64> {
    let remaining: Vec<&(String, f64)> =
        order.iter().filter(|(task_id, _)| task_id != id).collect();
    let index = remaining
        .iter()
        .position(|(task_id, _)| task_id == neighbor_id)?;

    let (lower, upper) = if insert_before {
        (
            index.checked_sub(1).map(|i| remaining[i].1),
            Some(remaining[index].1),
        )
    } else {
        (
            Some(remaining[index].1),
            remaining.get(index + 1).map(|(_, rank)| *rank),
        )
    };

    match (lower, upper) {
        (Some(low), Some(high)) => {
            if high - low < MIN_GAP {
                return None;
            }
            let mid = low + (high - low) / 2.0;
            (mid > low && mid < high).then_some(mid)
        }
        (None, Some(high)) => Some(high - ORDER_STEP),
        (Some(low), None) => Some(low + ORDER_STEP),
        (None, None) => None,
    }
}
