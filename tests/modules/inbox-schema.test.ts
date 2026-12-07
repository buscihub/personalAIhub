import { describe, expect, it } from "vitest";
import { fieldErrors } from "@/lib/core/form-schema";
import {
  captureSchema,
  itemTextSchema,
} from "@/lib/modules/organizzazione/inbox/schema";
import {
  proposedTitle,
  storedText,
} from "@/lib/modules/organizzazione/inbox/values";

// Task 1.4: what a form may say about an item of the Inbox.

const ID = "3f2b1c00-0000-4000-8000-000000000001";

describe("captureSchema", () => {
  it("keeps the text as written, without the blanks around it", () => {
    expect(
      captureSchema.parse({ id: ID, text: "  latte\r\n\r\n  e pane \n" }),
    ).toEqual({ id: ID, text: "latte\n\n  e pane" });
  });

  it.each(["", "   ", "\n\t", "\0", undefined])("refuses %j", (text) => {
    const result = captureSchema.safeParse({ id: ID, text });
    expect(result.success).toBe(false);
    expect(fieldErrors(result.error!)).toEqual({ text: "Scrivi qualcosa." });
  });

  it.each([undefined, "", "1", "null"])(
    "does not stop the capture for the id %j: it gets a new one",
    (id) => {
      const first = captureSchema.parse({ id, text: "latte" });
      expect(first.text).toBe("latte");
      expect(first.id).toMatch(/^[0-9a-f-]{36}$/);
      expect(captureSchema.parse({ id, text: "latte" }).id).not.toBe(first.id);
    },
  );
});

describe("itemTextSchema", () => {
  it("has the same rules", () => {
    expect(itemTextSchema.parse({ text: " latte " })).toEqual({
      text: "latte",
    });
    expect(itemTextSchema.safeParse({ text: " " }).success).toBe(false);
  });
});

describe("storedText", () => {
  it("drops what Postgres refuses", () => {
    expect(storedText("lat\0te")).toBe("latte");
  });
});

describe("proposedTitle", () => {
  it("is the whole text, on one line", () => {
    expect(proposedTitle("latte")).toBe("latte");
    expect(proposedTitle("latte\n\n  pane\te  uova")).toBe("latte pane e uova");
  });
});
