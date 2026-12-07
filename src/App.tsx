import { useCallback, useEffect, useState } from "react";
import { createTask, health, listTasks, type Task } from "@/lib/api";

// Temporary wiring check for Step 6. Replaced by the real UI in Step 7.
export default function App() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [dbPath, setDbPath] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setTasks(await listTasks());
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, []);

  useEffect(() => {
    void refresh();
    health()
      .then((status) => setDbPath(status.db_path))
      .catch(() => setDbPath(null));
  }, [refresh]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = title.trim();
    if (!value) {
      return;
    }
    try {
      await createTask({ title: value });
      setTitle("");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }

  return (
    <main className="mx-auto flex h-full max-w-2xl flex-col gap-4 p-8 text-neutral-100">
      <h1 className="text-2xl font-semibold tracking-tight">Taskmaster</h1>
      <p className="text-sm text-neutral-400">
        Step 6 wiring check{dbPath ? ` · ${dbPath}` : null}
      </p>

      <form className="flex gap-2" onSubmit={submit}>
        <input
          className="flex-1 rounded border border-neutral-700 bg-neutral-900 px-3 py-2"
          onChange={(event) => setTitle(event.target.value)}
          placeholder="New task title"
          value={title}
        />
        <button className="rounded bg-neutral-100 px-4 py-2 text-neutral-900" type="submit">
          Add
        </button>
      </form>

      {error ? <p className="text-sm text-red-400">{error}</p> : null}

      <ul className="flex flex-col gap-1 text-sm">
        {tasks.map((task) => (
          <li key={task.id}>
            [{task.status}] {task.title}{" "}
            <span className="text-neutral-500">
              rev {task.rev} · order {task.sort_order}
            </span>
          </li>
        ))}
      </ul>

      {tasks.length === 0 ? <p className="text-sm text-neutral-500">No tasks yet.</p> : null}
    </main>
  );
}
