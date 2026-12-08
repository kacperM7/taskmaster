import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "@/lib/api";
import { ApiError, type Task } from "@/lib/api";
import { useTaskStore } from "@/store/tasks";

vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    listTasks: vi.fn(),
    createTask: vi.fn(),
    setStatus: vi.fn(),
    updateTask: vi.fn(),
    archiveTask: vi.fn(),
    reorderTask: vi.fn(),
    viewCounts: vi.fn(),
  };
});

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    title: "Task",
    notes: "",
    status: "todo",
    priority: 0,
    due_at: null,
    sort_order: 1024,
    archived_at: null,
    completed_at: null,
    created_at: "2026-12-08T10:00:00.000Z",
    updated_at: "2026-12-08T10:00:00.000Z",
    rev: 0,
    created_by: "user",
    updated_by: "user",
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.viewCounts).mockResolvedValue({
    inbox: 0,
    today: 0,
    doing: 0,
    done: 0,
    archived: 0,
  });
  useTaskStore.setState({
    tasks: [],
    selectedId: null,
    view: "inbox",
    query: "",
    counts: { inbox: 0, today: 0, doing: 0, done: 0, archived: 0 },
    loading: false,
    error: null,
  });
});

describe("create", () => {
  it("shows an optimistic row and swaps it for the server task", async () => {
    const server = makeTask({ id: "real-1", title: "Buy milk" });
    let resolveCreate: (task: Task) => void = () => {};
    vi.mocked(api.createTask).mockReturnValue(
      new Promise<Task>((resolve) => {
        resolveCreate = resolve;
      }),
    );

    const pending = useTaskStore.getState().create("Buy milk");

    const tasksWhilePending = useTaskStore.getState().tasks;
    expect(tasksWhilePending).toHaveLength(1);
    expect(tasksWhilePending[0]?.id).toMatch(/^pending-/);
    expect(tasksWhilePending[0]?.title).toBe("Buy milk");

    resolveCreate(server);

    await expect(pending).resolves.toBe(true);
    expect(useTaskStore.getState().tasks.map((task) => task.id)).toEqual(["real-1"]);
  });

  it("rolls back the optimistic row when the backend rejects it", async () => {
    vi.mocked(api.createTask).mockRejectedValue(new ApiError("invalid", "title must not be empty"));

    await expect(useTaskStore.getState().create("   ")).resolves.toBe(false);
    expect(useTaskStore.getState().tasks).toHaveLength(0);

    const blank = useTaskStore.getState().create("");
    await expect(blank).resolves.toBe(false);
    expect(useTaskStore.getState().tasks).toHaveLength(0);
  });
});

describe("load", () => {
  it("sends the active view and search term to the backend", async () => {
    vi.mocked(api.listTasks).mockResolvedValue([]);
    useTaskStore.setState({ view: "doing", query: "milk" });

    await useTaskStore.getState().load();

    expect(api.listTasks).toHaveBeenCalledWith({ view: "doing", query: "milk" });
  });

  it("stores counts returned with the list and drops a stale selection", async () => {
    vi.mocked(api.listTasks).mockResolvedValue([]);
    vi.mocked(api.viewCounts).mockResolvedValue({
      inbox: 2,
      today: 1,
      doing: 1,
      done: 0,
      archived: 3,
    });
    useTaskStore.setState({ selectedId: "task-1" });

    await useTaskStore.getState().load();

    expect(useTaskStore.getState().counts.archived).toBe(3);
    expect(useTaskStore.getState().selectedId).toBeNull();
  });
});

describe("updateTask", () => {
  it("sends the current revision and stores the updated task", async () => {
    const original = makeTask();
    const updated = makeTask({ rev: 1, title: "Renamed" });
    useTaskStore.setState({ tasks: [original] });
    vi.mocked(api.updateTask).mockResolvedValue(updated);

    await expect(
      useTaskStore.getState().updateTask(original.id, { title: "Renamed" }),
    ).resolves.toBe(true);

    expect(api.updateTask).toHaveBeenCalledWith(original.id, {
      title: "Renamed",
      rev: 0,
    });
    expect(useTaskStore.getState().tasks[0]?.rev).toBe(1);
    expect(useTaskStore.getState().tasks[0]?.title).toBe("Renamed");
  });

  it("resyncs and explains a conflict instead of overwriting", async () => {
    const original = makeTask({ title: "Mine" });
    const server = makeTask({ rev: 3, title: "Changed on the server" });
    useTaskStore.setState({ tasks: [original] });
    vi.mocked(api.updateTask).mockRejectedValue(
      new ApiError("conflict", "task was modified by someone else"),
    );
    vi.mocked(api.listTasks).mockResolvedValue([server]);

    await expect(
      useTaskStore.getState().updateTask(original.id, { title: "Mine edited" }),
    ).resolves.toBe(false);

    expect(useTaskStore.getState().tasks[0]?.title).toBe("Changed on the server");
    expect(useTaskStore.getState().error).toContain("changed elsewhere");
  });
});

describe("moveTask", () => {
  function threeTasks(): Task[] {
    return [
      makeTask({ id: "a", title: "a", sort_order: 1024 }),
      makeTask({ id: "b", title: "b", sort_order: 2048 }),
      makeTask({ id: "c", title: "c", sort_order: 3072 }),
    ];
  }

  it("reorders optimistically and anchors the drop after the previous row", async () => {
    useTaskStore.setState({ tasks: threeTasks() });
    vi.mocked(api.reorderTask).mockResolvedValue(
      makeTask({ id: "c", title: "c", sort_order: 1536, rev: 1 }),
    );

    await useTaskStore.getState().moveTask("c", "b");

    expect(api.reorderTask).toHaveBeenCalledWith("c", { afterId: "a" });
    expect(useTaskStore.getState().tasks.map((task) => task.id)).toEqual(["a", "c", "b"]);
    expect(useTaskStore.getState().tasks[1]?.rev).toBe(1);
  });

  it("uses beforeId when the task moves to the top", async () => {
    useTaskStore.setState({ tasks: threeTasks() });
    vi.mocked(api.reorderTask).mockResolvedValue(
      makeTask({ id: "c", title: "c", sort_order: 0, rev: 1 }),
    );

    await useTaskStore.getState().moveTask("c", "a");

    expect(api.reorderTask).toHaveBeenCalledWith("c", { beforeId: "a" });
    expect(useTaskStore.getState().tasks.map((task) => task.id)).toEqual(["c", "a", "b"]);
  });

  it("restores the previous order when the backend rejects the move", async () => {
    useTaskStore.setState({ tasks: threeTasks() });
    vi.mocked(api.reorderTask).mockRejectedValue(
      new ApiError("invalid", "cannot reorder an archived task"),
    );

    await useTaskStore.getState().moveTask("c", "a");

    expect(useTaskStore.getState().tasks.map((task) => task.id)).toEqual(["a", "b", "c"]);
    expect(useTaskStore.getState().error).toContain("cannot reorder");
  });

  it("ignores drops that do not change the position", async () => {
    useTaskStore.setState({ tasks: threeTasks() });

    await useTaskStore.getState().moveTask("b", "b");

    expect(api.reorderTask).not.toHaveBeenCalled();
  });
});

describe("archiveTask", () => {
  it("removes the task, clears the selection, and sends the revision", async () => {
    const original = makeTask();
    useTaskStore.setState({ tasks: [original], selectedId: original.id });
    vi.mocked(api.archiveTask).mockResolvedValue(
      makeTask({ archived_at: "2026-12-08T11:00:00.000Z", rev: 1 }),
    );

    await expect(useTaskStore.getState().archiveTask(original.id)).resolves.toBe(true);

    expect(api.archiveTask).toHaveBeenCalledWith(original.id, 0);
    expect(useTaskStore.getState().tasks).toHaveLength(0);
    expect(useTaskStore.getState().selectedId).toBeNull();
  });
});
