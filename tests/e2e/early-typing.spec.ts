import { expect, test, type Locator, type Page } from "@playwright/test";
import { adminClient } from "@/tests/helpers/users";
import { signInNewUser, waitForHydration } from "./helpers/pages";
import { deleteUsersByEmail, type TestUser } from "./helpers/supabase";

// What is written in a textarea that already has a text, before the code of the page arrives, is
// not replaced by the text the server sent. And the other way round: a text left in the page (by a
// reload, "back", a visit before) does not come back over a newer one.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string): Promise<TestUser> {
  const email = `e2e-early-${name}@example.invalid`;
  emails.push(email);
  return signInNewUser(page, email);
}

const OLD = "Prima riga\nSeconda riga";

// The three textareas that start with something.
const pages = [
  {
    name: "note",
    async seed(user: TestUser) {
      const { data } = await adminClient()
        .from("notes")
        .insert({ user_id: user.id, title: "Nota", body: OLD })
        .select("id")
        .single()
        .throwOnError();
      return { id: data.id, path: `/note/${data.id}/modifica` };
    },
    async stored(id: string) {
      const query = adminClient().from("notes").select("body").eq("id", id);
      return (await query.single().throwOnError()).data.body;
    },
    store: (id: string, body: string) =>
      adminClient().from("notes").update({ body }).eq("id", id).throwOnError(),
    form: "Modifica nota",
    label: "Testo (Markdown)",
    away: { link: "Leggi la nota", back: "Modifica" },
  },
  {
    name: "task",
    async seed(user: TestUser) {
      const { data } = await adminClient()
        .from("tasks")
        .insert({ user_id: user.id, title: "Compito", notes: OLD })
        .select("id")
        .single()
        .throwOnError();
      return { id: data.id, path: `/task/${data.id}` };
    },
    async stored(id: string) {
      const query = adminClient().from("tasks").select("notes").eq("id", id);
      return (await query.single().throwOnError()).data.notes;
    },
    store: (id: string, notes: string) =>
      adminClient().from("tasks").update({ notes }).eq("id", id).throwOnError(),
    form: "Modifica task",
    label: "Note",
    away: { link: "Tutti i task", back: /^Compito/ },
  },
  {
    name: "inbox item",
    async seed(user: TestUser) {
      const { data } = await adminClient()
        .from("inbox_items")
        .insert({ user_id: user.id, text: OLD })
        .select("id")
        .single()
        .throwOnError();
      return { id: data.id, path: `/inbox/${data.id}` };
    },
    async stored(id: string) {
      const query = adminClient()
        .from("inbox_items")
        .select("text")
        .eq("id", id);
      return (await query.single().throwOnError()).data.text;
    },
    store: (id: string, text: string) =>
      adminClient()
        .from("inbox_items")
        .update({ text })
        .eq("id", id)
        .throwOnError(),
    form: "Modifica voce",
    label: "Testo",
    away: { link: "← Inbox", back: /^(Prima riga|Salvato)/ },
  },
];

// The page arrives, its code waits until it is released.
async function holdCode(page: Page) {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/_next/static/**/*.js*", async (route) => {
    await released;
    await route.continue();
  });
  // The route stays: from here on it lets everything through.
  return () => release();
}

const isHydrated = (field: Locator) =>
  field.evaluate((node) =>
    Object.keys(node).some((key) => key.startsWith("__reactFiber$")),
  );

// Real keys, at the end of the text. The selection is set by hand: the key for "end of the text"
// is not the same on every system.
async function append(field: Locator, text: string) {
  await field.focus();
  await field.evaluate((node: HTMLTextAreaElement) =>
    node.setSelectionRange(node.value.length, node.value.length),
  );
  await field.pressSequentially(text);
}
async function replace(field: Locator, text: string) {
  await field.selectText();
  await field.pressSequentially(text);
}

for (const { name, seed, stored, store, form, label, away } of pages) {
  test.describe(name, () => {
    const slug = name.replace(" ", "-");
    const edit = (page: Page) => page.getByRole("form", { name: form });
    const field = (page: Page) => edit(page).getByLabel(label);
    async function save(page: Page) {
      await edit(page).getByRole("button", { name: "Salva" }).click();
      await expect(edit(page).getByText("Salvato.")).toBeVisible();
      // The fields start again from what was saved, and then can be written in.
      await expect(field(page)).toBeEnabled();
    }

    for (const { how, write, expected } of [
      { how: "added", write: append, expected: `${OLD}, e altro` },
      { how: "replaced", write: replace, expected: ", e altro" },
    ]) {
      test(`text ${how} before the page is ready stays and is saved`, async ({
        page,
      }) => {
        const problems: string[] = [];
        page.on("pageerror", (error) => problems.push(String(error)));
        page.on("console", (message) => {
          if (/hydrat/i.test(message.text())) problems.push(message.text());
        });
        const user = await signIn(page, `${slug}-${how}`);
        const { id, path } = await seed(user);

        for (const open of [
          () => page.goto(path, { waitUntil: "commit" }),
          () => page.reload({ waitUntil: "commit" }),
        ]) {
          await store(id, OLD);
          const release = await holdCode(page);
          await open();
          await expect(field(page)).toHaveValue(OLD);
          await write(field(page), ", e altro");
          expect(await isHydrated(field(page))).toBe(false);
          release();
          await waitForHydration(field(page));
          await expect(field(page)).toHaveValue(expected);
          // Still there, caret included, and the form works as usual.
          await page.keyboard.type("!");
          await expect(field(page)).toHaveValue(`${expected}!`);
          await save(page);
          await expect(field(page)).toHaveValue(`${expected}!`);
          expect(await stored(id)).toBe(`${expected}!`);
        }
        expect(problems).toEqual([]);
      });
    }

    test("no key is lost while the page gets ready", async ({ page }) => {
      const user = await signIn(page, `${slug}-during`);
      const { path } = await seed(user);
      const release = await holdCode(page);
      await page.goto(path, { waitUntil: "commit" });
      await append(field(page), ", ");
      expect(await isHydrated(field(page))).toBe(false);

      // Written on and on, until the page is ready and beyond.
      let ready = false;
      release();
      const hydrated = waitForHydration(field(page)).then(() => {
        ready = true;
      });
      let written = `${OLD}, `;
      for (let more = 20; more > 0; more -= ready ? 1 : 0) {
        const key = "abcdefghijklmnopqrstuvwxyz"[written.length % 26];
        await page.keyboard.press(key);
        written += key;
      }
      await hydrated;
      await expect(field(page)).toHaveValue(written);
    });

    for (const held of [false, true]) {
      test(`a newer text wins over the one left in the page, code ${held ? "late" : "on time"}`, async ({
        page,
      }) => {
        const user = await signIn(page, `${slug}-newer-${held}`);
        const { id, path } = await seed(user);
        await page.goto(path);
        await waitForHydration(field(page));

        // Changed and saved here, then changed and not saved, then saved elsewhere.
        await replace(field(page), "Salvato qui");
        await save(page);
        await append(field(page), " e lasciato");

        let turn = 0;
        for (const { leave, open } of [
          { open: () => page.reload({ waitUntil: "commit" }) },
          // A full load elsewhere, then "back".
          {
            leave: () => page.goto("/collegamenti"),
            open: () => page.goBack({ waitUntil: "commit" }),
          },
          { open: () => page.goto(path, { waitUntil: "commit" }) },
        ]) {
          const newer = `Salvato altrove ${++turn}`;
          await leave?.();
          await store(id, newer);
          const release = held ? await holdCode(page) : () => {};
          await open();
          await field(page).waitFor();
          // Something is done in the page before its code, but not in the field.
          if (held) await page.mouse.click(5, 5);
          release();
          await waitForHydration(field(page));
          await expect(field(page)).toHaveValue(newer);
          await append(field(page), " lasciato");
        }
      });
    }

    test("moving around the app shows the last text saved", async ({
      page,
    }) => {
      const user = await signIn(page, `${slug}-moving`);
      const { path } = await seed(user);
      const release = await holdCode(page);
      await page.goto(path, { waitUntil: "commit" });
      await replace(field(page), "Salvato presto");
      release();
      await waitForHydration(field(page));
      await save(page);

      for (const text of ["Salvato presto", "Salvato dopo"]) {
        await replace(field(page), text);
        await save(page);
        await page.getByRole("link", { name: away.link }).click();
        await expect(edit(page)).toHaveCount(0);
        await page
          .getByRole("main")
          .getByRole("link", { name: away.back })
          .click();
        await expect(field(page)).toHaveValue(text);
      }
    });
  });
}
