import { createElement as h } from "react";
import { prerender } from "react-dom/static";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "@/lib/modules/organizzazione/tasks/values";
import {
  VERIFIED_TOTP,
  claimsAnswer,
  factorsAnswer,
  fakeRedirect,
  fakeSupabaseAuth,
} from "@/tests/helpers/next-mocks";

// Task 1.5: what Oggi shows, as the server sends it. The real clock function and the real
// requireAal2(), over a fake auth client and fake repositories (the queries are in tests/db).

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn(fakeRedirect),
  RedirectType: { push: "push", replace: "replace" },
}));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));
const listTasks = vi.fn();
const countPendingItems = vi.fn();
const listAreas = vi.fn();
vi.mock("@/lib/modules/organizzazione/tasks/repository", () => ({ listTasks }));
vi.mock("@/lib/modules/organizzazione/inbox/repository", () => ({
  countPendingItems,
}));
vi.mock("@/lib/core/areas", () => ({ listAreas }));

const { redirect } = await import("next/navigation");
const { default: OggiPage } = await import("@/app/(organizzazione)/page");

const AREA = {
  id: "area-1",
  name: "Studio",
  emoji: "📚",
  color: "blue",
  archived: true,
};
const task = (title: string, fields: Partial<Task> = {}): Task => ({
  id: title,
  title,
  notes: null,
  status: "todo",
  priority: null,
  due_date: null,
  area_id: null,
  skip_reason: null,
  updated_at: "2026-12-01T08:00:00Z",
  ...fields,
});

// The whole page, with what is inside <Suspense>.
async function render(): Promise<string> {
  const { prelude } = await prerender(h(OggiPage), { onError: () => {} });
  return (
    (await new Response(prelude).text())
      // Only the markup: not the separators React puts between two texts.
      .replaceAll("<!-- -->", "")
  );
}

// The text of a list, or null if it is not there.
function list(html: string, label: string): string | null {
  const content = new RegExp(
    `<ul aria-label="${label}"[^>]*>(.*?)</ul>`,
    "s",
  ).exec(html)?.[1];
  if (content === undefined) return null;
  return content
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const LATE = "Task in ritardo";
const TODAY = "Task in scadenza oggi";
const SUMMARY = "Riepilogo";

beforeEach(() => {
  vi.resetAllMocks();
  // Only the clock: rendering needs the real timers. 10 in the morning of 1 December, in Rome.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-01T09:00:00Z") });
  auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
  listTasks.mockResolvedValue([]);
  listAreas.mockResolvedValue([AREA]);
  countPendingItems.mockResolvedValue(0);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("the day", () => {
  // As on Vercel, and on servers on the other side of the date line.
  it.each(["UTC", "Europe/Rome", "Pacific/Kiritimati", "Pacific/Pago_Pago"])(
    "changes at midnight in Rome with a server in %s",
    async (zone) => {
      vi.stubEnv("TZ", zone);
      // The zone of this process has really changed.
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
      listTasks.mockResolvedValue([
        task("Bolletta", { due_date: "2026-12-31" }),
      ]);

      vi.setSystemTime("2026-12-31T22:59:59.999Z");
      let html = await render();
      expect(listTasks).toHaveBeenLastCalledWith({ dueBy: "2026-12-31" });
      expect(html).toContain('dateTime="2026-12-31">giovedì 31 dicembre 2026');
      expect(list(html, TODAY)).toBe("Bolletta");
      expect(list(html, LATE)).toBeNull();

      vi.setSystemTime("2026-12-31T23:00:00.000Z");
      html = await render();
      expect(listTasks).toHaveBeenLastCalledWith({ dueBy: "2027-01-01" });
      expect(html).toContain('dateTime="2027-01-01">venerdì 1 gennaio 2027');
      expect(list(html, TODAY)).toBeNull();
      expect(list(html, LATE)).toContain("Bolletta");
    },
  );

  it("is one for the whole request, even across midnight", async () => {
    vi.setSystemTime("2026-12-31T22:59:59.999Z");
    listTasks.mockImplementation(async () => {
      vi.setSystemTime("2026-12-31T23:00:00.500Z");
      return [task("Bolletta", { due_date: "2026-12-31" })];
    });
    const html = await render();
    expect(html).toContain('dateTime="2026-12-31">giovedì 31 dicembre 2026');
    expect(list(html, LATE)).toBeNull();
    expect(list(html, TODAY)).toBe("Bolletta");
  });
});

describe("the lists", () => {
  it("separate what is late from what is due today, in the order they came", async () => {
    listTasks.mockResolvedValue([
      task("Tessera", { due_date: "2026-11-29", priority: "high" }),
      task("Bolletta", { due_date: "2026-11-30", status: "in_progress" }),
      task("Capitolo 4", {
        due_date: "2026-12-01",
        priority: "medium",
        area_id: AREA.id,
      }),
      task("Spesa", { due_date: "2026-12-01" }),
    ]);
    countPendingItems.mockResolvedValue(3);
    const html = await render();

    expect(list(html, LATE)).toBe(
      "Tessera In ritardo: dom 29 nov, priorità alta Bolletta In ritardo: lun 30 nov, in corso",
    );
    // No "oggi" on each row: the title of the section says it. An archived area is still shown.
    expect(list(html, TODAY)).toBe("Capitolo 4 priorità media 📚 Studio Spesa");
    expect(list(html, SUMMARY)).toBe("2 in ritardo 2 oggi 3 in Inbox");
  });

  it("let complete each task: its id, and done", async () => {
    listTasks.mockResolvedValue([task("Spesa", { due_date: "2026-12-01" })]);
    const html = await render();
    expect(html).toContain('aria-label="Completa: Spesa"');
    expect(html).toMatch(/<input type="hidden" name="id" value="Spesa"\/>/);
    expect(html).toMatch(/<input type="hidden" name="done" value="true"\/>/);
    expect(html).toContain('href="/task/Spesa"');
  });

  it("lead to the Inbox from its count", async () => {
    countPendingItems.mockResolvedValue(12);
    expect(await render()).toMatch(
      /<a [^>]*href="\/inbox"[^>]*><strong[^>]*>12</,
    );
  });
});

describe("nothing to show", () => {
  it("says so: no late section, no due dates, zeros", async () => {
    const html = await render();
    expect(html).not.toContain('<h2 class="text-sm font-semibold text-danger"');
    expect(list(html, LATE)).toBeNull();
    expect(list(html, TODAY)).toBeNull();
    expect(html).toContain("Nessuna scadenza oggi.");
    expect(list(html, SUMMARY)).toBe("0 in ritardo 0 oggi 0 in Inbox");
    expect(html).not.toContain("text-danger");
  });

  it("only late tasks: the message about today stays", async () => {
    listTasks.mockResolvedValue([task("Tessera", { due_date: "2026-11-30" })]);
    const html = await render();
    expect(list(html, LATE)).toContain("Tessera");
    expect(html).toContain("Nessuna scadenza oggi.");
    expect(list(html, SUMMARY)).toBe("1 in ritardo 0 oggi 0 in Inbox");
  });
});

describe("access", () => {
  it("aal1: to the code, and nothing is read", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    vi.mocked(redirect).mockImplementation(fakeRedirect);
    await render().catch(() => {});
    expect(redirect).toHaveBeenCalledWith("/mfa/verify");
    for (const read of [listTasks, listAreas, countPendingItems])
      expect(read).not.toHaveBeenCalled();
  });
});
