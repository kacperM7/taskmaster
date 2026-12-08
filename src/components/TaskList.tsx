import { TaskRow } from "@/components/TaskRow";
import type { View } from "@/lib/api";
import { useTaskStore } from "@/store/tasks";

const EMPTY_MESSAGE: Record<View, string> = {
  inbox: "No tasks yet. Type above and press Enter to capture the first one.",
  today: "Nothing due today or overdue.",
  doing: "Nothing in progress.",
  done: "No completed tasks yet.",
  archived: "Nothing archived.",
};

/** Extra line shown under the empty message where the rule isn't obvious. */
const EMPTY_HINT: Partial<Record<View, string>> = {
  today: "Open a task and set a due date to schedule it here.",
  archived: "Archived tasks appear here; archive one from its details panel.",
};

export function TaskList() {
  const tasks = useTaskStore((state) => state.tasks);
  const loading = useTaskStore((state) => state.loading);
  const view = useTaskStore((state) => state.view);
  const query = useTaskStore((state) => state.query);

  if (loading && tasks.length === 0) {
    return <p className="py-8 text-sm text-neutral-500">Loading tasks…</p>;
  }

  if (tasks.length === 0) {
    const searching = query.trim().length > 0;
    const hint = searching ? "Try a different search or clear it." : EMPTY_HINT[view];
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-neutral-400">
          {searching ? `No tasks match “${query.trim()}”.` : EMPTY_MESSAGE[view]}
        </p>
        {hint ? <p className="mt-1 text-xs text-neutral-600">{hint}</p> : null}
      </div>
    );
  }

  const showHandle = view === "inbox";
  const readOnly = view === "archived";

  return (
    <ul aria-label="Tasks" className="flex flex-col">
      {tasks.map((task) => (
        <TaskRow key={task.id} readOnly={readOnly} showHandle={showHandle} task={task} />
      ))}
    </ul>
  );
}
