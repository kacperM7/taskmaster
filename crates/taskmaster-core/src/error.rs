use crate::model::Task;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("task not found: {0}")]
    NotFound(String),

    /// The task changed since the caller read it. Carries the current state.
    #[error("task was modified by someone else")]
    Conflict(Box<Task>),

    #[error("invalid input: {0}")]
    Invalid(String),

    #[error(transparent)]
    Sql(#[from] rusqlite::Error),

    #[error(transparent)]
    Migrations(#[from] rusqlite_migration::Error),
}

pub type Result<T> = std::result::Result<T, Error>;
