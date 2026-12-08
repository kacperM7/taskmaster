import { create } from "zustand";
import {
  ApiError,
  archiveTask as archiveTaskRequest,
  createTask,
  listTasks,
  type Status,
  setStatus,
  type Task,
  type TaskPatch,
  updateTask as updateTaskRequest,
} from "@/lib/api";

/** Ordering step must match `taskmaster_core::store::ORDER_STEP`. */
const ORDER_STEP = 1024;

const CONFLICT_MESSAGE = "This task changed elsewhere. Reloaded the latest version.";

export type TaskPatchInput = Omit<TaskPatch, "rev">;

export function nextStatus(status: Status): Status {
  switch (status) {
    case "todo":
      return "doing";
    case "doing":
      return "done";
    case "done":
      return "todo";
  }
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

interface TaskState {
  tasks: Task[];
  /** Task shown in the detail panel, or null when it is closed. */
  selectedId: string | null;
  /** True while a load is in flight (used for the initial loading state). */
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** Returns false when creation failed, so the input can restore the title. */
  create: (title: string) => Promise<boolean>;
  toggleStatus: (task: Task) => Promise<void>;
  select: (id: string | null) => void;
  updateTask: (id: string, patch: TaskPatchInput) => Promise<boolean>;
  archiveTask: (id: string) => Promise<boolean>;
  clearError: () => void;
}

export const useTaskStore = create<TaskState>()((set, get) => ({
  tasks: [],
  selectedId: null,
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true });
    try {
      const tasks = await listTasks();
      set((state) => ({
        tasks,
        loading: false,
        error: null,
        selectedId: tasks.some((task) => task.id === state.selectedId) ? state.selectedId : null,
      }));
    } catch (cause) {
      set({ loading: false, error: messageOf(cause) });
    }
  },

  create: async (title) => {
    const trimmed = title.trim();
    if (!trimmed) {
      return false;
    }

    const optimistic = optimisticTask(trimmed, get().tasks);
    set((state) => ({ tasks: [...state.tasks, optimistic], error: null }));

    try {
      const created = await createTask({ title: trimmed });
      set((state) => ({
        tasks: state.tasks.map((task) => (task.id === optimistic.id ? created : task)),
      }));
      return true;
    } catch (cause) {
      set((state) => ({
        tasks: state.tasks.filter((task) => task.id !== optimistic.id),
        error: messageOf(cause),
      }));
      return false;
    }
  },

  toggleStatus: async (task) => {
    try {
      const updated = await setStatus(task.id, nextStatus(task.status), task.rev);
      set((state) => ({
        tasks: state.tasks.map((current) => (current.id === task.id ? updated : current)),
        error: null,
      }));
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, cause);
        return;
      }
      set({ error: messageOf(cause) });
    }
  },

  select: (id) => set({ selectedId: id }),

  updateTask: async (id, patch) => {
    const current = get().tasks.find((task) => task.id === id);
    if (!current) {
      set({ error: "That task no longer exists." });
      return false;
    }

    try {
      const updated = await updateTaskRequest(id, { ...patch, rev: current.rev });
      set((state) => ({
        tasks: state.tasks.map((task) => (task.id === id ? updated : task)),
        error: null,
      }));
      return true;
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, cause);
        return false;
      }
      set({ error: messageOf(cause) });
      return false;
    }
  },

  archiveTask: async (id) => {
    const current = get().tasks.find((task) => task.id === id);
    if (!current) {
      set({ error: "That task no longer exists." });
      return false;
    }

    try {
      await archiveTaskRequest(id, current.rev);
      set((state) => ({
        tasks: state.tasks.filter((task) => task.id !== id),
        selectedId: state.selectedId === id ? null : state.selectedId,
        error: null,
      }));
      return true;
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, cause);
        return false;
      }
      set({ error: messageOf(cause) });
      return false;
    }
  },

  clearError: () => set({ error: null }),
}));

type SetState = (partial: Partial<TaskState> | ((state: TaskState) => Partial<TaskState>)) => void;

function isConflict(cause: unknown): cause is ApiError {
  return cause instanceof ApiError && cause.code === "conflict";
}

/** Conflict: pull the latest rows so the UI matches the database. */
async function resyncAfterConflict(set: SetState, cause: ApiError) {
  set({
    error:
      cause.message === "task was modified by someone else"
        ? CONFLICT_MESSAGE
        : `${CONFLICT_MESSAGE} (${cause.message})`,
  });
  try {
    set({ tasks: await listTasks() });
  } catch {
    // Keep the conflict message; the next manual refresh will retry.
  }
}

function optimisticTask(title: string, tasks: Task[]): Task {
  const now = new Date().toISOString();
  const lastOrder = tasks[tasks.length - 1]?.sort_order ?? 0;
  return {
    id: `pending-${crypto.randomUUID()}`,
    title,
    notes: "",
    status: "todo",
    priority: 0,
    due_at: null,
    sort_order: lastOrder + ORDER_STEP,
    archived_at: null,
    completed_at: null,
    created_at: now,
    updated_at: now,
    rev: 0,
    created_by: "user",
    updated_by: "user",
  };
}
