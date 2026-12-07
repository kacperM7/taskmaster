CREATE TABLE tasks (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  notes        TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'todo'
                 CHECK (status IN ('todo', 'doing', 'done')),
  priority     INTEGER NOT NULL DEFAULT 0
                 CHECK (priority BETWEEN 0 AND 3),
  due_at       TEXT,
  sort_order   REAL NOT NULL,
  archived_at  TEXT,
  completed_at TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL,
  rev          INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT NOT NULL DEFAULT 'user',
  updated_by   TEXT NOT NULL DEFAULT 'user'
);

CREATE INDEX tasks_active_idx ON tasks (sort_order) WHERE archived_at IS NULL;
CREATE INDEX tasks_due_idx ON tasks (due_at) WHERE archived_at IS NULL;
