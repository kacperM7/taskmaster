use serde::{Deserialize, Serialize};

/// Status of a task. Deliberately fixed: no custom statuses in v1.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    #[default]
    Todo,
    Doing,
    Done,
}

impl Status {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Todo => "todo",
            Self::Doing => "doing",
            Self::Done => "done",
        }
    }

    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "todo" => Some(Self::Todo),
            "doing" => Some(Self::Doing),
            "done" => Some(Self::Done),
            _ => None,
        }
    }
}

impl std::fmt::Display for Status {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// A saved view over the task list.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum View {
    #[default]
    Inbox,
    Today,
    Doing,
    Done,
    Archived,
}

/// Number of tasks in each view (search is not applied).
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize)]
pub struct ViewCounts {
    pub inbox: i64,
    pub today: i64,
    pub doing: i64,
    pub done: i64,
    pub archived: i64,
}

/// A task as stored and returned to clients.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Task {
    pub id: String,
    pub title: String,
    pub notes: String,
    pub status: Status,
    /// 0 = none, 1 = low, 2 = medium, 3 = high.
    pub priority: i64,
    /// RFC 3339 UTC timestamp, normalized to millisecond precision.
    pub due_at: Option<String>,
    /// Fractional manual-ordering rank (see [`crate::store::ORDER_STEP`]).
    pub sort_order: f64,
    pub archived_at: Option<String>,
    pub completed_at: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    /// Optimistic concurrency token; bumped on every user-visible mutation.
    pub rev: i64,
    pub created_by: String,
    pub updated_by: String,
}

/// Input for creating a task.
#[derive(Debug, Clone, Deserialize)]
pub struct NewTask {
    pub title: String,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub priority: Option<i64>,
    #[serde(default)]
    pub due_at: Option<String>,
}

/// Partial update. `rev` is the expected current revision.
///
/// Clear a due date with `clear_due_at: true` (explicit, so JSON `null`
/// cannot be silently confused with "field omitted").
#[derive(Debug, Clone, Default, Deserialize)]
pub struct TaskPatch {
    pub rev: i64,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
    #[serde(default)]
    pub status: Option<Status>,
    #[serde(default)]
    pub priority: Option<i64>,
    #[serde(default)]
    pub due_at: Option<String>,
    #[serde(default)]
    pub clear_due_at: bool,
}

/// Filter for listing tasks.
#[derive(Debug, Clone, Default, Deserialize)]
pub struct TaskFilter {
    #[serde(default)]
    pub view: View,
    #[serde(default)]
    pub query: Option<String>,
}

/// Actor recorded for mutations performed by the human user.
pub const DEFAULT_ACTOR: &str = "user";
