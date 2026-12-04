import { afterEach, describe, expect, it, vi } from "vitest";
import { httpsUrl, notionLinks } from "@/lib/core/notion-links";

// Task 1.6. Invented addresses only.

afterEach(() => vi.unstubAllEnvs());

describe("httpsUrl", () => {
  it.each([
    ["https://example.invalid/page", "https://example.invalid/page"],
    [
      "HTTPS://EXAMPLE.invalid/Page?v=1#a",
      "https://example.invalid/Page?v=1#a",
    ],
    // What a copy and paste leaves around it.
    ["  https://example.invalid/page\n", "https://example.invalid/page"],
  ])("accepts %j", (value, url) => {
    expect(httpsUrl(value)).toBe(url);
  });

  it.each([
    undefined,
    "",
    "   ",
    "https://",
    "example.invalid/page",
    "/page",
    "//example.invalid/page",
    "http://example.invalid/page",
    "javascript:alert(1)",
    " javascript://example.invalid/%0aalert(1)",
    "data:text/html,https://example.invalid",
    "notion://example.invalid/page",
    // Quotes written by mistake in the value of the variable.
    '"https://example.invalid/page"',
    "https://exa mple.invalid",
  ])("refuses %j", (value) => {
    expect(httpsUrl(value)).toBeNull();
  });
});

describe("notionLinks", () => {
  it("gives each page its own variable, read at the moment", () => {
    vi.stubEnv("NOTION_TRAINING_URL", "https://example.invalid/t");
    vi.stubEnv("NOTION_NUTRITION_URL", "https://example.invalid/n");
    expect(notionLinks()).toEqual([
      { label: "Allenamento", url: "https://example.invalid/t" },
      { label: "Programmi alimentari", url: "https://example.invalid/n" },
    ]);
  });

  it("keeps a page whose address is missing or not valid", () => {
    vi.stubEnv("NOTION_TRAINING_URL", undefined);
    vi.stubEnv("NOTION_NUTRITION_URL", "http://example.invalid/n");
    expect(notionLinks()).toEqual([
      { label: "Allenamento", url: null },
      { label: "Programmi alimentari", url: null },
    ]);
  });
});
