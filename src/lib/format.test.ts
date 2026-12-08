import { describe, expect, it } from "vitest";
import {
  dueDateFromInputValue,
  dueDateInputValue,
  formatDueDate,
  isOverdue,
  priorityLabel,
} from "@/lib/format";

const now = new Date(2026, 11, 8, 15, 30); // Tue 8 Dec 2026, 15:30 local

function at(day: number, hour = 12): string {
  return new Date(2026, 11, day, hour).toISOString();
}

describe("formatDueDate", () => {
  it("labels today, tomorrow, and yesterday", () => {
    expect(formatDueDate(at(8), now)).toBe("Today");
    expect(formatDueDate(at(9), now)).toBe("Tomorrow");
    expect(formatDueDate(at(7), now)).toBe("Yesterday");
  });

  it("uses a short localized date for other days", () => {
    const label = formatDueDate(at(20), now);
    expect(label).toContain("20");
    expect(label).not.toBe("Today");
  });

  it("treats any time on today's date as today", () => {
    expect(formatDueDate(at(8, 0), now)).toBe("Today");
    expect(formatDueDate(at(8, 23), now)).toBe("Today");
  });

  it("falls back to the raw string for invalid input", () => {
    expect(formatDueDate("not a date", now)).toBe("not a date");
  });
});

describe("isOverdue", () => {
  it("is false for today and future dates", () => {
    expect(isOverdue(at(8, 9), now)).toBe(false);
    expect(isOverdue(at(9), now)).toBe(false);
  });

  it("is true before the start of today", () => {
    expect(isOverdue(at(7, 23), now)).toBe(true);
  });
});

describe("priorityLabel", () => {
  it("maps 1–3 and ignores 0 and out-of-range values", () => {
    expect(priorityLabel(1)).toBe("Low");
    expect(priorityLabel(2)).toBe("Medium");
    expect(priorityLabel(3)).toBe("High");
    expect(priorityLabel(0)).toBeNull();
    expect(priorityLabel(4)).toBeNull();
  });
});

describe("due date input values", () => {
  it("round-trips a calendar date through local noon", () => {
    const iso = dueDateFromInputValue("2026-12-20");
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(dueDateInputValue(iso)).toBe("2026-12-20");
  });

  it("returns null for empty or impossible dates", () => {
    expect(dueDateFromInputValue("")).toBeNull();
    expect(dueDateFromInputValue("2026-02-30")).toBeNull();
    expect(dueDateFromInputValue("not-a-date")).toBeNull();
  });

  it("formats missing or invalid timestamps as empty", () => {
    expect(dueDateInputValue(null)).toBe("");
    expect(dueDateInputValue("nope")).toBe("");
  });
});
