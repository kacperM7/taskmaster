import { useEffect, useState } from "react";
import { useTaskStore } from "@/store/tasks";

const DEBOUNCE_MS = 200;

export function SearchBar() {
  const query = useTaskStore((state) => state.query);
  const setQuery = useTaskStore((state) => state.setQuery);
  const [value, setValue] = useState(query);

  useEffect(() => {
    if (value === query) {
      return;
    }
    const timer = setTimeout(() => setQuery(value), DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [value, query, setQuery]);

  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 text-xs text-neutral-500"
      >
        ⌕
      </span>
      <label className="sr-only" htmlFor="task-search">
        Search tasks
      </label>
      <input
        autoComplete="off"
        className="w-full rounded-md border border-neutral-800 bg-neutral-900 py-1.5 pr-8 pl-7 text-sm text-neutral-100 placeholder:text-neutral-500 focus:border-neutral-600 focus:outline-none"
        id="task-search"
        onChange={(event) => setValue(event.target.value)}
        placeholder="Search tasks…"
        type="search"
        value={value}
      />
      {value ? (
        <button
          aria-label="Clear search"
          className="absolute right-1.5 rounded px-1 text-neutral-500 hover:text-neutral-200"
          onClick={() => {
            setValue("");
            setQuery("");
          }}
          type="button"
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
