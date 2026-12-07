use serde::Serialize;
use taskmaster_core::{Error as CoreError, Task};

/// Errors returned to the frontend. Serialized as a tagged object so callers
/// can branch on `code` without parsing messages:
///
/// ```json
/// { "code": "conflict", "message": "...", "task": { ... } }
/// ```
#[derive(Debug, Serialize)]
#[serde(tag = "code", rename_all = "snake_case")]
pub enum CommandError {
    NotFound {
        message: String,
    },
    /// The task changed since the caller read it; carries the current state.
    /// Boxed to keep the error type small (clippy `result_large_err`).
    Conflict {
        message: String,
        task: Box<Task>,
    },
    Invalid {
        message: String,
    },
    Internal {
        message: String,
    },
}

impl CommandError {
    pub fn internal(message: impl Into<String>) -> Self {
        Self::Internal {
            message: message.into(),
        }
    }
}

impl From<CoreError> for CommandError {
    fn from(error: CoreError) -> Self {
        match error {
            CoreError::NotFound(id) => Self::NotFound {
                message: format!("task not found: {id}"),
            },
            CoreError::Conflict(task) => Self::Conflict {
                message: "task was modified by someone else".to_owned(),
                task,
            },
            CoreError::Invalid(message) => Self::Invalid { message },
            CoreError::Sql(error) => Self::internal(format!("database error: {error}")),
            CoreError::Migrations(error) => Self::internal(format!("migration error: {error}")),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_serialize_with_a_code_tag() {
        let value = serde_json::to_value(CommandError::NotFound {
            message: "missing".to_owned(),
        })
        .expect("serialize error");

        assert_eq!(value["code"], "not_found");
        assert_eq!(value["message"], "missing");
    }
}
