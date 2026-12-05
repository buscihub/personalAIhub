import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { AreaBadge } from "@/components/ui/area-badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Field } from "@/components/ui/field";
import { TaskRow, type TaskRowProps } from "@/components/ui/task-row";
import { NEUTRAL_AREA_CLASS } from "@/lib/core/area-colors";

// Task 1.8: the markup of the base components, as the server sends it. What needs a browser
// (focus and Esc of the dialog) is covered by the E2E of the pages that use it.

const html = renderToStaticMarkup;
const attribute = (markup: string, pattern: RegExp) => {
  const value = pattern.exec(markup)?.[1];
  if (!value) throw new Error(`${pattern} not found in ${markup}`);
  return value;
};

describe("Button", () => {
  it("does not submit a form unless asked to", () => {
    expect(html(h(Button, null, "Ok"))).toContain('type="button"');
    expect(html(h(Button, { type: "submit" }, "Ok"))).toContain(
      'type="submit"',
    );
  });

  it("has a 44 px target and a visible focus in every variant", () => {
    for (const variant of ["primary", "secondary", "danger"] as const) {
      const markup = html(h(Button, { variant }, "Ok"));
      expect(markup).toContain("min-h-11");
      expect(markup).toContain("focus-visible:outline-focus");
    }
  });
});

describe("Field", () => {
  it.each(["input", "textarea", "select"] as const)(
    "ties the label to its %s",
    (as) => {
      const markup = html(h(Field, { as, label: "Titolo", name: "title" }));
      const id = attribute(markup, /<label for="([^"]+)"/);
      expect(markup).toMatch(new RegExp(`<${as}[^>]* id="${id}"`));
      expect(markup).toContain('name="title"');
      expect(markup).not.toContain("aria-invalid=");
    },
  );

  // What the browser puts back by itself would pass for text just typed.
  it("sends a textarea with its text, that the browser must not restore", () => {
    const markup = html(
      h(Field, { as: "textarea", label: "Note", defaultValue: "Uno <due>" }),
    );
    expect(markup).toMatch(/<textarea[^>]*>Uno &lt;due&gt;<\/textarea>/);
    expect(markup).toMatch(/<textarea[^>]* autocomplete="off"/i);
  });

  it("sends a controlled textarea with its value", () => {
    const markup = html(
      h(Field, { as: "textarea", label: "Note", value: "Uno", readOnly: true }),
    );
    expect(markup).toContain(">Uno</textarea>");
  });

  it("ties the error to the control", () => {
    const markup = html(h(Field, { label: "Titolo", error: "Obbligatorio" }));
    const id = attribute(markup, /aria-describedby="([^"]+)"/);
    expect(markup).toContain('aria-invalid="true"');
    expect(markup).toMatch(new RegExp(`<p id="${id}"[^>]*>Obbligatorio</p>`));
  });
});

describe("AreaBadge", () => {
  it("writes the name; the emoji is decoration", () => {
    const markup = html(
      h(AreaBadge, { name: "Studio", emoji: "📚", color: "blue" }),
    );
    expect(markup).toContain("bg-area-blue-bg text-area-blue-fg");
    expect(markup).toContain('<span aria-hidden="true">📚 </span>Studio');
  });

  it.each([null, "pink"])("is neutral with the color %j", (color) => {
    const markup = html(h(AreaBadge, { name: "Altro", emoji: null, color }));
    expect(markup).toContain(NEUTRAL_AREA_CLASS);
    expect(markup).not.toContain("bg-area-");
    expect(markup).not.toContain("aria-hidden");
  });
});

describe("TaskRow", () => {
  const row = (props: Partial<TaskRowProps> = {}) =>
    html(
      h(TaskRow, {
        id: "task-1",
        title: "Ripassare",
        href: "/task/task-1",
        done: false,
        onCheck: vi.fn(),
        ...props,
      }),
    );

  it("opens the task and offers to complete it", () => {
    const markup = row();
    expect(markup).toContain('href="/task/task-1"');
    expect(markup).toContain('aria-label="Completa: Ripassare"');
    expect(markup).toContain('name="id" value="task-1"');
    expect(markup).toContain('name="done" value="true"');
  });

  it("offers to reopen a task that is done", () => {
    const markup = row({ done: true });
    expect(markup).toContain('aria-label="Riapri: Ripassare"');
    expect(markup).toContain('name="done" value="false"');
    expect(markup).toContain("line-through");
  });

  it("has no check without an action, and keeps the room of it", () => {
    const markup = row({ onCheck: undefined });
    expect(markup).not.toContain("<form");
    expect(markup).not.toContain("<button");
    expect(markup).toContain(
      '<span aria-hidden="true" class="size-11 shrink-0">',
    );
    expect(markup).toContain('href="/task/task-1"');
  });

  it("says that a task is late, not only with the color", () => {
    expect(row({ details: "ieri", late: true })).toMatch(
      /text-danger.*In ritardo: <\/span>ieri/,
    );
    expect(row({ details: "domani" })).not.toContain("In ritardo");
  });

  it("shows the area when there is one", () => {
    const area = { name: "Studio", emoji: null, color: "blue" };
    expect(row({ area })).toContain("Studio");
    expect(row({ area: null })).not.toContain("bg-area-");
  });
});

describe("ConfirmDialog", () => {
  const markup = html(
    h(ConfirmDialog, {
      triggerLabel: "Elimina",
      title: "Eliminare il task?",
      description: "Non si può annullare.",
      confirmLabel: "Elimina il task",
      fields: { id: "task-1" },
      action: async () => ({ error: null }),
    }),
  );

  it("is a closed <dialog>, named and described by its own text", () => {
    expect(markup).not.toMatch(/<dialog[^>]* open/);
    const title = attribute(markup, /<dialog[^>]* aria-labelledby="([^"]+)"/);
    const text = attribute(markup, /<dialog[^>]* aria-describedby="([^"]+)"/);
    expect(markup).toMatch(
      new RegExp(`<h2 id="${title}"[^>]*>Eliminare il task\\?</h2>`),
    );
    expect(markup).toMatch(
      new RegExp(`<p id="${text}"[^>]*>Non si può annullare.</p>`),
    );
  });

  it("puts 'Annulla' before the button that confirms", () => {
    expect(markup.indexOf("Annulla")).toBeLessThan(
      markup.indexOf("Elimina il task"),
    );
    expect(markup).toContain('name="id" value="task-1"');
  });

  // Task 1.12: children and variant are new; the uses without them stay as they were.
  it("is danger by default: both buttons in red, nothing between text and buttons", () => {
    const buttons = markup.match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(3);
    for (const label of ["Elimina", "Elimina il task"]) {
      const button = new RegExp(`<button[^>]*>${label}</button>`).exec(
        markup,
      )?.[0];
      expect(button).toContain("text-danger");
    }
    expect(markup).not.toContain("<textarea");
  });

  it("takes more fields of the form, and a variant that is not danger", () => {
    const skip = html(
      h(
        ConfirmDialog,
        {
          triggerLabel: "Salta",
          title: "Saltare il task?",
          description: "Puoi riprenderlo.",
          confirmLabel: "Salta il task",
          fields: { id: "task-1" },
          action: async () => ({ error: null }),
          variant: "default",
        },
        h("textarea", { name: "reason" }),
      ),
    );
    expect(skip).not.toContain("text-danger");
    const form = /<form[\s\S]*<\/form>/.exec(skip)?.[0] ?? "";
    expect(form).toContain('<textarea name="reason">');
    // Between the text and the buttons, so it gets the focus before "Annulla".
    expect(form.indexOf("Puoi riprenderlo.")).toBeLessThan(
      form.indexOf("<textarea"),
    );
    expect(form.indexOf("<textarea")).toBeLessThan(form.indexOf("Annulla"));
  });
});
