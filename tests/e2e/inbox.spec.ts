import { expect, test, type Page, type Route } from "@playwright/test";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { totpCode } from "@/tests/helpers/totp";
import { adminClient } from "@/tests/helpers/users";
import {
  currentPath,
  logOut,
  loginWithPassword,
  signInNewUser,
  submitCode,
} from "./helpers/pages";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollVerifiedTotp,
  seedArea,
  type TestUser,
} from "./helpers/supabase";

// Task 1.4: an item of the Inbox from the capture to its end, and the draft of the capture, which
// must not be lost whatever happens to the network, the storage and the session.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

const newEmail = (name: string) => {
  const email = `e2e-inbox-${name}@example.invalid`;
  emails.push(email);
  return email;
};
const signIn = (page: Page, name: string): Promise<TestUser> =>
  signInNewUser(page, newEmail(name));

// What is in the database, whatever the page says.
async function itemsOf(user: TestUser) {
  const { data, error } = await adminClient()
    .from("inbox_items")
    .select("id, text, result_type")
    .eq("user_id", user.id)
    .order("created_at");
  if (error) throw error;
  return data;
}
const textsOf = async (user: TestUser) =>
  (await itemsOf(user)).map(({ text }) => text);

async function seedItem(user: TestUser, text: string) {
  const { data, error } = await adminClient()
    .from("inbox_items")
    .insert({ user_id: user.id, text })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

// Roles skip the pages Next keeps hidden, as in the tests of the tasks.
const capture = (page: Page) => page.getByRole("form", { name: "Cattura" });
const field = (page: Page) =>
  capture(page).getByLabel("Scrivi quello che hai in mente");
const saveButton = (page: Page) =>
  capture(page).getByRole("button", { name: "Salva" });
const list = (page: Page) =>
  page.getByRole("list", { name: "Voci da smistare" });
const row = (page: Page, text: string) =>
  list(page).getByRole("listitem").filter({ hasText: text });
const discarded = (page: Page) =>
  page.getByRole("list", { name: "Voci scartate" });
// After a logout that failed the menu is open, and on a wide screen it is over the first sections.
async function closeMenu(page: Page) {
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Esci" })).toBeHidden();
}
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Sezioni" })
    .getByRole("link", { name, exact: true });

const draftOf = (page: Page): Promise<{ id: string; text: string } | null> =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem("hub.inbox.draft") ?? "null"),
  );

async function captureText(page: Page, text: string) {
  await field(page).fill(text);
  await saveButton(page).click();
  await expect(row(page, text)).toBeVisible();
  await expect(field(page)).toHaveValue("");
}

// What happens to the next server actions of the Inbox page.
async function onActions(
  page: Page,
  handle: (route: Route) => Promise<unknown>,
) {
  const path = (url: URL) => url.pathname === "/inbox";
  await page.route(path, (route) =>
    route.request().method() === "POST" ? handle(route) : route.fallback(),
  );
  return () => page.unroute(path);
}

// The server does its work, but the answer does not arrive.
const loseAnswers = (page: Page) =>
  onActions(page, async (route) => {
    await route.fetch();
    await route.abort();
  });

async function saveAndFail(page: Page) {
  await saveButton(page).click();
  await expect(capture(page).getByRole("alert")).toHaveText(
    UNEXPECTED_ERROR_MESSAGE,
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

    test("capture, sort, complete", async ({ page }) => {
      const user = await signIn(page, `life-${name}`);
      await seedArea(user, "Studio", "blue");
      await section(page, "Inbox").click();
      await expect(page.getByText("Niente da smistare.")).toBeVisible();

      // Only blanks: refused, and they stay.
      await field(page).fill("   ");
      await saveButton(page).click();
      await expect(capture(page).getByText("Scrivi qualcosa.")).toBeVisible();

      await captureText(page, "Chiamare il dentista");
      await expect(capture(page).getByText("Salvata.")).toBeVisible();
      await captureText(page, "Idea: lista di film");
      await captureText(page, "Comprare una lampda");
      await expect(page.getByText("Da smistare, 3")).toBeVisible();
      // Last captured first.
      await expect(list(page).getByRole("listitem").first()).toContainText(
        "lampda",
      );

      // The text can be corrected.
      await row(page, "lampda")
        .getByRole("link", { name: /^Comprare/ })
        .click();
      const edit = page.getByRole("form", { name: "Modifica voce" });
      await edit.getByLabel("Testo").fill("Comprare una lampada");
      await edit.getByRole("button", { name: "Salva" }).click();
      await expect(edit.getByText("Salvato.")).toBeVisible();
      await page.getByRole("link", { name: "← Inbox" }).click();
      await expect(row(page, "Comprare una lampada")).toBeVisible();

      // To a task: the title is there already, the area is optional.
      await row(page, "dentista").getByRole("link", { name: /^Task/ }).click();
      const taskForm = page.getByRole("form", { name: "Smista come task" });
      await expect(taskForm.getByLabel("Titolo")).toHaveValue(
        "Chiamare il dentista",
      );
      await taskForm.getByLabel("Titolo").fill(" ");
      await taskForm.getByRole("button", { name: "Crea il task" }).click();
      await expect(taskForm.getByText("Scrivi un titolo.")).toBeVisible();
      await taskForm.getByLabel("Titolo").fill("Chiamare il dentista");
      await taskForm.getByLabel("Area").selectOption({ label: "📚 Studio" });
      await taskForm.getByLabel("Priorità").selectOption({ label: "Alta" });
      await taskForm.getByRole("button", { name: "Crea il task" }).click();
      await expect(page).toHaveURL(/\/inbox$/);
      await expect(row(page, "dentista")).toHaveCount(0);
      await expect(page.getByText("Da smistare, 2")).toBeVisible();

      // To a note, with nothing but the title.
      await row(page, "film").getByRole("link", { name: /^Nota/ }).click();
      await page.getByRole("button", { name: "Crea la nota" }).click();
      await expect(page).toHaveURL(/\/inbox$/);
      await expect(page.getByText("Da smistare, 1")).toBeVisible();

      await section(page, "Note").click();
      await expect(
        page.getByRole("listitem").filter({ hasText: "Idea: lista di film" }),
      ).toBeVisible();

      await section(page, "Task").click();
      const task = page
        .getByRole("list", { name: "Elenco dei task" })
        .getByRole("listitem")
        .filter({ hasText: "Chiamare il dentista" });
      await expect(task).toContainText("priorità alta");
      await expect(task).toContainText("Studio");
      await task.getByRole("button", { name: /^Completa/ }).click();
      await expect(page.getByText("Nessun task da completare.")).toBeVisible();

      expect(
        (await itemsOf(user)).map(({ result_type }) => result_type),
      ).toEqual(["task", "note", null]);
    });

    test("discard, restore, delete", async ({ page }) => {
      const user = await signIn(page, `trash-${name}`);
      await seedItem(user, "Vecchia idea");
      await seedItem(user, "Da tenere");
      await page.goto("/inbox");

      await row(page, "Vecchia idea")
        .getByRole("button", { name: /^Scarta/ })
        .click();
      await expect(row(page, "Vecchia idea")).toHaveCount(0);
      await expect(page.getByText("Da smistare, 1")).toBeVisible();

      await page.getByRole("link", { name: "Scartate" }).click();
      const item = discarded(page).getByRole("listitem");
      await expect(item).toHaveCount(1);
      await item.getByRole("button", { name: /^Ripristina/ }).click();
      await expect(page.getByText("Nessuna voce scartata.")).toBeVisible();
      await page.getByRole("link", { name: "← Inbox" }).click();
      await row(page, "Vecchia idea")
        .getByRole("button", { name: /^Scarta/ })
        .click();
      await expect(row(page, "Vecchia idea")).toHaveCount(0);

      await page.getByRole("link", { name: "Scartate" }).click();
      await item.getByRole("button", { name: "Elimina" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toHaveAccessibleDescription(/Vecchia idea/);
      await dialog.getByRole("button", { name: "Annulla" }).click();
      expect(await itemsOf(user)).toHaveLength(2);
      await item.getByRole("button", { name: "Elimina" }).click();
      await dialog.getByRole("button", { name: "Elimina la voce" }).click();
      await expect(page.getByText("Nessuna voce scartata.")).toBeVisible();
      await expect(dialog).toHaveCount(0);
      expect(await textsOf(user)).toEqual(["Da tenere"]);
    });
  });
}

test("an item that is not to be sorted, or does not exist", async ({
  page,
}) => {
  const user = await signIn(page, "unknown");
  const id = await seedItem(user, "Voce");
  await page.goto(`/inbox/${id}/task`);
  const form = page.getByRole("form", { name: "Smista come task" });
  await expect(form).toBeVisible();

  // Discarded elsewhere meanwhile: nothing is created, and it is said.
  const discard = { processed_at: "now", result_type: "discarded" };
  await adminClient().from("inbox_items").update(discard).eq("id", id);
  await form.getByRole("button", { name: "Crea il task" }).click();
  await expect(form.getByRole("alert")).toContainText("non è più da smistare");
  await expect(form.getByLabel("Titolo")).toHaveValue("Voce");
  const { data } = await adminClient()
    .from("tasks")
    .select()
    .eq("user_id", user.id);
  expect(data).toEqual([]);

  for (const path of [
    `/inbox/${id}`,
    `/inbox/${id}/task`,
    `/inbox/${id}/nota`,
    "/inbox/00000000-0000-4000-8000-000000000000",
    "/inbox/1/nota",
  ]) {
    await page.goto(path);
    await expect(heading(page, "Voce non trovata")).toBeVisible();
  }
});

test("a text of many lines: one line in the title, the original in sight", async ({
  page,
}) => {
  const user = await signIn(page, "lines");
  await page.goto("/inbox");
  await field(page).fill("Spesa\nlatte\npane");
  await saveButton(page).click();
  await expect(row(page, "Spesa")).toBeVisible();
  expect(await textsOf(user)).toEqual(["Spesa\nlatte\npane"]);

  await row(page, "Spesa").getByRole("link", { name: /^Nota/ }).click();
  await expect(page.getByLabel("Titolo").filter({ visible: true })).toHaveValue(
    "Spesa latte pane",
  );
  await expect(
    page.getByText("Spesa\nlatte\npane").filter({ visible: true }),
  ).toBeVisible();
});

test.describe("the draft", () => {
  test("stays when the network is missing, also after a reload, and is sent once", async ({
    page,
    context,
  }) => {
    const user = await signIn(page, "offline");
    await page.goto("/inbox");
    await field(page).fill("Scritto in treno");
    await context.setOffline(true);
    await saveAndFail(page);
    await expect(field(page)).toHaveValue("Scritto in treno");
    expect(await textsOf(user)).toEqual([]);
    const draft = await draftOf(page);

    await context.setOffline(false);
    await page.reload();
    await expect(field(page)).toHaveValue("Scritto in treno");
    expect(await draftOf(page)).toEqual(draft);

    // A double tap makes one item.
    await saveButton(page).dblclick();
    await expect(row(page, "Scritto in treno")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await draftOf(page)).toBeNull();
    expect(await itemsOf(user)).toEqual([
      { id: draft!.id, text: "Scritto in treno", result_type: null },
    ]);
  });

  test("stays when the server fails", async ({ page }) => {
    const user = await signIn(page, "failure");
    await page.goto("/inbox");
    await field(page).fill("Importante");
    const restore = await onActions(page, (route) =>
      route.fulfill({ status: 500, body: "Internal Server Error" }),
    );
    await saveAndFail(page);
    await expect(field(page)).toHaveValue("Importante");
    expect(await draftOf(page)).toMatchObject({ text: "Importante" });
    await restore();
    await saveButton(page).click();
    await expect(row(page, "Importante")).toHaveCount(1);
    expect(await textsOf(user)).toEqual(["Importante"]);
  });

  test("the answer gets lost: sending again makes no second item", async ({
    page,
  }) => {
    const user = await signIn(page, "lost-same");
    await page.goto("/inbox");
    await field(page).fill("Latte");
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    expect(await textsOf(user)).toEqual(["Latte"]);
    await restore();
    await saveButton(page).click();
    await expect(row(page, "Latte")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await textsOf(user)).toEqual(["Latte"]);
  });

  test("the answer gets lost: another text is another item, the first one untouched", async ({
    page,
  }) => {
    const user = await signIn(page, "lost-changed");
    await page.goto("/inbox");
    await field(page).fill("Latte");
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    // The answer to the second one gets lost too.
    await field(page).fill("Pane e burro");
    await saveAndFail(page);
    await saveAndFail(page);
    await restore();
    await saveButton(page).click();
    await expect(row(page, "Pane e burro")).toHaveCount(1);
    await expect(row(page, "Latte")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await textsOf(user)).toEqual(["Latte", "Pane e burro"]);
  });

  test("the answer gets lost, the item is corrected in the list: the correction stays", async ({
    page,
  }) => {
    const user = await signIn(page, "lost-corrected");
    await page.goto("/inbox");
    await field(page).fill("Late");
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    await restore();
    await adminClient()
      .from("inbox_items")
      .update({ text: "Latte" })
      .eq("user_id", user.id);
    await saveButton(page).click();
    await expect(row(page, "Latte")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await textsOf(user)).toEqual(["Latte", "Late"]);
  });

  test("the answer gets lost and the item is discarded: another text is a new item", async ({
    page,
  }) => {
    const user = await signIn(page, "lost-discarded");
    await page.goto("/inbox");
    await field(page).fill("Latte");
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    await restore();
    await adminClient()
      .from("inbox_items")
      .update({ processed_at: "now", result_type: "discarded" })
      .eq("user_id", user.id);
    await field(page).fill("Pane");
    await saveButton(page).click();
    await expect(row(page, "Pane")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(
      (await itemsOf(user)).map(({ text, result_type }) => [text, result_type]),
    ).toEqual([
      ["Latte", "discarded"],
      ["Pane", null],
    ]);
  });

  test("the answer gets lost: the list that shows the item empties the field", async ({
    page,
  }) => {
    const user = await signIn(page, "lost-list");
    await page.goto("/inbox");
    await field(page).fill("Latte");
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    await restore();
    await page.reload();
    await expect(row(page, "Latte")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await draftOf(page)).toBeNull();
    expect(await textsOf(user)).toEqual(["Latte"]);
  });

  test("what is written while saving stays, as another item", async ({
    page,
  }) => {
    const user = await signIn(page, "typing");
    await page.goto("/inbox");
    await field(page).fill("Latte");
    let answer = () => {};
    const written = new Promise<void>((resolve) => (answer = resolve));
    const restore = await onActions(page, async (route) => {
      await written;
      await route.continue();
    });
    await saveButton(page).click();
    await field(page).fill("Pane");
    answer();
    await expect(row(page, "Latte")).toBeVisible();
    await expect(saveButton(page)).toBeEnabled();
    await expect(field(page)).toHaveValue("Pane");
    await restore();
    await saveButton(page).click();
    await expect(row(page, "Pane")).toBeVisible();
    expect(await textsOf(user)).toEqual(["Latte", "Pane"]);
  });

  test("is there after moving around the app", async ({ page }) => {
    await signIn(page, "moving");
    await page.goto("/inbox");
    await field(page).fill("A metà");
    await section(page, "Task").click();
    await expect(heading(page, "Task")).toBeVisible();
    await section(page, "Inbox").click();
    await expect(field(page)).toHaveValue("A metà");
  });

  test("joins what is typed before the page is ready", async ({ page }) => {
    await signIn(page, "early");
    await page.goto("/inbox");
    await field(page).fill("Da prima");

    // The page arrives, its code waits.
    let answer = () => {};
    const ready = new Promise<void>((resolve) => (answer = resolve));
    await page.route("**/_next/static/**/*.js*", async (route) => {
      await ready;
      await route.continue();
    });
    await page.reload({ waitUntil: "commit" });
    await field(page).pressSequentially("Appena scritto");
    answer();
    await expect(field(page)).toHaveValue("Da prima\nAppena scritto");
    expect(await draftOf(page)).toMatchObject({
      text: "Da prima\nAppena scritto",
    });
  });

  test("is one for all the tabs", async ({ page, context }) => {
    const user = await signIn(page, "tabs");
    await page.goto("/inbox");
    const other = await context.newPage();
    await other.goto("/inbox");
    await field(page).fill("Latte");
    await expect(field(other)).toHaveValue("Latte");
    await field(other).fill("Latte e pane");
    await expect(field(page)).toHaveValue("Latte e pane");
    await saveButton(page).click();
    await expect(row(page, "Latte e pane")).toBeVisible();
    await expect(field(page)).toHaveValue("");
    await expect(field(other)).toHaveValue("");

    // The next one, from the other tab, is another item.
    await field(other).fill("Uova");
    await saveButton(other).click();
    await expect(row(other, "Uova")).toBeVisible();
    expect(await textsOf(user)).toEqual(["Latte e pane", "Uova"]);
  });

  test("survives a session that ended", async ({ page, context }) => {
    const user = await createTestUser(newEmail("expired"));
    const secret = await enrollVerifiedTotp(user);
    await loginWithPassword(page, user);
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/inbox");
    await field(page).fill("Non perdermi");
    await context.clearCookies();
    // proxy.ts answers before the action does: for the form it is a failure like the others.
    await saveAndFail(page);
    await page.reload();
    await expect(page).toHaveURL(/\/login/);
    expect(await draftOf(page)).toMatchObject({ text: "Non perdermi" });

    await loginWithPassword(page, user);
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/inbox");
    await expect(field(page)).toHaveValue("Non perdermi");
    await saveButton(page).click();
    await expect(row(page, "Non perdermi")).toBeVisible();
  });

  test("goes away at logout, not if the logout does not arrive", async ({
    page,
    context,
  }) => {
    const user = await createTestUser(newEmail("logout"));
    const secret = await enrollVerifiedTotp(user);
    await loginWithPassword(page, user);
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/inbox");
    await field(page).fill("Segreto");
    const other = await context.newPage();
    await other.goto("/inbox");
    await expect(field(other)).toHaveValue("Segreto");

    await context.setOffline(true);
    await logOut(page);
    await expect(page.getByText("Uscita non riuscita.")).toBeVisible();
    await expect(field(page)).toHaveValue("Segreto");
    expect(await draftOf(page)).toMatchObject({ text: "Segreto" });

    await context.setOffline(false);
    await closeMenu(page);
    // From another page: the Inbox is mounted, hidden.
    await section(page, "Task").click();
    await expect(heading(page, "Task")).toBeVisible();
    await logOut(page);
    await expect(page).toHaveURL(/\/login$/);
    expect(await draftOf(page)).toBeNull();
    await expect(field(other)).toHaveValue("");

    // In the same page, without a reload: nothing comes back.
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Accedi" }).click();
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await section(page, "Inbox").click();
    await expect(heading(page, "Inbox")).toBeVisible();
    await expect(field(page)).toHaveValue("");
    expect(await draftOf(page)).toBeNull();
    expect(await textsOf(user)).toEqual([]);
  });
});

test.describe("without a storage", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() =>
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      }),
    );
  });

  test("the field works, keeps the text on a failure and around the app", async ({
    page,
    context,
  }) => {
    const user = await signIn(page, "blocked");
    await section(page, "Inbox").click();
    await field(page).fill("Scritto in treno");
    await context.setOffline(true);
    await saveAndFail(page);
    await expect(field(page)).toHaveValue("Scritto in treno");
    await logOut(page);
    await expect(page.getByText("Uscita non riuscita.")).toBeVisible();
    await expect(field(page)).toHaveValue("Scritto in treno");
    await context.setOffline(false);
    await closeMenu(page);

    await section(page, "Task").click();
    await expect(heading(page, "Task")).toBeVisible();
    await section(page, "Inbox").click();
    await expect(field(page)).toHaveValue("Scritto in treno");

    // The same id too: an answer that gets lost makes no second item.
    const restore = await loseAnswers(page);
    await saveAndFail(page);
    await restore();
    await saveButton(page).click();
    await expect(row(page, "Scritto in treno")).toHaveCount(1);
    await expect(field(page)).toHaveValue("");
    expect(await textsOf(user)).toEqual(["Scritto in treno"]);
  });

  test("the draft in memory goes away at logout", async ({ page }) => {
    const user = await createTestUser(newEmail("blocked-logout"));
    const secret = await enrollVerifiedTotp(user);
    await loginWithPassword(page, user);
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await section(page, "Inbox").click();
    await field(page).fill("Segreto");
    await logOut(page);
    await expect(page).toHaveURL(/\/login$/);

    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill(user.password);
    await page.getByRole("button", { name: "Accedi" }).click();
    await submitCode(page, totpCode(secret), "Verifica");
    await expect(page).toHaveURL(/\/$/);
    await section(page, "Inbox").click();
    await expect(heading(page, "Inbox")).toBeVisible();
    await expect(field(page)).toHaveValue("");
  });
});

test("a list row whose request does not arrive: the draft is still there", async ({
  page,
  context,
}) => {
  const user = await signIn(page, "row-offline");
  await seedItem(user, "Voce");
  await page.goto("/inbox");
  await field(page).fill("Bozza");
  await context.setOffline(true);
  await row(page, "Voce")
    .getByRole("button", { name: /^Scarta/ })
    .click();
  await expect(
    page.getByRole("main").getByText(UNEXPECTED_ERROR_MESSAGE),
  ).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Riprova" }).click();
  await expect(row(page, "Voce")).toBeVisible();
  await expect(field(page)).toHaveValue("Bozza");
  expect(currentPath(page)).toBe("/inbox");
});

test("long texts at 320 px: the page does not scroll sideways", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const user = await signIn(page, "wide");
  const word = "Parolasenzaspazi".repeat(8);
  const id = await seedItem(user, `${word}\n${word}`);
  for (const path of ["/inbox", `/inbox/${id}`, `/inbox/${id}/task`]) {
    await page.goto(path);
    await expect(
      page.getByText(word).filter({ visible: true }).first(),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  }
});
