import { create } from "zustand";
import { ApiError, createTask, listTasks, type Status, setStatus, type Task } from "@/lib/api";

/** Ordering step must match `taskmaster_core::store::ORDER_STEP`. */
const ORDER_STEP = 1024;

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
  /** True while a load is in flight (used for the initial loading state). */
  loading: boolean;
  error: string | null;
  load: () => Promise<void>;
  /** Returns false when creation failed, so the input can restore the title. */
  create: (title: string) => Promise<boolean>;
  toggleStatus: (task: Task) => Promise<void>;
  clearError: () => void;
}

export const useTaskStore = create<TaskState>()((set, get) => ({
  tasks: [],
  loading: false,
  error: null,

  load: async () => {
    set({ loading: true });
    try {
      const tasks = await listTasks();
      set({ tasks, loading: false, error: null });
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
      if (cause instanceof ApiError && cause.code === "conflict") {
        // Someone else changed the task; resync instead of guessing.
        set({ error: "This task changed elsewhere. The list was refreshed — try again." });
        try {
          set({ tasks: await listTasks() });
        } catch {
          // Keep the conflict message; the next manual refresh will retry.
        }
        return;
      }
      set({ error: messageOf(cause) });
    }
  },

  clearError: () => set({ error: null }),
}));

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
