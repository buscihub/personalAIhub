import { describe, expect, it } from "vitest";
import {
  formatDueDate,
  isLate,
  taskDetails,
} from "@/lib/modules/organizzazione/tasks/details";

const TODAY = "2026-12-01";

describe("formatDueDate", () => {
  it("says today, and the year only when it is another one", () => {
    expect(formatDueDate(TODAY, TODAY)).toBe("oggi");
    expect(formatDueDate("2026-12-03", TODAY)).toBe("gio 3 dic");
    expect(formatDueDate("2027-01-01", TODAY)).toBe("ven 1 gen 2027");
  });
});

describe("taskDetails", () => {
  const details = (task: Partial<Parameters<typeof taskDetails>[0]>) =>
    taskDetails(
      { status: "todo", priority: null, due_date: null, ...task },
      TODAY,
    );

  it("is empty for a task with only a title", () => {
    expect(details({})).toEqual({ details: null, late: false });
  });

  it("writes due date, priority and progress", () => {
    expect(
      details({
        due_date: TODAY,
        priority: "high",
        status: "in_progress",
      }),
    ).toEqual({ details: "oggi, priorità alta, in corso", late: false });
  });

  it("is late from the day after the due date, until it is done", () => {
    expect(details({ due_date: "2026-11-30" }).late).toBe(true);
    expect(details({ due_date: "2026-11-30", status: "done" }).late).toBe(
      false,
    );
    expect(details({ due_date: TODAY }).late).toBe(false);
    expect(details({ due_date: "2027-01-01" }).late).toBe(false);
  });

  // Task 1.12: skipped is closed, like done (ADR-0015).
  it("says skipped, and a skipped task is never late", () => {
    expect(details({ due_date: "2026-11-30", status: "skipped" })).toEqual({
      details: "lun 30 nov, saltato",
      late: false,
    });
  });

  it("leaves the due date out where the list already says it", () => {
    const task = {
      status: "todo",
      priority: "high",
      due_date: "2026-11-30",
    } as const;
    expect(taskDetails(task, TODAY, { dueDate: false })).toEqual({
      details: "priorità alta",
      late: true,
    });
    expect(
      taskDetails({ ...task, priority: null }, TODAY, { dueDate: false })
        .details,
    ).toBeNull();
  });
});

describe("isLate", () => {
  const late = (due_date: string | null, today: string) =>
    isLate({ status: "in_progress", due_date }, today);

  it("compares days, also across a month and a year", () => {
    expect(late("2026-12-31", "2027-01-01")).toBe(true);
    expect(late("2027-01-01", "2026-12-31")).toBe(false);
    expect(late("2026-09-30", "2026-10-01")).toBe(true);
    expect(late("2026-12-31", "2026-12-31")).toBe(false);
  });

  it("is false without a due date, and for what is done", () => {
    expect(late(null, TODAY)).toBe(false);
    expect(isLate({ status: "done", due_date: "2020-01-01" }, TODAY)).toBe(
      false,
    );
  });
});
