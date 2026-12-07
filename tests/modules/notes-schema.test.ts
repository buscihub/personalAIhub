import { describe, expect, it } from "vitest";
import { fieldErrors } from "@/lib/core/form-schema";
import {
  createNoteSchema,
  newNoteSchema,
  noteAbandonSchema,
  noteChangesSchema,
  parseNoteFilters,
} from "@/lib/modules/organizzazione/notes/schema";

// Task 1.3: what a form or a URL may say about a note.

const AREA = "3f2b1c00-0000-4000-8000-000000000001";

// As the form sends it: every field, empty or not.
const form = (fields: Record<string, unknown> = {}) => ({
  title: "Libro",
  body: "",
  url: "",
  area_id: "",
  ...fields,
});

const errorsOf = (fields: Record<string, unknown>) => {
  const result = newNoteSchema.safeParse(form(fields));
  if (result.success) throw new Error("expected a refusal");
  return fieldErrors(result.error);
};

describe("newNoteSchema", () => {
  it("needs only a title; empty fields become null", () => {
    expect(newNoteSchema.parse(form())).toEqual({
      title: "Libro",
      body: null,
      url: null,
      area_id: null,
    });
  });

  it("trims the title, keeps the text as written (line ends apart)", () => {
    expect(
      newNoteSchema.parse(form({ title: " Libro ", body: "  # a\r\n\r\nb  " })),
    ).toMatchObject({ title: "Libro", body: "  # a\n\nb  " });
  });

  it.each(["", "   ", undefined])("refuses the title %j", (title) => {
    expect(errorsOf({ title })).toEqual({ title: "Scrivi un titolo." });
  });

  it.each([
    "http://example.com",
    "https://example.com/a/b?c=d&e=%20#f",
    "HTTPS://EXAMPLE.COM",
    "https://it.wikipedia.org/wiki/Città",
    "http://localhost:3000",
  ])("accepts the link %s", (url) => {
    expect(newNoteSchema.parse(form({ url })).url).toBe(url);
  });

  it("drops the spaces around a pasted link", () => {
    expect(
      newNoteSchema.parse(form({ url: "  https://example.com\n" })).url,
    ).toBe("https://example.com");
    expect(newNoteSchema.parse(form({ url: "   " })).url).toBeNull();
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "javascript://example.com/%0aalert(1)",
    "javascript:alert(1)\nhttps://example.com",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "file:///etc/passwd",
    "ftp://example.com",
    "mailto:a@example.com",
    "//example.com",
    "/task",
    "example.com",
    "https://",
    "https:example.com",
    "https://example.com/a b",
    "https://[",
  ])("refuses the link %j", (url) => {
    expect(errorsOf({ url })).toEqual({
      url: "Scrivi un link completo, che inizi con http:// o https://.",
    });
  });

  it("accepts an area id, not a name", () => {
    expect(newNoteSchema.parse(form({ area_id: AREA })).area_id).toBe(AREA);
    expect(errorsOf({ area_id: "Studio" })).toHaveProperty("area_id");
  });

  it("drops what is not a field of the form", () => {
    expect(
      newNoteSchema.parse(form({ user_id: AREA, status: "abandoned" })),
    ).toEqual(newNoteSchema.parse(form()));
  });

  it.each(["body", "url", "area_id"])(
    "refuses a request without the field %s, instead of emptying it",
    (field) => {
      expect(errorsOf({ [field]: undefined })).toHaveProperty(field);
    },
  );
});

describe("noteChangesSchema", () => {
  it("needs a status and a kind of the notes", () => {
    expect(
      noteChangesSchema.parse(form({ status: "abandoned", kind: "resource" })),
    ).toMatchObject({ status: "abandoned", kind: "resource" });
    expect(noteChangesSchema.safeParse(form()).success).toBe(false);
    for (const fields of [
      { status: "active" },
      { kind: "idea" },
      { status: "in_progress", kind: "idea" },
      // Task 1.13: notes have no archive (ADR-0016).
      { status: "archived", kind: "idea" },
      { status: "active", kind: "in_progress" },
    ])
      expect(noteChangesSchema.safeParse(form(fields)).success).toBe(false);
  });
});

describe("parseNoteFilters", () => {
  it("reads the filters of the URL", () => {
    expect(parseNoteFilters({ area: AREA, stato: "abandoned" })).toEqual({
      area: AREA,
      status: "abandoned",
    });
    expect(parseNoteFilters({ area: "none", stato: "all" })).toEqual({
      area: "none",
      status: "all",
    });
    expect(parseNoteFilters({ tipo: "resource", stato: "active" })).toEqual({
      kind: "resource",
      status: "active",
    });
  });

  it.each([
    {},
    { area: "", stato: "" },
    { area: "Studio", stato: "done" },
    { area: [AREA, AREA], stato: ["active"] },
    { stato: "idea", tipo: "abandoned" },
    { stato: "archived" },
    { tipo: ["idea", "note"] },
    { priorita: "high" },
  ])("ignores %j", (searchParams) => {
    expect(
      Object.values(parseNoteFilters(searchParams)).filter(Boolean),
    ).toEqual([]);
  });
});

describe("createNoteSchema", () => {
  it.each(["idea", "resource", "note"])("takes the kind %s", (kind) => {
    expect(createNoteSchema.parse(form({ kind })).kind).toBe(kind);
  });

  it.each(["abandoned", "active", "", "x"])("refuses the kind %j", (kind) => {
    expect(createNoteSchema.safeParse(form({ kind })).success).toBe(false);
  });

  it("needs the kind, and drops a status: a new note is always active", () => {
    expect(createNoteSchema.safeParse(form()).success).toBe(false);
    expect(
      createNoteSchema.parse(form({ kind: "idea", status: "abandoned" })),
    ).not.toHaveProperty("status");
  });
});

// Task 1.13 (ADR-0015, ADR-0016).
describe("noteAbandonSchema", () => {
  it("keeps the reason, trimmed, with plain line breaks", () => {
    expect(
      noteAbandonSchema.parse({ id: AREA, reason: "  Non serve\r\npiù  " }),
    ).toEqual({ id: AREA, reason: "Non serve\npiù" });
  });

  it.each([{ reason: "" }, { reason: " \r\n\t " }, {}])(
    "gives no reason for %j",
    (fields) => {
      expect(
        noteAbandonSchema.parse({ id: AREA, ...fields }).reason,
      ).toBeNull();
    },
  );

  it("refuses an id that is not one", () => {
    expect(noteAbandonSchema.safeParse({ id: "x", reason: "" }).success).toBe(
      false,
    );
  });
});
