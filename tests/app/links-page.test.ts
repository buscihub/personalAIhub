import { createElement as h } from "react";
import { renderToReadableStream } from "react-dom/server";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RedirectCalled,
  VERIFIED_TOTP,
  claimsAnswer,
  factorsAnswer,
  fakeRedirect,
  fakeSupabaseAuth,
} from "@/tests/helpers/next-mocks";

// Task 1.6: the page "Collegamenti" as the server sends it, with the real requireAal2() over a fake
// auth client. The addresses are invented and stubbed: they never come from .env.local.

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));
const notionLinks = vi.hoisted(() => vi.fn());
vi.mock("@/lib/core/notion-links", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("@/lib/core/notion-links")>();
  // The real one, but it can be seen if it was called.
  return {
    ...original,
    notionLinks: notionLinks.mockImplementation(original.notionLinks),
  };
});

const { default: LinksPage } =
  await import("@/app/(organizzazione)/collegamenti/page");

const TRAINING = "https://example.invalid/allenamento";
const NUTRITION = "https://example.invalid/alimentazione";

const textOf = (prelude: ReadableStream) => new Response(prelude).text();

// The whole page, with what is inside <Suspense>, and what its components threw.
async function render() {
  const errors: unknown[] = [];
  const { prelude } = await prerender(h(LinksPage), {
    onError: (error) => void errors.push(error),
  });
  return { html: await textOf(prelude), errors };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NOTION_TRAINING_URL", TRAINING);
  vi.stubEnv("NOTION_NUTRITION_URL", NUTRITION);
  auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
});

afterEach(() => vi.unstubAllEnvs());

const row = (html: string, label: string) =>
  new RegExp(`<li[^>]*>(?:(?!</li>).)*${label}.*?</li>`, "s").exec(html)?.[0] ??
  "";

describe("the links", () => {
  it.each([
    ["Allenamento", TRAINING],
    ["Programmi alimentari", NUTRITION],
  ])(
    "%s opens its page, in a new tab, with no handle on this one",
    async (label, url) => {
      const { html, errors } = await render();
      expect(errors).toEqual([]);
      const link = /<a [^>]*>/.exec(row(html, label))?.[0];
      expect(link).toContain(`href="${url}"`);
      expect(link).toContain('target="_blank"');
      expect(link).toContain('rel="noopener noreferrer"');
      expect(html).not.toContain("Non configurato");
    },
  );

  it.each([undefined, "", "http://example.invalid/x", "javascript:alert(1)"])(
    "with %j there is no link: the page says it, and the other one works",
    async (value) => {
      vi.stubEnv("NOTION_TRAINING_URL", value);
      const { html } = await render();
      expect(row(html, "Allenamento")).toContain("Non configurato");
      expect(row(html, "Allenamento")).not.toContain("<a");
      if (value) expect(html).not.toContain(value);
      expect(row(html, "Programmi alimentari")).toContain(NUTRITION);
    },
  );
});

describe("the addresses", () => {
  const expectNone = (html: string) => {
    expect(html).not.toContain("example.invalid");
    expect(notionLinks).not.toHaveBeenCalled();
  };

  it("are not in the static shell: the session has not answered yet", async () => {
    auth.getClaims.mockReturnValue(new Promise(() => {}));
    // Ready when all that is outside <Suspense> is: that is the shell. The rest never comes.
    const stop = new AbortController();
    const stream = await renderToReadableStream(h(LinksPage), {
      signal: stop.signal,
      onError: () => {},
    });
    await vi.waitFor(() => expect(auth.getClaims).toHaveBeenCalled());
    stop.abort();
    const html = await textOf(stream);
    expect(html).toContain("Collegamenti</h1>");
    expect(html).toContain("Caricamento…");
    expectNone(html);
  });

  it("are not read with the password only: to the code, and back here", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    const { html, errors } = await render();
    expect(errors).toEqual([
      new RedirectCalled("/mfa/verify?next=%2Fcollegamenti"),
    ]);
    expectNone(html);
  });

  it("are not read without a session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    const { html, errors } = await render();
    expect(errors).toEqual([new RedirectCalled("/login")]);
    expectNone(html);
  });
});
