import { expect, test, type Page } from "@playwright/test";
import { startOfRomeDay, toRomeDate, today } from "@/lib/core/time";
import { adminClient } from "@/tests/helpers/users";
import { signInNewUser } from "./helpers/pages";
import {
  deleteUsersByEmail,
  seedArea,
  type TestUser,
} from "./helpers/supabase";

// Task 1.5: the day in a real browser. What is shown and what is not, completing a task without
// leaving the page, and a page that follows what is done in the others.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-today-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

// A day in Rome lasts 23 to 25 hours: half a day before its start is yesterday, a day and a half
// after it is tomorrow.
const HOUR = 60 * 60 * 1000;
const fromToday = (hours: number) =>
  toRomeDate(new Date(startOfRomeDay(today()).getTime() + hours * HOUR));
const yesterday = () => fromToday(-12);
const tomorrow = () => fromToday(36);

async function seedTask(
  user: TestUser,
  task: {
    title: string;
    due_date?: string;
    area_id?: string;
    priority?: "high" | "low";
    status?: "done";
  },
) {
  const { error } = await adminClient()
    .from("tasks")
    .insert({ user_id: user.id, ...task });
  if (error) throw error;
}

async function statusOf(user: TestUser, title: string) {
  const { data, error } = await adminClient()
    .from("tasks")
    .select("status")
    .eq("user_id", user.id)
    .eq("title", title)
    .single();
  if (error) throw error;
  return data.status;
}

// By role: Next keeps the pages already visited mounted but hidden.
const tile = (page: Page, text: string) =>
  page
    .getByRole("list", { name: "Riepilogo" })
    .getByRole("listitem")
    .filter({ hasText: text });
const late = (page: Page) =>
  page.getByRole("list", { name: "Task in ritardo" });
const dueToday = (page: Page) =>
  page.getByRole("list", { name: "Task in scadenza oggi" });
const section = (page: Page, label: string) =>
  page
    .getByRole("navigation", { name: "Sezioni" })
    .getByRole("link", { name: label, exact: true });

async function expectSummary(page: Page, counts: [number, number, number]) {
  const labels = ["in ritardo", "oggi", "in Inbox"];
  for (const [index, label] of labels.entries())
    await expect(tile(page, label)).toHaveText(
      new RegExp(`^${counts[index]}\\s*${label}$`),
    );
}

for (const { name, use } of [
  {
    name: "phone",
    use: {
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    },
  },
  { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
]) {
  test.describe(name, () => {
    test.use(use);

    test("shows the day and completes a task without leaving it", async ({
      page,
    }) => {
      const user = await signIn(page, `day-${name}`);
      const studio = await seedArea(user, "Studio", "blue");
      await seedTask(user, { title: "Tessera", due_date: yesterday() });
      await seedTask(user, {
        title: "Capitolo 4",
        due_date: today(),
        priority: "low",
        area_id: studio,
      });
      await seedTask(user, {
        title: "Bolletta",
        due_date: today(),
        priority: "high",
      });
      await seedTask(user, { title: "Domani", due_date: tomorrow() });
      await seedTask(user, { title: "Senza scadenza" });
      await seedTask(user, {
        title: "Già fatto",
        due_date: today(),
        status: "done",
      });

      await page.goto("/");
      await expect(late(page).getByRole("listitem")).toHaveText([/Tessera/]);
      await expect(dueToday(page).getByRole("listitem")).toHaveText([
        /Bolletta.*priorità alta/,
        /Capitolo 4.*priorità bassa.*Studio/,
      ]);
      await expectSummary(page, [1, 2, 0]);
      for (const title of ["Domani", "Senza scadenza", "Già fatto"])
        await expect(
          page.getByRole("main").getByText(title, { exact: true }),
        ).toHaveCount(0);

      // Nothing on the page is wider than the screen.
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        ),
      ).toBeLessThanOrEqual(0);

      // The last one of its list: the section goes too.
      await page.getByRole("button", { name: "Completa: Tessera" }).click();
      await expect(late(page)).toHaveCount(0);
      await expectSummary(page, [0, 2, 0]);
      expect(new URL(page.url()).pathname).toBe("/");
      expect(await statusOf(user, "Tessera")).toBe("done");

      await page.getByRole("button", { name: "Completa: Bolletta" }).click();
      await expect(dueToday(page).getByRole("listitem")).toHaveText([
        /Capitolo 4/,
      ]);
      await page.getByRole("button", { name: "Completa: Capitolo 4" }).click();
      await expect(page.getByText("Nessuna scadenza oggi.")).toBeVisible();
      await expectSummary(page, [0, 0, 0]);
      expect(new URL(page.url()).pathname).toBe("/");

      // Not only on screen.
      await page.reload();
      await expect(page.getByText("Nessuna scadenza oggi.")).toBeVisible();
      await expectSummary(page, [0, 0, 0]);
    });

    test("follows what is done in the Inbox and in the tasks", async ({
      page,
    }) => {
      const user = await signIn(page, `follows-${name}`);
      await seedTask(user, { title: "Tessera", due_date: yesterday() });
      await page.goto("/");
      await expectSummary(page, [1, 0, 0]);

      // Captured: counted. The count leads to the Inbox.
      await tile(page, "in Inbox").getByRole("link").click();
      await expect(page).toHaveURL(/\/inbox$/);
      const capture = page.getByRole("form", { name: "Cattura" });
      for (const text of ["Comprare il latte", "Da buttare"]) {
        await capture.getByRole("textbox").fill(text);
        await capture.getByRole("button", { name: "Salva" }).click();
        await expect(
          page
            .getByRole("list", { name: "Voci da smistare" })
            .getByText(text, { exact: true }),
        ).toBeVisible();
      }
      await section(page, "Oggi").click();
      await expectSummary(page, [1, 0, 2]);

      // Sorted to a task due today, the other one discarded: no longer counted.
      await section(page, "Inbox").click();
      await page.getByRole("button", { name: "Scarta: Da buttare" }).click();
      await page.getByRole("link", { name: "Task: Comprare il latte" }).click();
      const form = page.getByRole("form");
      await form.getByLabel("Scadenza").fill(today());
      await form.getByRole("button", { name: "Crea il task" }).click();
      await expect(page).toHaveURL(/\/inbox$/);
      await section(page, "Oggi").click();
      await expectSummary(page, [1, 1, 0]);
      await expect(dueToday(page)).toContainText("Comprare il latte");

      // Completed in the list of the tasks.
      await section(page, "Task").click();
      // Oggi has the same button, until the other page takes its place.
      await expect(page).toHaveURL(/\/task$/);
      await expect(
        page.getByRole("heading", { level: 1, name: "Task" }),
      ).toBeVisible();
      const complete = page
        .getByRole("list", { name: "Elenco dei task" })
        .getByRole("button", { name: "Completa: Tessera" });
      await complete.click();
      await expect(complete).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Completa: Tessera" }),
      ).toHaveCount(0);
      await section(page, "Oggi").click();
      await expect(late(page)).toHaveCount(0);
      await expectSummary(page, [0, 1, 0]);
    });
  });
}
