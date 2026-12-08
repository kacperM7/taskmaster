import { TaskRow } from "@/components/TaskRow";
import { useTaskStore } from "@/store/tasks";

export function TaskList() {
  const tasks = useTaskStore((state) => state.tasks);
  const loading = useTaskStore((state) => state.loading);

  if (loading && tasks.length === 0) {
    return <p className="py-8 text-sm text-neutral-500">Loading tasks…</p>;
  }

  if (tasks.length === 0) {
    return (
      <div className="py-16 text-center">
        <p className="text-sm text-neutral-400">No tasks yet.</p>
        <p className="mt-1 text-xs text-neutral-600">
          Type above and press Enter to capture the first one.
        </p>
      </div>
    );
  }

  return (
    <ul aria-label="Tasks" className="flex flex-col">
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} />
      ))}
    </ul>
  );
}
