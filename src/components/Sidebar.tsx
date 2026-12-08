import { TASK_VIEWS, useTaskStore } from "@/store/tasks";

export function Sidebar() {
  const view = useTaskStore((state) => state.view);
  const counts = useTaskStore((state) => state.counts);
  const setView = useTaskStore((state) => state.setView);

  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/50 px-3 py-4">
      <div className="px-2 pb-4 text-sm font-semibold tracking-wide text-neutral-200">
        Taskmaster
      </div>
      <nav aria-label="Views" className="flex flex-col gap-0.5">
        {TASK_VIEWS.map((option) => {
          const active = option.value === view;
          return (
            <button
              aria-current={active ? "page" : undefined}
              className={`flex items-center justify-between rounded-md px-2 py-1.5 text-sm transition-colors ${
                active
                  ? "bg-neutral-800 text-neutral-100"
                  : "text-neutral-400 hover:bg-neutral-800/60 hover:text-neutral-200"
              }`}
              key={option.value}
              onClick={() => setView(option.value)}
              title={option.hint}
              type="button"
            >
              {option.label}
              <span className="text-xs tabular-nums text-neutral-500">{counts[option.value]}</span>
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
