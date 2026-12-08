const DAY_MS = 86_400_000;

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/**
 * Short, human-friendly label for a due timestamp: "Today", "Tomorrow",
 * "Yesterday", or a localized "Mon D" for other dates.
 */
export function formatDueDate(dueAt: string, now: Date = new Date()): string {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) {
    return dueAt;
  }

  const days = Math.round(
    (startOfLocalDay(due).getTime() - startOfLocalDay(now).getTime()) / DAY_MS,
  );

  if (days === 0) {
    return "Today";
  }
  if (days === 1) {
    return "Tomorrow";
  }
  if (days === -1) {
    return "Yesterday";
  }
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(due);
}

/** True when the due instant falls before the start of the local day. */
export function isOverdue(dueAt: string, now: Date = new Date()): boolean {
  const due = new Date(dueAt);
  if (Number.isNaN(due.getTime())) {
    return false;
  }
  return due.getTime() < startOfLocalDay(now).getTime();
}

export type PriorityLabel = "Low" | "Medium" | "High";

/** Label for priorities 1–3; 0 (unset) has no label. */
export function priorityLabel(priority: number): PriorityLabel | null {
  switch (priority) {
    case 1:
      return "Low";
    case 2:
      return "Medium";
    case 3:
      return "High";
    default:
      return null;
  }
}
