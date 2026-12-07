import { describe, expect, it } from "vitest";
import {
  MORE_PAGES,
  NAV_SECTIONS,
  isActiveSection,
} from "@/components/nav/sections";

describe("NAV_SECTIONS", () => {
  it("lists the six sections of the Organizzazione module, in order", () => {
    expect(NAV_SECTIONS.map(({ href, label }) => [href, label])).toEqual([
      ["/", "Oggi"],
      ["/inbox", "Inbox"],
      ["/task", "Task"],
      ["/note", "Note"],
      ["/calendario", "Calendario"],
      ["/revisioni", "Revisioni"],
    ]);
  });
});

describe("MORE_PAGES", () => {
  it("lists the pages of the menu, none of them in the bar", () => {
    expect(MORE_PAGES).toEqual([
      { href: "/collegamenti", label: "Collegamenti" },
      { href: "/aree", label: "Aree" },
    ]);
    for (const { href } of MORE_PAGES)
      expect(NAV_SECTIONS.filter((s) => isActiveSection(s.href, href))).toEqual(
        [],
      );
  });
});

describe("isActiveSection", () => {
  it("lights the home page only on itself", () => {
    expect(isActiveSection("/", "/")).toBe(true);
    expect(isActiveSection("/", "/inbox")).toBe(false);
  });

  it("lights a section on its page and on the pages below it", () => {
    expect(isActiveSection("/task", "/task")).toBe(true);
    expect(isActiveSection("/task", "/task/123")).toBe(true);
  });

  it("works on whole segments", () => {
    expect(isActiveSection("/task", "/tasks")).toBe(false);
    expect(isActiveSection("/note", "/notebook")).toBe(false);
    expect(isActiveSection("/inbox", "/")).toBe(false);
  });

  it("lights exactly one section on each section page", () => {
    for (const { href } of NAV_SECTIONS) {
      const active = NAV_SECTIONS.filter((section) =>
        isActiveSection(section.href, href),
      );
      expect(active.map((section) => section.href)).toEqual([href]);
    }
  });
});
