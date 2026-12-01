import { describe, expect, it } from "vitest";
import {
  formatDueDate,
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
});
