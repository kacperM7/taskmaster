import { useEffect } from "react";
import { QuickAdd } from "@/components/QuickAdd";
import { SearchBar } from "@/components/SearchBar";
import { Sidebar } from "@/components/Sidebar";
import { TaskDetail } from "@/components/TaskDetail";
import { TaskList } from "@/components/TaskList";
import { TASK_VIEWS, useTaskStore } from "@/store/tasks";

export default function App() {
  const error = useTaskStore((state) => state.error);
  const clearError = useTaskStore((state) => state.clearError);
  const load = useTaskStore((state) => state.load);
  const view = useTaskStore((state) => state.view);
  const selectedTask = useTaskStore(
    (state) => state.tasks.find((task) => task.id === state.selectedId) ?? null,
  );

  useEffect(() => {
    void load();
  }, [load]);

  const viewLabel = TASK_VIEWS.find((option) => option.value === view)?.label ?? "Inbox";

  return (
    <div className="flex h-full bg-neutral-950 text-neutral-200">
      <Sidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-neutral-800 px-6 py-4">
          <QuickAdd />
        </header>

        {error ? (
          <div
            className="flex items-start justify-between gap-4 border-b border-red-900/50 bg-red-950/30 px-6 py-2 text-sm text-red-300"
            role="alert"
          >
            <span>{error}</span>
            <button
              className="shrink-0 text-xs text-red-400 underline-offset-2 hover:underline"
              onClick={clearError}
              type="button"
            >
              Dismiss
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-4 border-b border-neutral-900 px-6 py-2">
          <h2 className="text-xs font-medium tracking-wider text-neutral-500 uppercase">
            {viewLabel}
          </h2>
          <div className="ml-auto w-64">
            <SearchBar />
          </div>
        </div>

        <main className="flex-1 overflow-y-auto px-6 py-2">
          <TaskList />
        </main>
      </div>

      {selectedTask ? <TaskDetail key={selectedTask.id} task={selectedTask} /> : null}
    </div>
  );
}
