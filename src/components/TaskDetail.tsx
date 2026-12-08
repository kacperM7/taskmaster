import { useEffect, useState } from "react";
import type { Status, Task } from "@/lib/api";
import { dueDateFromInputValue, dueDateInputValue } from "@/lib/format";
import { type TaskPatchInput, useTaskStore } from "@/store/tasks";

const STATUS_OPTIONS: { value: Status; label: string }[] = [
  { value: "todo", label: "Todo" },
  { value: "doing", label: "Doing" },
  { value: "done", label: "Done" },
];

interface Draft {
  title: string;
  notes: string;
  priority: number;
  status: Status;
  dueDate: string;
}

function draftFrom(task: Task): Draft {
  return {
    title: task.title,
    notes: task.notes,
    priority: task.priority,
    status: task.status,
    dueDate: dueDateInputValue(task.due_at),
  };
}

const inputClass =
  "w-full rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1.5 text-sm text-neutral-100 focus:border-neutral-500 focus:outline-none";

export function TaskDetail({ task }: { task: Task }) {
  const select = useTaskStore((state) => state.select);
  const updateTask = useTaskStore((state) => state.updateTask);
  const archiveTask = useTaskStore((state) => state.archiveTask);

  const [draft, setDraft] = useState<Draft>(() => draftFrom(task));
  const [saving, setSaving] = useState(false);
  const [confirmingArchive, setConfirmingArchive] = useState(false);

  // Re-seed the form when the stored task changes (own save or conflict resync).
  useEffect(() => {
    setDraft(draftFrom(task));
    setConfirmingArchive(false);
  }, [task]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        select(null);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [select]);

  const pristine = draftFrom(task);
  const dirty =
    draft.title !== pristine.title ||
    draft.notes !== pristine.notes ||
    draft.priority !== pristine.priority ||
    draft.status !== pristine.status ||
    draft.dueDate !== pristine.dueDate;
  const titleValid = draft.title.trim().length > 0;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || !titleValid || saving) {
      return;
    }

    const duePatch: TaskPatchInput = draft.dueDate
      ? { due_at: dueDateFromInputValue(draft.dueDate) }
      : { clear_due_at: true };

    setSaving(true);
    await updateTask(task.id, {
      title: draft.title.trim(),
      notes: draft.notes,
      priority: draft.priority,
      status: draft.status,
      ...duePatch,
    });
    setSaving(false);
  }

  async function archive() {
    setSaving(true);
    const archived = await archiveTask(task.id);
    setSaving(false);
    if (!archived) {
      setConfirmingArchive(false);
    }
  }

  return (
    <aside
      aria-label="Task details"
      className="flex w-96 shrink-0 flex-col border-l border-neutral-800 bg-neutral-900/40"
    >
      <div className="flex items-center justify-between border-b border-neutral-800 px-4 py-3">
        <h2 className="text-sm font-medium text-neutral-200">Task details</h2>
        <button
          aria-label="Close details"
          className="rounded px-1.5 text-lg leading-none text-neutral-500 hover:text-neutral-200"
          onClick={() => select(null)}
          type="button"
        >
          ×
        </button>
      </div>

      <form className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4" onSubmit={save}>
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-neutral-400" htmlFor="detail-title">
            Title
          </label>
          <input
            autoComplete="off"
            className={inputClass}
            id="detail-title"
            onChange={(event) => setDraft({ ...draft, title: event.target.value })}
            value={draft.title}
          />
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-xs text-neutral-400">Status</legend>
          <div className="flex gap-1 rounded-md bg-neutral-900 p-1">
            {STATUS_OPTIONS.map((option) => (
              <button
                aria-pressed={draft.status === option.value}
                className={`flex-1 rounded px-2 py-1 text-xs transition-colors ${
                  draft.status === option.value
                    ? "bg-neutral-700 text-neutral-100"
                    : "text-neutral-400 hover:text-neutral-200"
                }`}
                key={option.value}
                onClick={() => setDraft({ ...draft, status: option.value })}
                type="button"
              >
                {option.label}
              </button>
            ))}
          </div>
        </fieldset>

        <div className="grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-neutral-400" htmlFor="detail-priority">
              Priority
            </label>
            <select
              className={inputClass}
              id="detail-priority"
              onChange={(event) => setDraft({ ...draft, priority: Number(event.target.value) })}
              value={draft.priority}
            >
              <option value={0}>None</option>
              <option value={1}>Low</option>
              <option value={2}>Medium</option>
              <option value={3}>High</option>
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label className="text-xs text-neutral-400" htmlFor="detail-due">
              Due date
            </label>
            <input
              className={`${inputClass} [color-scheme:dark]`}
              id="detail-due"
              onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })}
              type="date"
              value={draft.dueDate}
            />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <label className="text-xs text-neutral-400" htmlFor="detail-notes">
            Notes
          </label>
          <textarea
            className={`${inputClass} min-h-32 flex-1 resize-none`}
            id="detail-notes"
            onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            placeholder="Anything worth remembering…"
            value={draft.notes}
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-neutral-800 pt-3">
          {confirmingArchive ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-neutral-400">Archive?</span>
              <button
                className="rounded px-2 py-1 text-xs text-neutral-400 hover:text-neutral-200"
                disabled={saving}
                onClick={() => setConfirmingArchive(false)}
                type="button"
              >
                Cancel
              </button>
              <button
                className="rounded px-2 py-1 text-xs text-red-400 hover:bg-red-950/40 hover:text-red-300 disabled:opacity-50"
                disabled={saving}
                onClick={() => void archive()}
                type="button"
              >
                Archive
              </button>
            </div>
          ) : (
            <button
              className="rounded px-2 py-1 text-xs text-red-400 hover:bg-red-950/40 hover:text-red-300"
              disabled={saving}
              onClick={() => setConfirmingArchive(true)}
              type="button"
            >
              Archive
            </button>
          )}

          <div className="flex items-center gap-3">
            {dirty ? <span className="text-xs text-neutral-500">Unsaved changes</span> : null}
            <button
              className="rounded-md bg-neutral-100 px-3 py-1.5 text-xs font-medium text-neutral-900 transition-colors hover:bg-white disabled:cursor-not-allowed disabled:bg-neutral-700 disabled:text-neutral-400"
              disabled={!dirty || !titleValid || saving}
              type="submit"
            >
              Save
            </button>
          </div>
        </div>
      </form>
    </aside>
  );
}
