import { expect, test, type Page } from "@playwright/test";
import { UNEXPECTED_ERROR_MESSAGE } from "@/components/forms/messages";
import { adminClient } from "@/tests/helpers/users";
import {
  loginWithPassword,
  moreButton,
  signInNewUser,
  waitForHydration,
} from "./helpers/pages";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollVerifiedTotp,
  seedArea,
  type TestUser,
} from "./helpers/supabase";

// Task 1.7: the areas in a real browser. Created, used on a task, archived and restored; put in
// order with the keyboard; the name of an archived one. Task 1.10: deleted, only when empty.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-areas-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

// Areas in this order; what is not said is as a new area has it.
async function seedAreas(
  user: TestUser,
  ...areas: { name: string; color?: string; archived?: boolean }[]
) {
  const { data, error } = await adminClient()
    .from("areas")
    .insert(
      areas.map((area, i) => ({
        user_id: user.id,
        sort_order: i + 1,
        color: null,
        archived: false,
        ...area,
      })),
    )
    .select("id, name");
  if (error) throw error;
  return Object.fromEntries(data.map(({ id, name }) => [name, id]));
}

const areaInDb = async (id: string) => {
  const { data, error } = await adminClient()
    .from("areas")
    .select("name, emoji, color, archived")
    .eq("id", id)
    .single();
  if (error) throw error;
  return data;
};

// Next keeps the visited pages in the page, hidden. Roles skip them, and everything else is looked
// for inside something found by its role.
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name, exact: true });
const list = (page: Page, name: "Aree attive" | "Aree archiviate") =>
  page.getByRole("list", { name, exact: true });
const row = (
  page: Page,
  area: string,
  of: "Aree attive" | "Aree archiviate" = "Aree attive",
) => list(page, of).getByRole("listitem").filter({ hasText: area });
const newForm = (page: Page) => page.getByRole("form", { name: "Nuova area" });
const editForm = (page: Page) =>
  page.getByRole("form", { name: "Modifica area" });
const taskForm = (page: Page) => page.getByRole("form", { name: "Nuovo task" });
const taskList = (page: Page) =>
  page.getByRole("list", { name: "Elenco dei task" });
const main = (page: Page) => page.getByRole("main");

// Each way to a page ends when its address and something only that page has are there.
async function openAreas(page: Page) {
  await page.goto("/aree");
  await expect(page).toHaveURL(/\/aree$/);
  await expect(newForm(page)).toBeVisible();
}
async function openArea(page: Page, link: ReturnType<typeof row>) {
  await link.getByRole("link").click();
  await expect(page).toHaveURL(/\/aree\/[0-9a-f-]{36}$/);
  await expect(heading(page, "Modifica area")).toBeVisible();
  await expect(editForm(page)).toBeVisible();
}
async function openTasks(page: Page, query = "") {
  await page.goto(`/task${query}`);
  await expect(heading(page, "Task")).toBeVisible();
  await expect(taskForm(page)).toBeVisible();
}

const taskAreas = async (page: Page) => {
  await taskForm(page)
    .getByText("Stato, area, priorità, scadenza, note")
    .click();
  const field = taskForm(page).getByLabel("Area");
  await expect(field).toBeVisible();
  return field.getByRole("option");
};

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

    test("create, use on a task, edit, archive, restore", async ({ page }) => {
      const user = await signIn(page, `life-${name}`);
      await seedArea(user, "Studio", "blue");

      await moreButton(page).click();
      await page
        .getByRole("navigation", { name: "Altro" })
        .getByRole("link", { name: "Aree", exact: true })
        .click();
      await expect(page).toHaveURL(/\/aree$/);
      await expect(heading(page, "Aree")).toBeVisible();
      await expect(row(page, "Studio")).toBeVisible();

      // Proposed: the emoji from the name, the first color not in use.
      const form = newForm(page);
      await form.getByLabel("Nuova area").fill("Viaggi");
      await expect(form.getByLabel("Emoji")).toHaveValue("✈️");
      await expect(form.getByLabel("Colore")).toHaveValue("green");
      await form.getByRole("button", { name: "Aggiungi" }).click();
      await expect(form.getByText("Aggiunta: Viaggi.")).toBeVisible();
      await expect(row(page, "Viaggi")).toContainText("✈️");
      // Ready for the next one, with the next color.
      await expect(form.getByLabel("Nuova area")).toHaveValue("");
      await expect(form.getByLabel("Emoji")).toHaveValue("📁");
      await expect(form.getByLabel("Colore")).toHaveValue("amber");

      // On a task.
      await openTasks(page);
      await expect(await taskAreas(page)).toHaveText([
        "Senza area",
        "📚 Studio",
        "✈️ Viaggi",
      ]);
      await taskForm(page).getByLabel("Nuovo task").fill("Prenotare il treno");
      await taskForm(page)
        .getByLabel("Area")
        .selectOption({ label: "✈️ Viaggi" });
      await taskForm(page).getByRole("button", { name: "Aggiungi" }).click();
      await expect(taskList(page).getByRole("listitem")).toContainText(
        "Viaggi",
      );

      // Renamed: the task shows it.
      await openAreas(page);
      await openArea(page, row(page, "Viaggi"));
      const edit = editForm(page);
      await edit.getByLabel("Nome").fill("Viaggi e gite");
      // Nothing is proposed over what the area already has.
      await expect(edit.getByLabel("Emoji")).toHaveValue("✈️");
      await edit.getByLabel("Colore").selectOption({ label: "Rosso" });
      await edit.getByRole("button", { name: "Salva" }).click();
      await expect(edit.getByText("Salvato.")).toBeVisible();
      const areaUrl = page.url();
      const id = areaUrl.split("/").at(-1)!;
      expect(await areaInDb(id)).toEqual({
        name: "Viaggi e gite",
        emoji: "✈️",
        color: "red",
        archived: false,
      });

      // Archived: out of the choices, still on the task.
      await main(page).getByRole("button", { name: "Archivia" }).click();
      await expect(page).toHaveURL(/\/aree$/);
      await expect(row(page, "Viaggi e gite", "Aree archiviate")).toBeVisible();
      await expect(row(page, "Viaggi e gite")).toHaveCount(0);

      await openTasks(page);
      await expect(await taskAreas(page)).toHaveText([
        "Senza area",
        "📚 Studio",
      ]);
      const task = taskList(page).getByRole("listitem");
      await expect(task).toContainText("Viaggi e gite");
      // The filter still finds its tasks, and a new one does not get it.
      await openTasks(page, `?area=${id}`);
      await expect(task).toContainText("Prenotare il treno");
      await expect(
        main(page).getByText("Filtri: Viaggi e gite").filter({ visible: true }),
      ).toBeVisible();
      await taskAreas(page);
      await expect(taskForm(page).getByLabel("Area")).toHaveValue("");

      // The task keeps it through a change of something else.
      await task.getByRole("link").click();
      await expect(page).toHaveURL(/\/task\/[0-9a-f-]{36}$/);
      const taskEdit = page.getByRole("form", { name: "Modifica task" });
      await expect(taskEdit.getByLabel("Area")).toHaveValue(id);
      await taskEdit.getByLabel("Titolo").fill("Prenotare l'aereo");
      await taskEdit.getByRole("button", { name: "Salva" }).click();
      await expect(taskEdit.getByText("Salvato.")).toBeVisible();
      await expect(taskEdit.getByLabel("Area")).toHaveValue(id);

      // Restored, from its page: among the choices again.
      await page.goto(areaUrl);
      await expect(
        main(page).getByText("Archiviata", { exact: true }),
      ).toBeVisible();
      await main(page).getByRole("button", { name: "Ripristina" }).click();
      await expect(
        main(page).getByRole("button", { name: "Archivia" }),
      ).toBeVisible();
      await openTasks(page);
      await expect(await taskAreas(page)).toHaveText([
        "Senza area",
        "📚 Studio",
        "✈️ Viaggi e gite",
      ]);
    });

    test("with no areas, and with long names at 320 px", async ({ page }) => {
      await page.setViewportSize({ ...use.viewport, width: 320 });
      const user = await signIn(page, `narrow-${name}`);
      await openAreas(page);
      await expect(main(page).getByText("Nessuna area attiva.")).toBeVisible();
      await expect(list(page, "Aree archiviate")).toHaveCount(0);
      await expectNoOverflow(page);

      const long = "Nomelunghissimosenzaspazi".repeat(4);
      await seedAreas(
        user,
        { name: `${long}1`, color: "blue" },
        { name: "Un nome lungo con gli spazi, che va a capo più volte" },
        { name: `${long}2`, archived: true },
      );
      await openAreas(page);
      await expect(list(page, "Aree attive").getByRole("listitem")).toHaveCount(
        2,
      );
      await expectNoOverflow(page);
      for (const target of [
        ...(await row(page, long).getByRole("button").all()),
        ...(await row(page, long, "Aree archiviate").getByRole("button").all()),
        ...(await row(page, "Un nome lungo").getByRole("link").all()),
      ]) {
        const box = (await target.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.x + box.width).toBeLessThanOrEqual(320);
      }
      await openArea(page, row(page, long));
      await expectNoOverflow(page);
    });
  });
}

test("what the user chose is not replaced by a proposal", async ({ page }) => {
  const user = await signIn(page, "chosen");
  await openAreas(page);
  const form = newForm(page);
  const field = form.getByLabel("Nuova area");
  const emoji = form.getByLabel("Emoji");
  const color = form.getByLabel("Colore");

  // Follows the name until it is touched.
  await field.fill("Università");
  await expect(emoji).toHaveValue("📚");
  await field.fill("CUCINA");
  await expect(emoji).toHaveValue("🍳");
  await emoji.fill("🧪");
  await color.selectOption({ label: "Rosso" });
  await field.fill("Viaggi");
  await expect(emoji).toHaveValue("🧪");
  await expect(color).toHaveValue("red");

  // Not even by a refusal of the server.
  await emoji.fill("due parole");
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(form.getByText("Scegli una sola emoji")).toBeVisible();
  await expect(field).toHaveValue("Viaggi");
  await expect(emoji).toHaveValue("due parole");
  await expect(color).toHaveValue("red");

  // Empty is a choice too.
  await emoji.fill("");
  await color.selectOption({ label: "Nessuno" });
  await field.fill("Musica");
  await expect(emoji).toHaveValue("");
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(form.getByText("Aggiunta: Musica.")).toBeVisible();
  const { data } = await adminClient()
    .from("areas")
    .select("name, emoji, color")
    .eq("user_id", user.id)
    .throwOnError();
  expect(data).toEqual([{ name: "Musica", emoji: null, color: null }]);

  // The next one starts from the proposals again.
  await field.fill("Viaggi");
  await expect(emoji).toHaveValue("✈️");
  await expect(color).toHaveValue("blue");
});

test("in order, with the keyboard only", async ({ page }) => {
  const user = await signIn(page, "keyboard");
  await seedAreas(
    user,
    { name: "Prima" },
    { name: "Vecchia", archived: true },
    { name: "Seconda" },
    { name: "Terza" },
  );
  await openAreas(page);
  const names = list(page, "Aree attive").getByRole("link");
  const move = (direction: "su" | "giù", area: string) =>
    page.getByRole("button", {
      name: `Sposta ${direction}: ${area}`,
      exact: true,
    });
  const place = (text: string) =>
    expect(
      main(page).getByRole("status").filter({ hasText: "posizione" }),
    ).toHaveText(text);
  await expect(names).toHaveText(["Prima", "Seconda", "Terza"]);

  // From the link of an area, Tab reaches its two buttons.
  await names.filter({ hasText: "Prima" }).focus();
  await page.keyboard.press("Tab");
  await expect(move("su", "Prima")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(move("giù", "Prima")).toBeFocused();

  // The focus stays on the button of the area that moves, to the end of the list.
  await page.keyboard.press("Enter");
  await place("Prima: posizione 2 di 3.");
  await expect(names).toHaveText(["Seconda", "Prima", "Terza"]);
  await expect(move("giù", "Prima")).toBeFocused();
  await page.keyboard.press("Space");
  await place("Prima: posizione 3 di 3.");
  await expect(names).toHaveText(["Seconda", "Terza", "Prima"]);
  await expect(move("giù", "Prima")).toBeFocused();
  await expect(move("giù", "Prima")).toHaveAttribute("aria-disabled", "true");
  // There it moves nothing. What it says is what was there already, so the end of this move is seen
  // elsewhere: its answer, and a button that can be pressed again (one move at a time).
  const answer = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await page.keyboard.press("Enter");
  await answer;
  await expect(move("su", "Terza")).toHaveAttribute("aria-disabled", "false");
  await place("Prima: posizione 3 di 3.");
  await expect(names).toHaveText(["Seconda", "Terza", "Prima"]);

  await move("su", "Terza").focus();
  await page.keyboard.press("Enter");
  await place("Terza: posizione 1 di 3.");
  await expect(move("su", "Terza")).toBeFocused();
  await expect(names).toHaveText(["Terza", "Seconda", "Prima"]);

  // Saved, and the same order is in the choices.
  await page.reload();
  await expect(names).toHaveText(["Terza", "Seconda", "Prima"]);
  await openTasks(page);
  await expect(await taskAreas(page)).toHaveText([
    "Senza area",
    "Terza",
    "Seconda",
    "Prima",
  ]);
});

test("the name of an archived area: the app proposes to restore it", async ({
  page,
}) => {
  const user = await signIn(page, "archived-name");
  const ids = await seedAreas(
    user,
    { name: "Studio", color: "blue" },
    { name: "Viaggi", color: "teal", archived: true },
    { name: "Musica", archived: true },
  );
  await openAreas(page);
  const form = newForm(page);
  const restore = (area: string) =>
    main(page).getByRole("button", { name: `Ripristina: ${area}` });
  const taken = "C'è già un'area con questo nome.";

  // Of an active one: nothing to propose.
  await form.getByLabel("Nuova area").fill("Studio");
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(form.getByText(taken)).toBeVisible();
  await expect(main(page).getByText("puoi ripristinarla")).toHaveCount(0);
  // Upper and lower case are different names.
  await form.getByLabel("Nuova area").fill("viaggi");
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(form.getByText("Aggiunta: viaggi.")).toBeVisible();

  // Of an archived one: proposed, and not done until asked.
  await form.getByLabel("Nuova area").fill("Viaggi");
  await form.getByLabel("Emoji").fill("🧪");
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(form.getByText(taken)).toBeVisible();
  const proposal = main(page)
    .locator("div")
    .filter({ has: page.getByText("puoi ripristinarla") })
    .last();
  await expect(proposal).toContainText("«Viaggi»");
  expect((await areaInDb(ids.Viaggi)).archived).toBe(true);
  await proposal.getByRole("button", { name: "Ripristina: Viaggi" }).click();
  await expect(main(page).getByText("Ripristinata: Viaggi.")).toBeVisible();
  await expect(
    list(page, "Aree attive").getByRole("link", {
      name: "Viaggi",
      exact: true,
    }),
  ).toBeVisible();
  await expect(proposal).toHaveCount(0);
  await expect(form.getByText(taken)).toHaveCount(0);
  await expect(form.getByLabel("Nuova area")).toHaveValue("");
  // As it was: what was being written for the new one does not touch it.
  expect(await areaInDb(ids.Viaggi)).toEqual({
    name: "Viaggi",
    emoji: null,
    color: "teal",
    archived: false,
  });

  // The same when an area is renamed.
  await openArea(page, row(page, "Studio"));
  await editForm(page).getByLabel("Nome").fill("Musica");
  await editForm(page).getByRole("button", { name: "Salva" }).click();
  await expect(editForm(page).getByText(taken)).toBeVisible();
  await restore("Musica").click();
  await expect(main(page).getByText("Ripristinata: Musica.")).toBeVisible();
  await expect(editForm(page).getByText(taken)).toHaveCount(0);
  expect((await areaInDb(ids.Musica)).archived).toBe(false);
  expect((await areaInDb(ids.Studio)).name).toBe("Studio");

  // From the list.
  await page.getByRole("link", { name: "Tutte le aree" }).click();
  await expect(page).toHaveURL(/\/aree$/);
  await expect(row(page, "Musica")).toBeVisible();
  await expect(list(page, "Aree archiviate")).toHaveCount(0);
});

test("an area archived while a form has it open is refused, and nothing is lost", async ({
  page,
}) => {
  const user = await signIn(page, "stale");
  const { Studio: id } = await seedAreas(user, { name: "Studio" });
  await openTasks(page);
  await taskAreas(page);
  await taskForm(page).getByLabel("Nuovo task").fill("Esame");
  await taskForm(page).getByLabel("Area").selectOption({ label: "Studio" });
  // Elsewhere.
  await adminClient()
    .from("areas")
    .update({ archived: true })
    .eq("id", id)
    .throwOnError();
  await taskForm(page).getByRole("button", { name: "Aggiungi" }).click();
  await expect(
    taskForm(page).getByText("Quest'area è archiviata"),
  ).toBeVisible();
  await expect(taskForm(page).getByLabel("Nuovo task")).toHaveValue("Esame");
  await taskForm(page).getByLabel("Area").selectOption({ label: "Senza area" });
  await taskForm(page).getByRole("button", { name: "Aggiungi" }).click();
  await expect(taskList(page).getByRole("listitem")).toContainText("Esame");
});

test("without the network: the forms say so and keep what was written", async ({
  page,
  context,
}) => {
  const user = await signIn(page, "offline");
  await seedAreas(user, { name: "Prima" }, { name: "Seconda" });
  await openAreas(page);
  const names = list(page, "Aree attive").getByRole("link");
  const error = main(page)
    .getByRole("alert")
    .filter({ hasText: UNEXPECTED_ERROR_MESSAGE });
  const form = newForm(page);
  await form.getByLabel("Nuova area").fill("Viaggi");

  await context.setOffline(true);
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(error).toHaveCount(1);
  await expect(form.getByLabel("Nuova area")).toHaveValue("Viaggi");
  await page.getByRole("button", { name: "Sposta giù: Prima" }).click();
  await expect(error).toHaveCount(2);
  await expect(names).toHaveText(["Prima", "Seconda"]);

  await context.setOffline(false);
  await page.getByRole("button", { name: "Sposta giù: Prima" }).click();
  await expect(names).toHaveText(["Seconda", "Prima"]);
  await form.getByRole("button", { name: "Aggiungi" }).click();
  await expect(names).toHaveText(["Seconda", "Prima", "✈️Viaggi"]);
});

test("an area that does not exist, or with an id that is not one", async ({
  page,
}) => {
  await signIn(page, "unknown");
  for (const path of [
    "/aree/00000000-0000-4000-8000-000000000000",
    "/aree/1",
  ]) {
    await page.goto(path);
    await expect(heading(page, "Area non trovata")).toBeVisible();
  }
  await page.getByRole("link", { name: "Tutte le aree" }).click();
  await expect(page).toHaveURL(/\/aree$/);
  await expect(newForm(page)).toBeVisible();
});

test.describe("delete", () => {
  const dialog = (page: Page) => page.getByRole("dialog");
  const trigger = (page: Page) =>
    main(page).getByRole("button", { name: "Elimina", exact: true });

  // The page of an area, by its address, and the question asked.
  async function askToDelete(page: Page, id: string, name: string) {
    await page.goto(`/aree/${id}`);
    await expect(page).toHaveURL(new RegExp(`/aree/${id}$`));
    await expect(heading(page, "Modifica area")).toBeVisible();
    await expect(editForm(page).getByLabel("Nome")).toHaveValue(name);
    // Before React takes over, the button does nothing.
    await waitForHydration(trigger(page));
    await trigger(page).click();
    await expect(dialog(page)).toBeVisible();
    await expect(dialog(page)).toHaveAccessibleName("Eliminare l'area?");
    await expect(dialog(page)).toHaveAccessibleDescription(
      `«${name}» sparisce per sempre: non si può annullare.`,
    );
    await dialog(page).getByRole("button", { name: "Elimina l'area" }).click();
  }

  const areaGone = async (id: string) => {
    const { data, error } = await adminClient()
      .from("areas")
      .select("id")
      .eq("id", id);
    if (error) throw error;
    return data.length === 0;
  };

  test("create, then delete: an empty area goes, an archived one too", async ({
    page,
  }) => {
    const user = await signIn(page, "delete-empty");
    const { Vecchia: old } = await seedAreas(user, {
      name: "Vecchia",
      archived: true,
    });

    await openAreas(page);
    const form = newForm(page);
    await form.getByLabel("Nuova area").fill("Per sbaglio");
    await form.getByRole("button", { name: "Aggiungi" }).click();
    await expect(form.getByText("Aggiunta: Per sbaglio.")).toBeVisible();
    await openArea(page, row(page, "Per sbaglio"));
    const id = page.url().split("/").at(-1)!;

    await askToDelete(page, id, "Per sbaglio");
    await expect(page).toHaveURL(/\/aree$/);
    await expect(newForm(page)).toBeVisible();
    await expect(row(page, "Per sbaglio")).toHaveCount(0);
    expect(await areaGone(id)).toBe(true);

    await askToDelete(page, old, "Vecchia");
    await expect(page).toHaveURL(/\/aree$/);
    await expect(newForm(page)).toBeVisible();
    await expect(list(page, "Aree archiviate")).toHaveCount(0);
    expect(await areaGone(old)).toBe(true);
    // Not on the task form either.
    await openTasks(page);
    await expect(await taskAreas(page)).toHaveText(["Senza area"]);
  });

  test("an area in use: says by what, and stays as it is", async ({ page }) => {
    const user = await signIn(page, "delete-used");
    const { Usata: id } = await seedAreas(user, { name: "Usata" });
    const admin = adminClient();
    await admin
      .from("tasks")
      .insert([
        { user_id: user.id, title: "Uno", area_id: id, status: "todo" },
        { user_id: user.id, title: "Due", area_id: id, status: "done" },
      ])
      .throwOnError();
    await admin
      .from("notes")
      .insert({ user_id: user.id, title: "Nota", area_id: id })
      .throwOnError();
    const before = await areaInDb(id);

    await askToDelete(page, id, "Usata");
    await expect(
      dialog(page).getByText(
        "Non si può eliminare: è usata da 2 task e 1 nota. Puoi archiviarla.",
        { exact: true },
      ),
    ).toBeVisible();
    // The dialog stays open, on the same page.
    await expect(dialog(page)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/aree/${id}$`));
    expect(await areaInDb(id)).toEqual(before);
    const { data } = await admin
      .from("tasks")
      .select("area_id")
      .eq("user_id", user.id)
      .throwOnError();
    expect(data).toEqual([{ area_id: id }, { area_id: id }]);

    // Archiving is still there.
    await dialog(page).getByRole("button", { name: "Annulla" }).click();
    await expect(dialog(page)).toHaveCount(0);
    await main(page).getByRole("button", { name: "Archivia" }).click();
    await expect(page).toHaveURL(/\/aree$/);
    await expect(row(page, "Usata", "Aree archiviate")).toBeVisible();
  });
});

test("the areas need the second factor", async ({ page, request }) => {
  expect(new URL((await request.get("/aree")).url()).pathname).toBe("/login");

  const email = "e2e-areas-aal1@example.invalid";
  emails.push(email);
  const user = await createTestUser(email);
  await enrollVerifiedTotp(user);
  const { Segreta: id } = await seedAreas(user, { name: "Segreta" });
  await loginWithPassword(page, user);
  for (const path of ["/aree", `/aree/${id}`]) {
    await page.goto(path);
    await expect(page).toHaveURL(
      new RegExp(`/mfa/verify\\?next=${encodeURIComponent(path)}$`),
    );
    const answer = await page.request.get(path, { headers: { RSC: "1" } });
    expect(await answer.text()).not.toContain("Segreta");
  }
});
