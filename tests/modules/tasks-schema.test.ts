import { describe, expect, it } from "vitest";
import { fieldErrors, idSchema } from "@/lib/core/form-schema";
import {
  createTaskSchema,
  newTaskSchema,
  parseTaskFilters,
  taskChangesSchema,
  taskCheckSchema,
  taskSkipSchema,
} from "@/lib/modules/organizzazione/tasks/schema";

// Task 1.2: what a form or a URL may say about a task.

const AREA = "3f2b1c00-0000-4000-8000-000000000001";

// As the form sends it: every field, empty or not.
const form = (fields: Record<string, unknown> = {}) => ({
  title: "Ripassare",
  notes: "",
  priority: "",
  due_date: "",
  area_id: "",
  ...fields,
});

const errorsOf = (fields: Record<string, unknown>) => {
  const result = newTaskSchema.safeParse(form(fields));
  if (result.success) throw new Error("expected a refusal");
  return fieldErrors(result.error);
};

describe("newTaskSchema", () => {
  it("needs only a title; empty fields become null", () => {
    expect(newTaskSchema.parse(form())).toEqual({
      title: "Ripassare",
      notes: null,
      priority: null,
      due_date: null,
      area_id: null,
    });
  });

  it("trims the title, keeps the notes as written", () => {
    expect(
      newTaskSchema.parse(
        form({ title: "  Ripassare \n", notes: "  a\r\nb  " }),
      ),
    ).toMatchObject({ title: "Ripassare", notes: "  a\nb  " });
    expect(newTaskSchema.parse(form({ notes: " \r\n " })).notes).toBeNull();
  });

  it.each(["", "   ", "\t\n", " ", undefined, 1])(
    "refuses the title %j",
    (title) => {
      expect(errorsOf({ title })).toEqual({ title: "Scrivi un titolo." });
    },
  );

  it.each(["2026-12-31", "2028-02-29", "9999-12-31"])(
    "accepts the date %s",
    (due_date) => {
      expect(newTaskSchema.parse(form({ due_date })).due_date).toBe(due_date);
    },
  );

  it.each([
    "2026-02-30",
    "2027-02-29",
    "2026-13-01",
    "2026-00-10",
    "0000-01-01",
    "2026-1-5",
    "2026-01-15T00:00",
    "31/12/2026",
    "domani",
  ])("refuses the date %s", (due_date) => {
    expect(errorsOf({ due_date })).toEqual({ due_date: "Data non valida." });
  });

  it("accepts the values of the enum only", () => {
    expect(newTaskSchema.parse(form({ priority: "high" })).priority).toBe(
      "high",
    );
    expect(errorsOf({ priority: "Alta" })).toEqual({
      priority: "Scelta non valida.",
    });
  });

  it("accepts an area id, not a name", () => {
    expect(newTaskSchema.parse(form({ area_id: AREA })).area_id).toBe(AREA);
    expect(errorsOf({ area_id: "Studio" })).toHaveProperty("area_id");
  });

  it("drops what is not a field of the form", () => {
    expect(
      newTaskSchema.parse(form({ user_id: AREA, completed_at: "2020-01-01" })),
    ).not.toHaveProperty("user_id");
  });

  it.each(["notes", "priority", "due_date", "area_id"])(
    "refuses a request without the field %s, instead of emptying it",
    (field) => {
      expect(errorsOf({ [field]: undefined })).toHaveProperty(field);
    },
  );
});

describe("taskChangesSchema", () => {
  it("needs a status", () => {
    expect(
      taskChangesSchema.parse(form({ status: "in_progress" })).status,
    ).toBe("in_progress");
    expect(taskChangesSchema.safeParse(form()).success).toBe(false);
    expect(
      taskChangesSchema.safeParse(form({ status: "archived" })).success,
    ).toBe(false);
  });

  // Task 1.12: the form saves a skipped task as it is.
  it("accepts skipped", () => {
    expect(taskChangesSchema.parse(form({ status: "skipped" })).status).toBe(
      "skipped",
    );
  });
});

// Task 1.12: "Salta" sends the id and the reason, optional.
describe("taskSkipSchema", () => {
  it("keeps the reason, trimmed, with plain line breaks", () => {
    expect(
      taskSkipSchema.parse({ id: AREA, reason: "  Non serve\r\npiù  " }),
    ).toEqual({ id: AREA, reason: "Non serve\npiù" });
  });

  it.each([{ reason: "" }, { reason: " \r\n\t " }, {}])(
    "gives no reason for %j",
    (fields) => {
      expect(taskSkipSchema.parse({ id: AREA, ...fields }).reason).toBeNull();
    },
  );

  it("refuses an id that is not one", () => {
    expect(taskSkipSchema.safeParse({ id: "x", reason: "" }).success).toBe(
      false,
    );
  });
});

describe("taskCheckSchema", () => {
  it("reads the state to set", () => {
    expect(taskCheckSchema.parse({ id: AREA, done: "true" }).done).toBe(true);
    expect(taskCheckSchema.parse({ id: AREA, done: "false" }).done).toBe(false);
    expect(taskCheckSchema.safeParse({ id: AREA, done: "x" }).success).toBe(
      false,
    );
    expect(taskCheckSchema.safeParse({ id: "x", done: "true" }).success).toBe(
      false,
    );
  });
});

describe("idSchema", () => {
  it.each(["", "1", "../task", `${AREA}'`])("refuses %j", (id) => {
    expect(idSchema.safeParse(id).success).toBe(false);
  });
});

describe("parseTaskFilters", () => {
  it("reads the filters of the URL", () => {
    expect(
      parseTaskFilters({ area: AREA, priorita: "high", stato: "done" }),
    ).toEqual({ area: AREA, priority: "high", status: "done" });
    expect(
      parseTaskFilters({ area: "none", priorita: "none", stato: "all" }),
    ).toEqual({ area: "none", priority: "none", status: "all" });
    expect(parseTaskFilters({ stato: "skipped" })).toEqual({
      status: "skipped",
    });
  });

  it.each([
    {},
    { area: "", priorita: "", stato: "" },
    { area: "Studio", priorita: "urgent", stato: "x" },
    { area: [AREA, AREA], priorita: ["high", "low"], stato: ["done"] },
    { other: "1" },
  ])("ignores %j", (searchParams) => {
    expect(
      Object.values(parseTaskFilters(searchParams)).filter(Boolean),
    ).toEqual([]);
  });
});

describe("createTaskSchema", () => {
  it.each(["todo", "in_progress"])("starts as %s", (status) => {
    expect(createTaskSchema.parse(form({ status })).status).toBe(status);
  });

  it.each(["done", "skipped", "", "x"])("refuses %j", (status) => {
    expect(createTaskSchema.safeParse(form({ status })).success).toBe(false);
  });

  it("needs the status: the form always sends it", () => {
    expect(createTaskSchema.safeParse(form()).success).toBe(false);
  });
});
