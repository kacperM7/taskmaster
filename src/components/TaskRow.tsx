import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { Task } from "@/lib/api";
import { formatDueDate, isOverdue, priorityLabel } from "@/lib/format";
import { nextStatus, useTaskStore } from "@/store/tasks";

interface TaskRowProps {
  task: Task;
  /** Dragging is only enabled in the unfiltered Inbox. */
  sortable: boolean;
  /** Archived rows are read-only for now. */
  readOnly: boolean;
}

function priorityDot(priority: number): string {
  switch (priority) {
    case 3:
      return "bg-red-400";
    case 2:
      return "bg-amber-400";
    default:
      return "bg-sky-400";
  }
}

function statusButtonClass(status: Task["status"]): string {
  switch (status) {
    case "done":
      return "border-neutral-600 text-neutral-500";
    case "doing":
      return "border-sky-400 text-sky-400";
    case "todo":
      return "border-neutral-600 text-transparent hover:border-neutral-400";
  }
}

export function TaskRow({ task, sortable, readOnly }: TaskRowProps) {
  const toggleStatus = useTaskStore((state) => state.toggleStatus);
  const select = useTaskStore((state) => state.select);
  const selected = useTaskStore((state) => state.selectedId === task.id);

  // A pending optimistic task has no server id yet, so it cannot be reordered.
  const canDrag = sortable && !task.id.startsWith("pending-");
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !canDrag,
  });

  const done = task.status === "done";
  const due = task.due_at ? formatDueDate(task.due_at) : null;
  const overdue = task.due_at ? isOverdue(task.due_at) : false;
  const priority = priorityLabel(task.priority);
  const next = nextStatus(task.status);

  return (
    <li
      className={`group flex items-center gap-3 border-b border-neutral-900 ${
        selected ? "bg-neutral-900/80" : ""
      } ${isDragging ? "relative z-10 bg-neutral-900 shadow-lg shadow-black/40" : ""}`}
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      {sortable ? (
        <span
          {...listeners}
          aria-hidden="true"
          className={`shrink-0 touch-none pl-1 text-neutral-700 transition-colors ${
            canDrag
              ? "cursor-grab hover:text-neutral-400 active:cursor-grabbing"
              : "cursor-not-allowed opacity-40"
          }`}
        >
          ⠿
        </span>
      ) : null}

      <button
        aria-label={readOnly ? undefined : `Mark as ${next}`}
        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[10px] leading-none transition-colors disabled:cursor-default ${statusButtonClass(task.status)}`}
        disabled={readOnly}
        onClick={() => void toggleStatus(task)}
        type="button"
      >
        {done ? "✓" : task.status === "doing" ? "◐" : "✓"}
      </button>

      <button
        aria-label={`Open details for ${task.title}`}
        aria-pressed={readOnly ? undefined : selected}
        className="flex min-w-0 flex-1 items-center gap-3 rounded py-2 pr-1 text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-neutral-600 disabled:cursor-default"
        disabled={readOnly}
        onClick={() => select(task.id)}
        type="button"
      >
        <span
          className={`min-w-0 flex-1 truncate text-sm ${
            done ? "text-neutral-500 line-through" : "text-neutral-100"
          }`}
        >
          {task.title}
        </span>

        {priority ? (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-neutral-400">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${priorityDot(task.priority)}`}
            />
            {priority}
          </span>
        ) : null}

        {due ? (
          <span
            className={`w-20 shrink-0 text-right text-xs tabular-nums ${
              overdue ? "text-red-400" : "text-neutral-500"
            }`}
          >
            {due}
          </span>
        ) : null}
      </button>
    </li>
  );
}
