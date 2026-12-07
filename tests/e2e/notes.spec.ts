import { expect, test, type Page } from "@playwright/test";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { adminClient } from "@/tests/helpers/users";
import { currentPath, signInNewUser, waitForHydration } from "./helpers/pages";
import {
  deleteUsersByEmail,
  seedArea,
  type TestUser,
} from "./helpers/supabase";

// Task 1.3: a note from birth to deletion in a real browser, its text formatted and harmless. The
// confirmation dialog itself is tested with the tasks. Task 1.13: abandoned with a reason, and
// active again (ADR-0016: no archive).

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-notes-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

async function seedNote(
  user: TestUser,
  note: {
    title: string;
    body?: string;
    url?: string;
    area_id?: string;
    kind?: "idea" | "resource" | "note";
    status?: "abandoned";
    abandon_reason?: string;
  },
) {
  const { data, error } = await adminClient()
    .from("notes")
    .insert({ user_id: user.id, ...note })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

// Roles skip the pages Next keeps hidden, as in the tests of the tasks.
const list = (page: Page) =>
  page.getByRole("list", { name: "Elenco delle note" });
const row = (page: Page, title: string) =>
  list(page).getByRole("listitem").filter({ hasText: title });
const newForm = (page: Page) => page.getByRole("form", { name: "Nuova nota" });
const editForm = (page: Page) =>
  page.getByRole("form", { name: "Modifica nota" });
const noteTitle = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });

async function save(page: Page) {
  await editForm(page).getByRole("button", { name: "Salva" }).click();
  await expect(editForm(page).getByText("Salvato.")).toBeVisible();
}

async function expectNoOverflow(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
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

    test("create, read, edit, abandon, make active, delete", async ({
      page,
    }) => {
      const user = await signIn(page, `life-${name}`);
      await seedArea(user, "Studio", "blue");
      await page.goto("/note");
      await expect(page.getByText("Nessuna nota da mostrare.")).toBeVisible();

      const form = newForm(page);
      await form.getByLabel("Nuova nota").fill("Appunti di storia");
      await form.getByText("Tipo, area, link, testo").click();
      // A new note is an Appunto unless chosen otherwise; there is no status to choose.
      const kind = form.getByLabel("Tipo");
      await expect(kind).toHaveValue("note");
      await expect(kind.locator("option")).toHaveText([
        "Idea",
        "Risorsa",
        "Appunto",
      ]);
      await expect(form.getByLabel("Stato")).toHaveCount(0);
      await kind.selectOption({ label: "Risorsa" });
      await form.getByLabel("Area").selectOption({ label: "📚 Studio" });
      await form
        .getByLabel("Testo (Markdown)")
        .fill("## Roma\n\nUn **impero**\n\n- uno\n- due");

      // A dangerous link is refused by the server, and what was written stays.
      const link = form.getByLabel("Link");
      await link.fill("javascript:alert(1)");
      await form.getByRole("button", { name: "Aggiungi" }).click();
      await expect(form.getByText("Scrivi un link completo")).toBeVisible();
      await expect(link).toHaveValue("javascript:alert(1)");
      await link.fill("https://example.com/storia");
      await form.getByRole("button", { name: "Aggiungi" }).click();
      await expect(
        form.getByRole("status").filter({ hasText: "Appunti di storia" }),
      ).toBeVisible();
      await expect(form.getByLabel("Testo (Markdown)")).toHaveValue("");

      await expect(row(page, "Appunti di storia")).toContainText("Studio");
      await expect(row(page, "Appunti di storia")).toContainText("risorsa");
      await row(page, "Appunti di storia").getByRole("link").click();
      await expect(page).toHaveURL(/\/note\/[0-9a-f-]{36}$/);
      const noteUrl = page.url();

      // Formatted.
      await expect(noteTitle(page, "Appunti di storia")).toBeVisible();
      const main = page.getByRole("main");
      const status = main.getByRole("group", { name: "Stato" });
      await expect(status.getByRole("button", { pressed: true })).toHaveText(
        "Attiva",
      );
      await expect(
        main.getByText("Risorsa", { exact: true }).filter({ visible: true }),
      ).toHaveCount(1);
      await expect(main.getByRole("heading", { name: "Roma" })).toBeVisible();
      await expect(main.locator("strong", { hasText: "impero" })).toBeVisible();
      await expect(main.getByRole("listitem")).toHaveText(["uno", "due"]);
      const url = main.getByRole("link", {
        name: "https://example.com/storia",
      });
      await expect(url).toHaveAttribute("href", "https://example.com/storia");
      await expect(url).toHaveAttribute("rel", "noopener noreferrer");

      await page.getByRole("link", { name: "Modifica" }).click();
      const edit = editForm(page);
      await expect(edit.getByLabel("Testo (Markdown)")).toHaveValue(
        "## Roma\n\nUn **impero**\n\n- uno\n- due",
      );
      await edit.getByLabel("Titolo").fill("Appunti di Roma");
      await expect(edit.getByLabel("Tipo")).toHaveValue("resource");
      await expect(edit.getByLabel("Stato")).toHaveValue("active");
      // Abbandonata is chosen from the page, which asks the reason.
      await expect(edit.getByLabel("Stato").locator("option")).toHaveText([
        "Attiva",
      ]);
      await edit.getByLabel("Tipo").selectOption({ label: "Idea" });
      await edit.getByLabel("Area").selectOption({ label: "Senza area" });
      await edit.getByLabel("Link").fill("");
      await edit.getByLabel("Testo (Markdown)").fill("Solo *questo*");
      await save(page);

      // The page read before shows what was saved.
      await page.getByRole("link", { name: "Leggi la nota" }).click();
      await expect(noteTitle(page, "Appunti di Roma")).toBeVisible();
      await expect(main.locator("em", { hasText: "questo" })).toBeVisible();
      await expect(url).toHaveCount(0);
      await expect(
        main.getByText("Idea", { exact: true }).filter({ visible: true }),
      ).toHaveCount(1);

      // Abandoned from the page, with a reason: out of the list, unless asked for.
      await status.getByRole("button", { name: "Abbandonata" }).click();
      const dialog = page.getByRole("dialog", { name: "Abbandonare la nota?" });
      await dialog
        .getByLabel("Motivo (facoltativo)")
        .fill("  Non mi serve più  ");
      await dialog.getByRole("button", { name: "Abbandona la nota" }).click();
      await expect(dialog).toBeHidden();
      await expect(status.getByRole("button", { pressed: true })).toHaveText(
        "Abbandonata",
      );
      await expect(status.getByRole("button", { pressed: false })).toHaveText([
        "Attiva",
      ]);
      await expect(
        main.getByText("Abbandonata: Non mi serve più"),
      ).toBeVisible();
      await page.getByRole("link", { name: "Tutte le note" }).click();
      await expect(page.getByText("Nessuna nota da mostrare.")).toBeVisible();
      await page.goto("/note?stato=abandoned");
      await expect(row(page, "Appunti di Roma")).toContainText("abbandonata");

      // The form keeps it abandoned, reason included, and can make it active again.
      await page.goto(`${noteUrl}/modifica`);
      await expect(edit.getByLabel("Stato")).toHaveValue("abandoned");
      await save(page);
      await page.goto(noteUrl);
      await expect(
        main.getByText("Abbandonata: Non mi serve più"),
      ).toBeVisible();
      await page.goto(`${noteUrl}/modifica`);
      await edit.getByLabel("Stato").selectOption({ label: "Attiva" });
      await save(page);
      await page.goto("/note");
      await expect(row(page, "Appunti di Roma")).toBeVisible();

      // Abandoned without a reason, then "Attiva" from the page: active, no reason left.
      await page.goto(noteUrl);
      await status.getByRole("button", { name: "Abbandonata" }).click();
      await dialog.getByRole("button", { name: "Abbandona la nota" }).click();
      await expect(main.getByText("Abbandonata, senza motivo.")).toBeVisible();
      await status.getByRole("button", { name: "Attiva" }).click();
      await expect(status.getByRole("button", { pressed: true })).toHaveText(
        "Attiva",
      );
      await expect(main.getByText(/^Abbandonata[:,]/)).toHaveCount(0);
      await page.goto("/note");
      await expect(row(page, "Appunti di Roma")).toBeVisible();

      await row(page, "Appunti di Roma").getByRole("link").click();
      await page.getByRole("button", { name: "Elimina" }).click();
      await page.getByRole("button", { name: "Elimina la nota" }).click();
      await expect(page).toHaveURL(/\/note$/);
      await expect(page.getByText("Nessuna nota da mostrare.")).toBeVisible();

      for (const address of [noteUrl, `${noteUrl}/modifica`]) {
        await page.goto(address);
        await expect(noteTitle(page, "Nota non trovata")).toBeVisible();
      }
    });
  });
}

test("a note that does not exist, or with an id that is not one", async ({
  page,
}) => {
  await signIn(page, "unknown");
  for (const path of [
    "/note/00000000-0000-4000-8000-000000000000",
    "/note/1",
    "/note/1/modifica",
  ]) {
    await page.goto(path);
    await expect(noteTitle(page, "Nota non trovata")).toBeVisible();
  }
  await page.getByRole("link", { name: "Tutte le note" }).click();
  await expect(page).toHaveURL(/\/note$/);
});

test("the text of a note runs nothing and calls no other server", async ({
  page,
}) => {
  const user = await signIn(page, "harmless");
  const id = await seedNote(user, {
    title: "<img src=x onerror=window.hacked=1>",
    body: [
      "<script>window.hacked = 1</script>",
      "<img src=x onerror=window.hacked=1>",
      "<iframe src=https://tracker.invalid></iframe>",
      "[qui](javascript:window.hacked=1)",
      "![foto](https://tracker.invalid/pixel.png)",
      "[fuori](https://example.com)",
    ].join("\n\n"),
  });
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).hostname === "tracker.invalid")
      elsewhere.push(request.url());
  });

  await page.goto(`/note/${id}`);
  const body = page.locator(".markdown");
  await expect(body.getByText("<script>window.hacked")).toBeVisible();
  await expect(body.locator("script, img, iframe, [onerror]")).toHaveCount(0);
  await expect(body.getByRole("link")).toHaveText(["foto", "fuori"]);
  for (const link of await body.getByRole("link").all()) {
    await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    await expect(link).toHaveAttribute("target", "_blank");
  }
  expect(await page.evaluate(() => "hacked" in window)).toBe(false);
  expect(elsewhere).toEqual([]);
});

test("filters: in the URL, abandoned hidden by default", async ({ page }) => {
  const user = await signIn(page, "filters");
  const studio = await seedArea(user, "Studio", "blue");
  await seedNote(user, { title: "Storia", area_id: studio });
  await seedNote(user, {
    title: "Vecchia",
    area_id: studio,
    status: "abandoned",
    abandon_reason: "Superata",
  });
  await seedNote(user, { title: "Ricetta", kind: "resource" });

  await page.goto("/note");
  await expect(list(page).getByRole("listitem")).toHaveCount(2);
  await expect(row(page, "Vecchia")).toHaveCount(0);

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
  await expect(row(page, "Ricetta")).toContainText("risorsa");
  expect(new URL(page.url()).searchParams.get("area")).toBe("none");

  await filter("Filtra per area", "📚 Studio");
  await expect(row(page, "Ricetta")).toHaveCount(0);
  await expect(row(page, "Storia")).toBeVisible();
  await filter("Filtra per tipo", "Risorsa");
  await expect(list(page).getByRole("listitem")).toHaveCount(0);
  await filter("Filtra per tipo", "Appunto");
  await expect(row(page, "Storia")).toBeVisible();
  await filter("Filtra per tipo", "Tutti i tipi");
  await filter("Filtra per stato", "Abbandonate");
  await expect(row(page, "Vecchia")).toBeVisible();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);
  await page.reload();
  await expect(
    page.getByText("Filtri: Studio, abbandonata").filter({ visible: true }),
  ).toBeVisible();
  await expect(list(page).getByRole("listitem")).toHaveCount(1);

  await row(page, "Vecchia").getByRole("link").click();
  await expect(noteTitle(page, "Vecchia")).toBeVisible();
  await expect(page.getByText("Abbandonata: Superata")).toBeVisible();
  await page.goBack();
  expect(new URL(page.url()).searchParams.get("stato")).toBe("abandoned");

  await page.goto("/note?stato=all");
  await expect(list(page).getByRole("listitem")).toHaveCount(3);
  await page.getByRole("link", { name: "Togli i filtri" }).click();
  await expect(page).toHaveURL(/\/note$/);
  await expect(list(page).getByRole("listitem")).toHaveCount(2);

  // The new note takes the area one is looking at.
  await page.goto(`/note?area=${studio}`);
  await newForm(page).getByLabel("Nuova nota").fill("Geografia");
  await newForm(page).getByRole("button", { name: "Aggiungi" }).click();
  await expect(row(page, "Geografia")).toContainText("Studio");
});

test("the forms keep what was written when the save does not arrive", async ({
  page,
  context,
}) => {
  const user = await signIn(page, "offline");
  const id = await seedNote(user, { title: "Storia", body: "Prima" });
  await page.goto(`/note/${id}/modifica`);
  const text = editForm(page).getByLabel("Testo (Markdown)");
  await waitForHydration(text);
  await text.fill("Un testo lungo");
  await context.setOffline(true);
  await editForm(page).getByRole("button", { name: "Salva" }).click();
  await expect(
    editForm(page).getByText(UNEXPECTED_ERROR_MESSAGE),
  ).toBeVisible();
  await expect(text).toHaveValue("Un testo lungo");
  await context.setOffline(false);
  await save(page);
  await expect(text).toHaveValue("Un testo lungo");
});

test("the text written while a new note is being saved is not emptied", async ({
  page,
}) => {
  await signIn(page, "typing");
  await page.goto("/note");
  const form = newForm(page);
  await form.getByText("Tipo, area, link, testo").click();
  await form.getByLabel("Nuova nota").fill("Storia");

  // The answer of the action waits until the test has written something more.
  let answer = () => {};
  const written = new Promise<void>((resolve) => (answer = resolve));
  await page.route("**/note", async (route) => {
    if (route.request().method() === "POST") await written;
    await route.continue();
  });
  await form.getByRole("button", { name: "Aggiungi" }).click();
  const text = form.getByLabel("Testo (Markdown)");
  await text.fill("Scritto intanto");
  answer();
  await expect(row(page, "Storia")).toBeVisible();
  await expect(form.getByRole("button", { name: "Aggiungi" })).toBeEnabled();
  await expect(text).toHaveValue("Scritto intanto");
});

test("wide content at 320 px scrolls in its place, the page does not", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const user = await signIn(page, "wide");
  const word = "Parolasenzaspazi".repeat(8);
  const columns = Array(12).fill("colonna").join(" | ");
  const id = await seedNote(user, {
    title: word,
    url: `https://example.com/${word}`,
    body: [
      word,
      `\`\`\`\n${word} ${word}\n\`\`\``,
      `| ${columns} |\n|${"---|".repeat(12)}\n| ${columns} |`,
      `https://example.com/${word}`,
    ].join("\n\n"),
  });
  await page.goto("/note");
  await expect(row(page, "Parola")).toBeVisible();
  await expectNoOverflow(page);
  await page.goto(`/note/${id}`);
  await expect(page.getByRole("region", { name: "Tabella" })).toBeVisible();
  await expectNoOverflow(page);
  await page.goto(`/note/${id}/modifica`);
  await expect(editForm(page)).toBeVisible();
  await expectNoOverflow(page);
  expect(currentPath(page)).toBe(`/note/${id}/modifica`);
});
