import { expect, test, type Locator, type Page } from "@playwright/test";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { adminClient } from "@/tests/helpers/users";
import { currentPath, signInNewUser } from "./helpers/pages";
import {
  deleteUsersByEmail,
  seedArea,
  type TestUser,
} from "./helpers/supabase";

// Task 1.2: a task from birth to deletion in a real browser, the filters in the URL, and the
// confirmation dialog (focus, Esc, error, success: what ui.test.ts cannot see).

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-tasks-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

async function seedTask(
  user: TestUser,
  task: { title: string; area_id?: string; priority?: "high" | "low" },
) {
  const { data, error } = await adminClient()
    .from("tasks")
    .insert({ user_id: user.id, ...task })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function deleteSeeded(id: string) {
  const { error } = await adminClient().from("tasks").delete().eq("id", id);
  if (error) throw error;
}

// Next keeps the pages already visited mounted but hidden (React <Activity>): roles skip what is
// hidden, labels and texts do not, so those are looked for inside a role.
const list = (page: Page) =>
  page.getByRole("list", { name: "Elenco dei task" });
const row = (page: Page, title: string) =>
  list(page).getByRole("listitem").filter({ hasText: title });
const newForm = (page: Page) => page.getByRole("form", { name: "Nuovo task" });
const editForm = (page: Page) =>
  page.getByRole("form", { name: "Modifica task" });

async function addTask(page: Page, title: string) {
  await newForm(page).getByLabel("Nuovo task").fill(title);
  await newForm(page).getByRole("button", { name: "Aggiungi" }).click();
  await expect(
    newForm(page).getByRole("status").filter({ hasText: title }),
  ).toBeVisible();
}

async function save(page: Page) {
  await editForm(page).getByRole("button", { name: "Salva" }).click();
  await expect(editForm(page).getByText("Salvato.")).toBeVisible();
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

    test("create, edit, complete, reopen, delete", async ({ page }) => {
      const user = await signIn(page, `life-${name}`);
      await seedArea(user, "Studio", "blue");
      await page.goto("/task");
      await expect(page.getByText("Nessun task da completare.")).toBeVisible();

      // Only blanks: refused by the server, and what was written stays.
      const title = newForm(page).getByLabel("Nuovo task");
      await title.fill("   ");
      await newForm(page).getByRole("button", { name: "Aggiungi" }).click();
      await expect(newForm(page).getByText("Scrivi un titolo.")).toBeVisible();
      await expect(title).toHaveValue("   ");

      await addTask(page, "Ripassare il capitolo 3");
      await expect(title).toHaveValue("");

      await row(page, "Ripassare").getByRole("link").click();
      await expect(page).toHaveURL(/\/task\/[0-9a-f-]{36}$/);
      const taskUrl = page.url();
      // A page below /task: its section stays lit.
      await expect(
        page
          .getByRole("navigation", { name: "Sezioni" })
          .locator('[aria-current="page"]'),
      ).toHaveText(["Task"]);

      const form = editForm(page);
      await form.getByLabel("Titolo").fill("Ripassare il capitolo 4");
      await form.getByLabel("Stato").selectOption({ label: "In corso" });
      await form.getByLabel("Area").selectOption({ label: "📚 Studio" });
      await form.getByLabel("Priorità").selectOption({ label: "Alta" });
      await form.getByLabel("Scadenza").fill("2020-01-31");
      await form.getByLabel("Note").fill("Pagine 10-20\nEsercizi");
      await save(page);
      await page.reload();
      await expect(form.getByLabel("Titolo")).toHaveValue(
        "Ripassare il capitolo 4",
      );
      await expect(form.getByLabel("Stato")).toHaveValue("in_progress");
      await expect(form.getByLabel("Priorità")).toHaveValue("high");
      await expect(form.getByLabel("Scadenza")).toHaveValue("2020-01-31");
      await expect(form.getByLabel("Note")).toHaveValue(
        "Pagine 10-20\nEsercizi",
      );

      await page.getByRole("link", { name: "Tutti i task" }).click();
      const edited = row(page, "Ripassare il capitolo 4");
      await expect(edited).toContainText(
        "In ritardo: ven 31 gen 2020, priorità alta, in corso",
      );
      await expect(edited).toContainText("Studio");

      // Completed: out of the list, unless asked for. Reopening it there takes it out of the
      // completed ones.
      await edited.getByRole("button", { name: /^Completa/ }).click();
      await expect(page.getByText("Nessun task da completare.")).toBeVisible();
      await page.goto("/task?stato=done");
      await row(page, "Ripassare")
        .getByRole("button", { name: /^Riapri/ })
        .click();
      await expect(
        page.getByText("Nessun task con questi filtri."),
      ).toBeVisible();

      await page.goto(taskUrl);
      await expect(form.getByLabel("Stato")).toHaveValue("todo");
      await page.getByRole("button", { name: "Elimina" }).click();
      await page.getByRole("button", { name: "Elimina il task" }).click();
      await expect(page).toHaveURL(/\/task$/);
      await expect(page.getByText("Nessun task da completare.")).toBeVisible();

      await page.goto(taskUrl);
      await expect(
        page.getByRole("heading", { name: "Task non trovato" }),
      ).toBeVisible();
    });
  });
}

test("a task that does not exist, or with an id that is not one", async ({
  page,
}) => {
  await signIn(page, "unknown");
  for (const id of ["00000000-0000-4000-8000-000000000000", "1"]) {
    await page.goto(`/task/${id}`);
    await expect(
      page.getByRole("heading", { name: "Task non trovato" }),
    ).toBeVisible();
  }
  await page.getByRole("link", { name: "Tutti i task" }).click();
  await expect(page).toHaveURL(/\/task$/);
});

test("filters: in the URL, with 'without area', and kept by the back button", async ({
  page,
}) => {
  const user = await signIn(page, "filters");
  const studio = await seedArea(user, "Studio", "blue");
  await seedTask(user, { title: "Esame", area_id: studio, priority: "high" });
  await seedTask(user, { title: "Lettura", area_id: studio, priority: "low" });
  await seedTask(user, { title: "Bolletta", priority: "high" });

  await page.goto("/task");
  await expect(list(page).getByRole("listitem")).toHaveCount(3);

  const filter = async (label: string, option: string) => {
    if (!(await page.getByRole("button", { name: "Applica" }).isVisible()))
      await page.getByText("Filtri").filter({ visible: true }).click();
    await page
      .getByLabel(label)
      .filter({ visible: true })
      .selectOption({ label: option });
    await page.getByRole("button", { name: "Applica" }).click();
  };

  await filter("Filtra per area", "Senza area");
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(row(page, "Bolletta")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("area")).toBe("none");

  await filter("Filtra per area", "📚 Studio");
  await expect(row(page, "Bolletta")).toHaveCount(0);
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await filter("Filtra per priorità", "Alta");
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(row(page, "Esame")).toBeVisible();
  await page.reload();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await expect(
    page.getByText("Filtri: Studio, priorità alta").filter({ visible: true }),
  ).toBeVisible();

  // The new task takes the area one is looking at.
  await page.goto(`/task?area=${studio}`);
  await addTask(page, "Appunti");
  await expect(row(page, "Appunti")).toContainText("Studio");

  await row(page, "Appunti").getByRole("link").click();
  await expect(editForm(page)).toBeVisible();
  await page.goBack();
  expect(currentPath(page)).toBe(`/task?area=${studio}`);
  await expect(list(page).getByRole("listitem")).toHaveCount(3);

  await page.getByRole("link", { name: "Togli i filtri" }).click();
  await expect(page).toHaveURL(/\/task$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(4);
});

test("a page already visited does not bring back an old state", async ({
  page,
}) => {
  const user = await signIn(page, "stale");
  await seedTask(user, { title: "Esame" });
  await seedTask(user, { title: "Lettura" });
  await page.goto("/task");
  await row(page, "Esame").getByRole("link").click();
  await expect(editForm(page).getByLabel("Stato")).toHaveValue("todo");
  const taskPath = currentPath(page);

  await page.getByRole("link", { name: "Tutti i task" }).click();
  await row(page, "Esame")
    .getByRole("button", { name: /^Completa/ })
    .click();
  await expect(row(page, "Esame")).toHaveCount(0);

  // Back to the form left hidden: it starts again from what is saved, so saving the title does
  // not reopen the task.
  await page.goBack();
  expect(currentPath(page)).toBe(taskPath);
  await expect(editForm(page).getByLabel("Stato")).toHaveValue("done");
  await editForm(page).getByLabel("Titolo").fill("Esame di gennaio");
  await save(page);

  // The other way round: the list left behind shows what was changed in the page of the task.
  await page.getByRole("link", { name: "Tutti i task" }).click();
  await row(page, "Lettura").getByRole("link").click();
  await editForm(page).getByLabel("Titolo").fill("Lettura lunga");
  await save(page);
  await page.goBack();
  await expect(row(page, "Lettura lunga")).toBeVisible();
});

test("a form keeps what was written when the save does not arrive", async ({
  page,
  context,
}) => {
  const user = await signIn(page, "offline");
  const id = await seedTask(user, { title: "Esame" });
  await page.goto("/task");
  await expect(row(page, "Esame")).toBeVisible();
  const title = newForm(page).getByLabel("Nuovo task");
  await title.fill("Scritto in treno");
  await context.setOffline(true);
  await newForm(page).getByRole("button", { name: "Aggiungi" }).click();
  await expect(newForm(page).getByText(UNEXPECTED_ERROR_MESSAGE)).toBeVisible();
  await expect(title).toHaveValue("Scritto in treno");
  await context.setOffline(false);
  // A double tap adds one task.
  await newForm(page).getByRole("button", { name: "Aggiungi" }).dblclick();
  await expect(row(page, "Scritto in treno")).toHaveCount(1);
  await page.reload();
  await expect(row(page, "Scritto in treno")).toHaveCount(1);

  // The check of a row has nothing to keep: the page gives way to a message, and comes back.
  await context.setOffline(true);
  await row(page, "Esame").getByRole("button").click();
  await expect(
    page.getByRole("main").getByText(UNEXPECTED_ERROR_MESSAGE),
  ).toBeVisible();
  await context.setOffline(false);
  await page.getByRole("button", { name: "Riprova" }).click();
  await expect(row(page, "Esame")).toBeVisible();

  await page.goto(`/task/${id}`);
  const form = editForm(page);
  await form.getByLabel("Titolo").fill("Esame di gennaio");
  await form.getByLabel("Stato").selectOption("in_progress");
  await context.setOffline(true);
  await form.getByRole("button", { name: "Salva" }).click();
  await expect(form.getByText(UNEXPECTED_ERROR_MESSAGE)).toBeVisible();
  await expect(form.getByLabel("Titolo")).toHaveValue("Esame di gennaio");
  await expect(form.getByLabel("Stato")).toHaveValue("in_progress");
  await context.setOffline(false);
  await save(page);
  await expect(form.getByLabel("Stato")).toHaveValue("in_progress");
});

test.describe("confirmation dialog", () => {
  const dialog = (page: Page) => page.getByRole("dialog");
  const trigger = (page: Page) =>
    page.getByRole("button", { name: "Elimina", exact: true });
  const confirm = (page: Page) =>
    dialog(page).getByRole("button", { name: "Elimina il task" });
  const cancel = (page: Page) =>
    dialog(page).getByRole("button", { name: "Annulla" });

  async function open(page: Page, id: string) {
    await page.goto(`/task/${id}`);
    await trigger(page).click();
    await expect(dialog(page)).toBeVisible();
  }

  test("opens on 'Annulla', keeps the focus inside, closes with Esc and gives it back", async ({
    page,
  }) => {
    const user = await signIn(page, "dialog-focus");
    const id = await seedTask(user, { title: "Esame" });
    await open(page, id);

    await expect(dialog(page)).toHaveAccessibleName("Eliminare il task?");
    await expect(dialog(page)).toHaveAccessibleDescription(/Esame/);
    await expect(cancel(page)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(confirm(page)).toBeFocused();
    // The page behind is inert: none of its controls takes the focus.
    const behind = editForm(page).locator(":focus");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      await expect(behind).toHaveCount(0);
    }

    await page.keyboard.press("Escape");
    await expect(dialog(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();

    // Enter on the way in lands on "Annulla": nothing is deleted.
    await page.keyboard.press("Enter");
    await expect(cancel(page)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(dialog(page)).toHaveCount(0);
    await expect(trigger(page)).toBeFocused();
    await page.reload();
    await expect(editForm(page).getByLabel("Titolo")).toHaveValue("Esame");
  });

  // What the dialog shows and whether it is still usable afterwards.
  async function expectFailure(page: Page, message: string | RegExp) {
    await confirm(page).click();
    const alert: Locator = dialog(page).getByRole("alert");
    await expect(alert).toHaveText(message);
    await expect(dialog(page)).toBeVisible();
    await expect(confirm(page)).toBeEnabled();
  }

  test("stays open with a generic message when the request fails, then works", async ({
    page,
  }) => {
    const user = await signIn(page, "dialog-failure");
    const id = await seedTask(user, { title: "Esame" });
    await open(page, id);

    const actions = (url: URL) => url.pathname === `/task/${id}`;
    await page.route(actions, (route) =>
      route.request().method() === "POST" ? route.abort() : route.continue(),
    );
    await expectFailure(page, UNEXPECTED_ERROR_MESSAGE);
    await page.unroute(actions);

    await page.route(actions, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 500, body: "Internal Server Error" })
        : route.continue(),
    );
    await expectFailure(page, UNEXPECTED_ERROR_MESSAGE);
    await page.unroute(actions);

    // The old error is gone when it opens again.
    await page.keyboard.press("Escape");
    await trigger(page).click();
    await expect(dialog(page).getByRole("alert")).toHaveCount(0);

    // Success: redirect() is not taken for a failure.
    await confirm(page).click();
    await expect(page).toHaveURL(/\/task$/);
    await expect(page.getByText("Nessun task da completare.")).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
  });

  test("shows the error of the action", async ({ page }) => {
    const user = await signIn(page, "dialog-error");
    const id = await seedTask(user, { title: "Esame" });
    await open(page, id);
    // Deleted meanwhile on another device.
    await deleteSeeded(id);
    await expectFailure(page, "Questo task non esiste più.");
  });

  test("a deletion replaces the page: 'back' goes to the list before it", async ({
    page,
  }) => {
    const user = await signIn(page, "dialog-back");
    await seedTask(user, { title: "Esame" });
    await page.goto("/inbox");
    await page.goto("/task");
    await row(page, "Esame").getByRole("link").click();
    await trigger(page).click();
    await confirm(page).click();
    await expect(page).toHaveURL(/\/task$/);
    await expect(page.getByText("Nessun task da completare.")).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/task$/);
    await expect(list(page)).toHaveCount(0);
  });
});

// Finding of 1.8: the row on narrow phones.
for (const width of [390, 320]) {
  test(`long titles at ${width} px: the title has the width, nothing overflows`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const user = await signIn(page, `long-${width}`);
    const area_id = await seedArea(user, "Area dal nome molto lungo", "blue");
    const title =
      "Preparare la presentazione per la riunione di coordinamento del dipartimento con i dati aggiornati del trimestre";
    await seedTask(user, { title, area_id, priority: "high" });
    await seedTask(user, { title: "Parolasenzaspazi".repeat(8) });
    await page.goto("/task");

    const item = row(page, "Preparare");
    const heading = item.getByText(title);
    const box = (await heading.boundingBox())!;
    const rowBox = (await item.boundingBox())!;
    expect(box.width).toBeGreaterThan(rowBox.width * 0.75);
    // Three lines of 24 px at most.
    expect(box.height).toBeLessThanOrEqual(72);
    const badge = (await item
      .getByText("Area dal nome molto lungo")
      .boundingBox())!;
    expect(badge.y).toBeGreaterThanOrEqual(box.y + box.height);
    expect(badge.x + badge.width).toBeLessThanOrEqual(rowBox.x + rowBox.width);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
  });
}

test("a new task can start in progress, not completed", async ({ page }) => {
  await signIn(page, "start-status");
  await page.goto("/task");
  const form = newForm(page);
  await form.getByLabel("Nuovo task").fill("Già iniziato");
  await form.getByText("Stato, area, priorità, scadenza, note").click();
  const status = form.getByLabel("Stato");
  await expect(status).toHaveValue("todo");
  await expect(status.locator("option")).toHaveText(["Da fare", "In corso"]);
  await status.selectOption({ label: "In corso" });
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(
    form.getByRole("status").filter({ hasText: "Già iniziato" }),
  ).toBeVisible();
  await expect(row(page, "Già iniziato")).toContainText("in corso");
  // The form starts over from the default.
  await expect(status).toHaveValue("todo");
});

// Task 1.12 (ADR-0015): skipped with a reason, out of the list, found with the filter, resumed.
test("skip with a reason, find it with the filter, resume it", async ({
  page,
}) => {
  const user = await signIn(page, "skip");
  await seedTask(user, { title: "Corso di francese" });
  await page.goto("/task");
  await row(page, "Corso di francese").getByRole("link").click();
  await expect(page).toHaveURL(/\/task\/[0-9a-f-]{36}$/);
  const taskUrl = page.url();
  // Only a skipped task offers Saltato in the form: one skips with the button.
  await expect(editForm(page).getByLabel("Stato").locator("option")).toHaveText(
    ["Da fare", "In corso", "Completato"],
  );

  await page.getByRole("button", { name: "Salta", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Saltare il task?" });
  // The reason has the focus: it can be typed at once.
  await expect(dialog.getByLabel("Motivo (facoltativo)")).toBeFocused();
  await dialog.getByLabel("Motivo (facoltativo)").fill("  Non ho più tempo  ");
  await dialog.getByRole("button", { name: "Salta il task" }).click();
  await expect(dialog).toBeHidden();
  const skipped = page.getByRole("region", { name: "Task saltato" });
  await expect(skipped).toContainText("Saltato: Non ho più tempo");
  await expect(
    page.getByRole("button", { name: "Salta", exact: true }),
  ).toHaveCount(0);
  await expect(editForm(page).getByLabel("Stato")).toHaveValue("skipped");
  // Skipped and done exclude each other: a skipped task goes back to do or in progress first.
  await expect(editForm(page).getByLabel("Stato").locator("option")).toHaveText(
    ["Da fare", "In corso", "Saltato"],
  );

  await page.goto("/task");
  await expect(page.getByText("Nessun task da completare.")).toBeVisible();
  await page.goto("/task?stato=skipped");
  await expect(row(page, "Corso di francese")).toContainText("saltato");
  // No check on a skipped task: it is not completed, nor reopened, from the list.
  await expect(row(page, "Corso di francese").getByRole("button")).toHaveCount(
    0,
  );
  await row(page, "Corso di francese").getByRole("link").click();
  await expect(skipped).toContainText("Saltato: Non ho più tempo");

  await skipped.getByRole("button", { name: "Riprendi" }).click();
  await expect(skipped).toHaveCount(0);
  await expect(editForm(page).getByLabel("Stato")).toHaveValue("todo");
  await page.reload();
  await expect(skipped).toHaveCount(0);
  await expect(page.getByText("Non ho più tempo")).toHaveCount(0);
  await page.getByRole("button", { name: "Salta", exact: true }).click();
  // The old reason is gone: the dialog starts empty.
  await expect(
    page
      .getByRole("dialog", { name: "Saltare il task?" })
      .getByLabel("Motivo (facoltativo)"),
  ).toHaveValue("");
  expect(page.url()).toBe(taskUrl);
});
