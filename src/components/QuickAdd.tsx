import { useRef, useState } from "react";
import { useTaskStore } from "@/store/tasks";

export function QuickAdd() {
  const create = useTaskStore((state) => state.create);
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = title.trim();
    if (!value) {
      return;
    }

    setTitle("");
    const created = await create(value);
    if (!created) {
      setTitle(value);
    }
    // Enter, the button, and failures all leave the cursor ready for the next task.
    inputRef.current?.focus();
  }

  return (
    <form className="flex items-center gap-3" onSubmit={submit}>
      <label className="sr-only" htmlFor="quick-add">
        Add a task
      </label>
      <span aria-hidden="true" className="text-lg leading-none text-neutral-500">
        +
      </span>
      <input
        autoComplete="off"
        className="flex-1 bg-transparent text-[15px] text-neutral-100 placeholder:text-neutral-500 focus:outline-none"
        id="quick-add"
        onChange={(event) => setTitle(event.target.value)}
        placeholder="Add a task…"
        ref={inputRef}
        value={title}
      />
      <kbd className="rounded border border-neutral-700 px-1.5 py-0.5 text-[10px] text-neutral-500">
        Enter
      </kbd>
    </form>
  );
}
