import { invoke } from "@tauri-apps/api/core";

export type Status = "todo" | "doing" | "done";

export type View = "inbox" | "today" | "doing" | "done" | "archived";

/** Mirrors `taskmaster_core::Task` (snake_case on the wire). */
export interface Task {
  id: string;
  title: string;
  notes: string;
  status: Status;
  /** 0 = none, 1 = low, 2 = medium, 3 = high. */
  priority: number;
  due_at: string | null;
  sort_order: number;
  archived_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  rev: number;
  created_by: string;
  updated_by: string;
}

/** Mirrors `taskmaster_core::NewTask`. */
export interface NewTask {
  title: string;
  notes?: string;
  priority?: number;
  due_at?: string | null;
}

/** Mirrors `taskmaster_core::TaskPatch`. */
export interface TaskPatch {
  rev: number;
  title?: string;
  notes?: string;
  status?: Status;
  priority?: number;
  due_at?: string | null;
  clear_due_at?: boolean;
}

/** Mirrors `taskmaster_core::TaskFilter`. */
export interface TaskFilter {
  view?: View;
  query?: string | null;
}

export interface Health {
  ok: boolean;
  version: string;
  db_path: string;
}

/** Mirrors `taskmaster_core::ViewCounts`; search is not applied. */
export interface ViewCounts {
  inbox: number;
  today: number;
  doing: number;
  done: number;
  archived: number;
}

export type ApiErrorCode = "not_found" | "conflict" | "invalid" | "internal";

/** An error returned by a Tauri command (see `src-tauri/src/error.rs`). */
export class ApiError extends Error {
  readonly code: ApiErrorCode;
  /** Present on conflicts: the task as it currently exists in the database. */
  readonly task?: Task;

  constructor(code: ApiErrorCode, message: string, task?: Task) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.task = task;
  }

  static from(raw: unknown): ApiError {
    if (
      typeof raw === "object" &&
      raw !== null &&
      "code" in raw &&
      "message" in raw &&
      typeof raw.code === "string" &&
      typeof raw.message === "string"
    ) {
      const task = "task" in raw ? (raw.task as Task | undefined) : undefined;
      return new ApiError(raw.code as ApiErrorCode, raw.message, task);
    }

    const message = typeof raw === "string" ? raw : "unexpected error from the backend";
    return new ApiError("internal", message);
  }
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(command, args);
  } catch (raw) {
    throw ApiError.from(raw);
  }
}

export function health(): Promise<Health> {
  return call("health");
}

export function listTasks(filter: TaskFilter = {}): Promise<Task[]> {
  return call("list_tasks", { filter });
}

export function viewCounts(): Promise<ViewCounts> {
  return call("view_counts");
}

export function getTask(id: string): Promise<Task | null> {
  return call("get_task", { id });
}

export function createTask(input: NewTask): Promise<Task> {
  return call("create_task", { input });
}

export function updateTask(id: string, patch: TaskPatch): Promise<Task> {
  return call("update_task", { id, patch });
}

export function setStatus(id: string, status: Status, expectedRev: number): Promise<Task> {
  return call("set_status", { id, status, expectedRev });
}

export function reorderTask(
  id: string,
  position: { beforeId?: string; afterId?: string },
): Promise<Task> {
  return call("reorder_task", {
    id,
    beforeId: position.beforeId ?? null,
    afterId: position.afterId ?? null,
  });
}

export function archiveTask(id: string, expectedRev: number): Promise<Task> {
  return call("archive_task", { id, expectedRev });
}
