import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Markdown } from "@/components/ui/markdown";

// Task 1.3: Markdown becomes formatted text, and nothing in it becomes code.

const html = (text: string) =>
  renderToStaticMarkup(h(Markdown, null, text))
    .replace(/^<div class="markdown">/, "")
    .replace(/<\/div>$/, "");

// The tags and attributes that are really there: escaped text does not count.
const elements = (markup: string) => markup.match(/<[a-z][^>]*>/g) ?? [];

describe("formatting", () => {
  it("formats the basics", () => {
    expect(html("Uno **due** *tre* `quattro`")).toBe(
      "<p>Uno <strong>due</strong> <em>tre</em> <code>quattro</code></p>",
    );
  });

  it("starts the headings below the title of the page", () => {
    const markup = html("# A\n\n## B\n\n###### C");
    expect(markup).toContain("<h2>A</h2>");
    expect(markup).toContain("<h3>B</h3>");
    expect(markup).not.toContain("<h1");
  });

  it("formats the GFM extensions", () => {
    expect(html("~~via~~")).toContain("<del>via</del>");
    expect(html("- [x] fatto\n- [ ] da fare")).toMatch(
      /<input type="checkbox" disabled="" checked=""\/> fatto/,
    );
    const table = html("| a | b |\n|---|---|\n| 1 | 2 |");
    expect(table).toMatch(/<div role="region"[^>]*tabindex="0"/);
    expect(table).toContain("<td>1</td>");
  });

  it("gives the footnotes Italian labels, and ids of their own", () => {
    const text = "Testo[^1]\n\n[^1]: Nota";
    const markup = renderToStaticMarkup(
      h("div", null, h(Markdown, null, text), h(Markdown, null, text)),
    );
    expect(markup).toContain("Note a piè di pagina");
    const targets = [...markup.matchAll(/<li id="([^"]+)"/g)].map(
      ([, id]) => id,
    );
    expect(new Set(targets).size).toBe(2);
    for (const id of targets) expect(markup).toContain(`href="#${id}"`);
    // They stay in the page.
    expect(markup).not.toContain("_blank");
  });
});

describe("raw HTML", () => {
  it.each([
    "<script>alert(1)</script>",
    "<img src=x onerror=alert(1)>",
    '<a href="javascript:alert(1)">x</a>',
    '<iframe src="https://example.com"></iframe>',
    "<style>body{display:none}</style>",
    "<form action=https://example.com><input name=password></form>",
    "<svg/onload=alert(1)>",
    "testo <b onclick=alert(1)>x</b>",
    "<details open ontoggle=alert(1)>",
    "<!-- --><script>alert(1)</script>",
  ])("stays text: %s", (text) => {
    const markup = html(text);
    expect(elements(markup).filter((tag) => tag !== "<p>")).toEqual([]);
    // Shown, not swallowed.
    expect(markup).toContain("&lt;");
  });
});

describe("links", () => {
  it.each([
    ["[x](https://example.com)", "https://example.com"],
    ["<https://example.com>", "https://example.com"],
    ["https://example.com", "https://example.com"],
    ["www.example.com", "http://www.example.com"],
    ["[x][1]\n\n[1]: https://example.com", "https://example.com"],
    ["[x](//example.com)", "//example.com"],
    ["[x](mailto:a@example.com)", "mailto:a@example.com"],
  ])("open outside of the app: %j", (text, href) => {
    expect(elements(html(text))).toEqual([
      "<p>",
      `<a href="${href}" target="_blank" rel="noopener noreferrer">`,
    ]);
  });

  it.each([
    "[x](javascript:alert(1))",
    "[x](JaVaScRiPt:alert(1))",
    "[x](javascript&#58;alert(1))",
    "[x](&#x6A;avascript:alert(1))",
    "[x](<java\tscript:alert(1)>)",
    "[x](<&#1;javascript:alert(1)>)",
    "[x](vbscript:msgbox(1))",
    "[x](data:text/html;base64,PHNjcmlwdD4=)",
    "[x](file:///etc/passwd)",
    "[x][1]\n\n[1]: javascript:alert(1)",
    "<javascript:alert(1)>",
    "![x](javascript:alert(1))",
    "![x](data:image/svg+xml,<svg/onload=alert(1)>)",
  ])("without a safe address are plain text: %j", (text) => {
    const markup = html(text);
    expect(elements(markup)).toEqual(["<p>"]);
    expect(markup).not.toBe("<p></p>");
  });

  it("escapes what could close the attribute", () => {
    const markup = html('[x](https://example.com/"onclick="alert(1))');
    expect(elements(markup)).toHaveLength(2);
    expect(markup).not.toMatch(/ onclick=/);
  });
});

describe("images", () => {
  it("are links: reading a note calls no other server", () => {
    const markup = html("![gatto](https://example.com/a.png)");
    expect(markup).not.toContain("<img");
    expect(markup).toContain('href="https://example.com/a.png"');
    expect(markup).toContain(">gatto</a>");
    expect(html("![](https://example.com/a.png)")).toContain(
      ">https://example.com/a.png</a>",
    );
  });

  it("inside a link leave their description", () => {
    const markup = html(
      "[![stato](https://example.com/a.svg) *qui*](https://example.com)",
    );
    expect(elements(markup).filter((tag) => tag.startsWith("<a"))).toHaveLength(
      1,
    );
    expect(markup).toContain(">stato qui</a>");
  });
});
