import { expect, test, type Page } from "@playwright/test";
import { adminClient } from "@/tests/helpers/users";
import { currentPath, signInNewUser } from "./helpers/pages";
import { deleteUsersByEmail, type TestUser } from "./helpers/supabase";

// Task 1.9: "Riporta in Inbox", from the page of a task or a note born from an item.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-back-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

// The database, whatever the page says.
async function stateOf(user: TestUser) {
  const admin = adminClient();
  const items = await admin
    .from("inbox_items")
    .select("id, text, result_type, result_id")
    .eq("user_id", user.id)
    .throwOnError();
  const elements = async (table: "tasks" | "notes") => {
    const { data } = await admin
      .from(table)
      .select("id, title")
      .eq("user_id", user.id)
      .throwOnError();
    return data;
  };
  return {
    items: items.data,
    tasks: await elements("tasks"),
    notes: await elements("notes"),
  };
}

async function seed(
  user: TestUser,
  table: "tasks" | "notes",
  title: string,
): Promise<string> {
  const { data } = await adminClient()
    .from(table)
    .insert({ user_id: user.id, title })
    .select("id")
    .single()
    .throwOnError();
  return data.id;
}

async function seedItem(
  user: TestUser,
  text: string,
  result?: { type: "task" | "note"; id: string },
): Promise<string> {
  const { data } = await adminClient()
    .from("inbox_items")
    .insert({
      user_id: user.id,
      text,
      ...(result && {
        processed_at: "now",
        result_type: result.type,
        result_id: result.id,
      }),
    })
    .select("id")
    .single()
    .throwOnError();
  return data.id;
}

// Roles skip the pages Next keeps hidden, as in the tests of the tasks.
const main = (page: Page) => page.getByRole("main");
const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Sezioni" })
    .getByRole("link", { name, exact: true });
const heading = (page: Page, name: string) =>
  main(page).getByRole("heading", { level: 1, name, exact: true });
const inboxRow = (page: Page, text: string) =>
  page
    .getByRole("list", { name: "Voci da smistare" })
    .getByRole("listitem")
    .filter({ hasText: text });
const backButton = (page: Page) =>
  main(page).getByRole("button", { name: "Riporta in Inbox", exact: true });
const dialog = (page: Page) => page.getByRole("dialog");
const confirm = (page: Page) =>
  dialog(page).getByRole("button", { name: "Elimina e riporta", exact: true });

const KINDS = {
  task: {
    sortLink: /^Task/,
    form: "Smista come task",
    create: "Crea il task",
    section: "Task",
    list: "Elenco dei task",
    url: /\/task\/[0-9a-f-]{36}$/,
  },
  note: {
    sortLink: /^Nota/,
    form: "Smista come nota",
    create: "Crea la nota",
    section: "Note",
    list: "Elenco delle note",
    url: /\/note\/[0-9a-f-]{36}$/,
  },
};
type Kind = keyof typeof KINDS;

async function sortTo(page: Page, kind: Kind, text: string) {
  const { sortLink, form, create } = KINDS[kind];
  await inboxRow(page, text).getByRole("link", { name: sortLink }).click();
  await expect(page).toHaveURL(
    kind === "task" ? /\/inbox\/[^/]+\/task$/ : /\/inbox\/[^/]+\/nota$/,
  );
  await page
    .getByRole("form", { name: form })
    .getByRole("button", { name: create })
    .click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(heading(page, "Inbox")).toBeVisible();
  await expect(inboxRow(page, text)).toHaveCount(0);
}

async function open(page: Page, kind: Kind, title: string) {
  const { section: name, list, url } = KINDS[kind];
  await section(page, name).click();
  await expect(heading(page, name)).toBeVisible();
  await page
    .getByRole("list", { name: list })
    .getByRole("link", { name: title })
    .click();
  await expect(page).toHaveURL(url);
  await expect(backButton(page)).toHaveCount(1);
}

async function bringBack(page: Page, text: string) {
  await backButton(page).click();
  await confirm(page).click();
  await expect(page).toHaveURL(/\/inbox$/);
  await expect(heading(page, "Inbox")).toBeVisible();
  await expect(inboxRow(page, text)).toHaveCount(1);
  await expect(dialog(page)).toHaveCount(0);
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

    test("sort, bring back, sort again", async ({ page }) => {
      const user = await signIn(page, `life-${name}`);
      const text = "Regalo per Anna";
      const id = await seedItem(user, text);
      await section(page, "Inbox").click();
      await expect(inboxRow(page, text)).toHaveCount(1);

      // As a note, by mistake. "Annulla" changes nothing.
      await sortTo(page, "note", text);
      await open(page, "note", text);
      const sorted = await stateOf(user);
      await backButton(page).click();
      await expect(dialog(page)).toHaveAccessibleDescription(
        /«Regalo per Anna» e le modifiche che hai fatto vengono eliminate/,
      );
      const cancel = dialog(page).getByRole("button", { name: "Annulla" });
      await expect(cancel).toBeFocused();
      await cancel.click();
      await expect(dialog(page)).toHaveCount(0);
      expect(await stateOf(user)).toEqual(sorted);

      await bringBack(page, text);
      const pending = { id, text, result_type: null, result_id: null };
      expect(await stateOf(user)).toEqual({
        items: [pending],
        tasks: [],
        notes: [],
      });
      // "Back" does not lead to the page of the note.
      await page.goBack();
      await expect(page).not.toHaveURL(/\/inbox$/);
      expect(currentPath(page)).not.toMatch(KINDS.note.url);
      await section(page, "Note").click();
      await expect(
        main(page).getByText("Nessuna nota da mostrare."),
      ).toBeVisible();

      // As a task, then changed: what comes back is the text of the item.
      await section(page, "Inbox").click();
      await expect(heading(page, "Inbox")).toBeVisible();
      await sortTo(page, "task", text);
      await open(page, "task", text);
      const edit = page.getByRole("form", { name: "Modifica task" });
      await edit.getByLabel("Titolo").fill("Libro per Anna");
      await edit.getByLabel("Stato").selectOption({ label: "In corso" });
      await edit.getByRole("button", { name: "Salva" }).click();
      await expect(edit.getByText("Salvato.")).toBeVisible();
      await backButton(page).click();
      await expect(dialog(page)).toHaveAccessibleDescription(
        /«Libro per Anna» e le modifiche che hai fatto vengono eliminati/,
      );
      await confirm(page).click();
      await expect(page).toHaveURL(/\/inbox$/);
      await expect(inboxRow(page, text)).toHaveCount(1);
      expect(await stateOf(user)).toEqual({
        items: [pending],
        tasks: [],
        notes: [],
      });

      // And again, the same item.
      await sortTo(page, "task", text);
      const { items, tasks } = await stateOf(user);
      expect(tasks).toEqual([{ id: expect.any(String), title: text }]);
      expect(items).toEqual([
        {
          id,
          text,
          result_type: "task",
          result_id: tasks[0].id,
        },
      ]);
    });
  });
}

test("the button is only for what was born from an item and is not over", async ({
  page,
}) => {
  const user = await signIn(page, "absent");
  const task = await seed(user, "tasks", "Diretto");
  const note = await seed(user, "notes", "Diretta");
  for (const [path, title] of [
    [`/task/${task}`, "Modifica task"],
    [`/note/${note}`, "Diretta"],
  ]) {
    await page.goto(path);
    await expect(heading(page, title)).toBeVisible();
    await expect(
      main(page).getByRole("button", { name: "Elimina", exact: true }),
    ).toHaveCount(1);
    await expect(backButton(page)).toHaveCount(0);
  }

  // Both born from an item now. Over: gone; open again: back.
  await seedItem(user, "Voce", { type: "task", id: task });
  await seedItem(user, "Voce", { type: "note", id: note });
  await page.goto(`/task/${task}`);
  await expect(backButton(page)).toHaveCount(1);
  const edit = page.getByRole("form", { name: "Modifica task" });
  for (const [label, count] of [
    ["Completato", 0],
    ["In corso", 1],
  ] as const) {
    await edit.getByLabel("Stato").selectOption({ label });
    await edit.getByRole("button", { name: "Salva" }).click();
    await expect(edit.getByText("Salvato.")).toBeVisible();
    await expect(backButton(page)).toHaveCount(count);
  }

  await page.goto(`/note/${note}`);
  await expect(backButton(page)).toHaveCount(1);
  await main(page)
    .getByRole("group", { name: "Stato" })
    .getByRole("button", { name: "Abbandonata" })
    .click();
  await page
    .getByRole("dialog", { name: "Abbandonare la nota?" })
    .getByRole("button", { name: "Abbandona la nota" })
    .click();
  await expect(
    main(page).getByText("Abbandonata, senza motivo."),
  ).toBeVisible();
  await expect(backButton(page)).toHaveCount(0);
});

for (const { kind, table, path } of [
  {
    kind: "task",
    table: "tasks",
    path: "/task",
  },
  {
    kind: "note",
    table: "notes",
    path: "/note",
  },
] as const) {
  test(`a ${kind} that is over meanwhile is refused, and nothing is lost`, async ({
    page,
  }) => {
    const user = await signIn(page, `stale-${kind}`);
    const id = await seed(user, table, "Elemento");
    await seedItem(user, "Voce", { type: kind, id });
    await page.goto(`${path}/${id}`);
    await expect(backButton(page)).toHaveCount(1);
    await (
      table === "tasks"
        ? adminClient().from("tasks").update({ status: "done" })
        : adminClient().from("notes").update({ status: "abandoned" })
    )
      .eq("id", id)
      .throwOnError();
    const before = await stateOf(user);

    await backButton(page).click();
    await confirm(page).click();
    await expect(dialog(page).getByRole("alert")).toContainText(
      "non si può riportare in Inbox",
    );
    expect(currentPath(page)).toBe(`${path}/${id}`);
    expect(await stateOf(user)).toEqual(before);
  });

  test(`a double tap on a ${kind} brings it back once`, async ({ page }) => {
    const user = await signIn(page, `double-${kind}`);
    const id = await seed(user, table, "Elemento");
    const item = await seedItem(user, "Voce", { type: kind, id });
    await page.goto(`${path}/${id}`);
    await backButton(page).click();
    await confirm(page).dblclick();
    await expect(page).toHaveURL(/\/inbox$/);
    await expect(inboxRow(page, "Voce")).toHaveCount(1);
    expect(await stateOf(user)).toEqual({
      items: [{ id: item, text: "Voce", result_type: null, result_id: null }],
      tasks: [],
      notes: [],
    });
  });

  test(`long titles at 320 px: the actions of a ${kind} and the question fit`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    const user = await signIn(page, `wide-${kind}`);
    const id = await seed(user, table, "Parolasenzaspazi".repeat(8));
    await seedItem(user, "Voce", { type: kind, id });
    await page.goto(`${path}/${id}`);
    await backButton(page).click();
    await expect(confirm(page)).toBeVisible();
    expect(
      await page.evaluate(() =>
        [
          document.documentElement,
          document.querySelector("dialog[open]")!,
        ].every((element) => element.scrollWidth <= element.clientWidth),
      ),
    ).toBe(true);
  });
}
