interface SidebarProps {
  inboxCount: number;
}

// Step 9 adds Today/Doing/Done/Archived and counts; Step 7 ships Inbox only.
export function Sidebar({ inboxCount }: SidebarProps) {
  return (
    <aside className="flex w-56 shrink-0 flex-col border-r border-neutral-800 bg-neutral-900/50 px-3 py-4">
      <div className="px-2 pb-4 text-sm font-semibold tracking-wide text-neutral-200">
        Taskmaster
      </div>
      <nav aria-label="Views" className="flex flex-col gap-0.5">
        <span
          aria-current="page"
          className="flex items-center justify-between rounded-md bg-neutral-800 px-2 py-1.5 text-sm text-neutral-100"
        >
          Inbox
          <span className="text-xs tabular-nums text-neutral-400">{inboxCount}</span>
        </span>
      </nav>
    </aside>
  );
}
