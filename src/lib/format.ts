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

/** `YYYY-MM-DD` for a date input, in the local timezone. */
export function dueDateInputValue(dueAt: string | null): string {
  if (!dueAt) {
    return "";
  }
  const date = new Date(dueAt);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/**
 * Converts a date input value to an RFC 3339 timestamp at local noon, so the
 * stored instant stays on the same calendar day in every timezone.
 * Returns null for empty or invalid values.
 */
export function dueDateFromInputValue(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) {
    return null;
  }
  const year = Number(match[1] ?? "");
  const month = Number(match[2] ?? "");
  const day = Number(match[3] ?? "");

  const date = new Date(year, month - 1, day, 12, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null;
  }
  return date.toISOString();
}
