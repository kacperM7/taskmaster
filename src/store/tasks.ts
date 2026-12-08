import { create } from "zustand";
import {
  ApiError,
  archiveTask as archiveTaskRequest,
  createTask,
  listTasks,
  type Status,
  setStatus,
  type Task,
  type TaskFilter,
  type TaskPatch,
  updateTask as updateTaskRequest,
  type View,
  type ViewCounts,
  viewCounts,
} from "@/lib/api";

/** Ordering step must match `taskmaster_core::store::ORDER_STEP`. */
const ORDER_STEP = 1024;

const CONFLICT_MESSAGE = "This task changed elsewhere. Reloaded the latest version.";

const EMPTY_COUNTS: ViewCounts = { inbox: 0, today: 0, doing: 0, done: 0, archived: 0 };

const VIEW_KEY = "taskmaster.view";

export const TASK_VIEWS: { value: View; label: string; hint: string }[] = [
  { value: "inbox", label: "Inbox", hint: "All active tasks" },
  { value: "today", label: "Today", hint: "Due today or overdue" },
  { value: "doing", label: "Doing", hint: "In progress" },
  { value: "done", label: "Done", hint: "Completed tasks" },
  { value: "archived", label: "Archived", hint: "Archived tasks" },
];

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

function filterFor(state: Pick<TaskState, "view" | "query">): TaskFilter {
  const query = state.query.trim();
  return { view: state.view, query: query ? query : null };
}

function isView(value: string | null): value is View {
  return value !== null && TASK_VIEWS.some((view) => view.value === value);
}

function readStoredView(): View {
  if (typeof localStorage === "undefined") {
    return "inbox";
  }
  try {
    const stored = localStorage.getItem(VIEW_KEY);
    return isView(stored) ? stored : "inbox";
  } catch {
    return "inbox";
  }
}

function storeView(view: View) {
  if (typeof localStorage === "undefined") {
    return;
  }
  try {
    localStorage.setItem(VIEW_KEY, view);
  } catch {
    // Persisting the view is a convenience; ignore storage failures.
  }
}

let loadSequence = 0;

interface TaskState {
  tasks: Task[];
  /** Task shown in the detail panel, or null when it is closed. */
  selectedId: string | null;
  view: View;
  query: string;
  counts: ViewCounts;
  /** True while a load is in flight (used for the initial loading state). */
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** Returns false when creation failed, so the input can restore the title. */
  create: (title: string) => Promise<boolean>;
  toggleStatus: (task: Task) => Promise<void>;
  select: (id: string | null) => void;
  setView: (view: View) => void;
  setQuery: (query: string) => void;
  refreshCounts: () => Promise<void>;
  updateTask: (id: string, patch: TaskPatchInput) => Promise<boolean>;
  archiveTask: (id: string) => Promise<boolean>;
  clearError: () => void;
}

export const useTaskStore = create<TaskState>()((set, get) => ({
  tasks: [],
  selectedId: null,
  view: readStoredView(),
  query: "",
  counts: EMPTY_COUNTS,
  loading: false,
  error: null,

  load: async () => {
    const sequence = ++loadSequence;
    set({ loading: true });
    try {
      const [tasks, counts] = await Promise.all([listTasks(filterFor(get())), viewCounts()]);
      if (sequence !== loadSequence) {
        return;
      }
      set((state) => ({
        tasks,
        counts,
        loading: false,
        error: null,
        selectedId: tasks.some((task) => task.id === state.selectedId) ? state.selectedId : null,
      }));
    } catch (cause) {
      if (sequence !== loadSequence) {
        return;
      }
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
      void get().refreshCounts();
      // Outside the unfiltered Inbox the new task may not belong in the list.
      if (get().view !== "inbox" || get().query.trim()) {
        void get().load();
      }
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
      void get().refreshCounts();
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, get, cause);
        return;
      }
      set({ error: messageOf(cause) });
    }
  },

  select: (id) => set({ selectedId: id }),

  setView: (view) => {
    if (get().view === view) {
      return;
    }
    storeView(view);
    set({ view, selectedId: null });
    void get().load();
  },

  setQuery: (query) => {
    if (get().query === query) {
      return;
    }
    set({ query, selectedId: null });
    void get().load();
  },

  refreshCounts: async () => {
    try {
      set({ counts: await viewCounts() });
    } catch {
      // Non-fatal: the list stays usable, counts catch up on the next load.
    }
  },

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
      void get().refreshCounts();
      return true;
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, get, cause);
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
      void get().refreshCounts();
      return true;
    } catch (cause) {
      if (isConflict(cause)) {
        await resyncAfterConflict(set, get, cause);
        return false;
      }
      set({ error: messageOf(cause) });
      return false;
    }
  },

  clearError: () => set({ error: null }),
}));

type SetState = (partial: Partial<TaskState> | ((state: TaskState) => Partial<TaskState>)) => void;

type GetState = () => TaskState;

function isConflict(cause: unknown): cause is ApiError {
  return cause instanceof ApiError && cause.code === "conflict";
}

/** Conflict: pull the latest rows so the UI matches the database. */
async function resyncAfterConflict(set: SetState, get: GetState, cause: ApiError) {
  set({
    error:
      cause.message === "task was modified by someone else"
        ? CONFLICT_MESSAGE
        : `${CONFLICT_MESSAGE} (${cause.message})`,
  });
  try {
    const [tasks, counts] = await Promise.all([listTasks(filterFor(get())), viewCounts()]);
    set({ tasks, counts });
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
