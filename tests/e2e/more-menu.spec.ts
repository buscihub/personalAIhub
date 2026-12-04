import { expect, test, type Page } from "@playwright/test";
import {
  currentPath,
  loginWithPassword,
  logOut,
  moreButton,
  signInNewUser,
} from "./helpers/pages";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollVerifiedTotp,
} from "./helpers/supabase";

// Task 1.6 (ADR-0012): the menu "Altro" with keyboard, mouse and finger, and the page
// "Collegamenti" it leads to. The addresses are the invented ones of playwright.config.ts.

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

const newEmail = (name: string) => {
  const email = `e2e-more-${name}@example.invalid`;
  emails.push(email);
  return email;
};
const signIn = (page: Page, name: string) =>
  signInNewUser(page, newEmail(name));

const menu = (page: Page) => page.getByRole("navigation", { name: "Altro" });
const linksItem = (page: Page) =>
  menu(page).getByRole("link", { name: "Collegamenti", exact: true });
const areasItem = (page: Page) =>
  menu(page).getByRole("link", { name: "Aree", exact: true });
const logoutItem = (page: Page) => page.getByRole("button", { name: "Esci" });
const section = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Sezioni" })
    .getByRole("link", { name, exact: true });
const heading = (page: Page, name: string) =>
  page.getByRole("heading", { level: 1, name });
const links = (page: Page) =>
  page.getByRole("list", { name: "Pagine su Notion" });

// What the browser tells assistive technology about the button, not what the markup says.
async function expectAnnounced(page: Page, expanded: boolean) {
  const cdp = await page.context().newCDPSession(page);
  await expect(async () => {
    const { root } = await cdp.send("DOM.getDocument");
    const { nodes } = await cdp.send("Accessibility.queryAXTree", {
      nodeId: root.nodeId,
      role: "button",
      accessibleName: "Altro",
    });
    expect(nodes).toHaveLength(1);
    expect(
      nodes[0].properties?.find(({ name }) => name === "expanded")?.value.value,
    ).toBe(expanded);
  }).toPass();
  await cdp.detach();
}

async function expectOpen(page: Page) {
  await expect(linksItem(page)).toBeVisible();
  await expect(areasItem(page)).toBeVisible();
  await expect(logoutItem(page)).toBeVisible();
  await expectAnnounced(page, true);
}

async function expectClosed(page: Page) {
  await expect(linksItem(page)).toBeHidden();
  await expect(areasItem(page)).toBeHidden();
  await expect(logoutItem(page)).toBeHidden();
  await expectAnnounced(page, false);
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

    test("the menu opens, closes with a tap outside, and leads to the links", async ({
      page,
      context,
    }) => {
      await signIn(page, name);
      await expectClosed(page);

      await moreButton(page).click();
      await expectOpen(page);
      // Big enough for the finger, and inside the screen.
      for (const target of [
        moreButton(page),
        linksItem(page),
        areasItem(page),
        logoutItem(page),
      ]) {
        const box = (await target.boundingBox())!;
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(use.viewport.width);
      }
      // Under its button, not over it.
      const button = (await moreButton(page).boundingBox())!;
      const item = (await linksItem(page).boundingBox())!;
      expect(item.y).toBeGreaterThanOrEqual(button.y + button.height);
      expect(item.y - (button.y + button.height)).toBeLessThan(24);

      await moreButton(page).click();
      await expectClosed(page);
      await moreButton(page).click();
      // At its left end: the menu is over the rest of the line.
      await heading(page, "Oggi").click({ position: { x: 5, y: 5 } });
      await expectClosed(page);

      await moreButton(page).click();
      await linksItem(page).click();
      await expect(heading(page, "Collegamenti")).toBeVisible();
      expect(currentPath(page)).toBe("/collegamenti");
      await expectClosed(page);
      // None of the six sections is the current one: the item of the menu is.
      await expect(
        page
          .getByRole("navigation", { name: "Sezioni" })
          .locator('[aria-current="page"]'),
      ).toHaveCount(0);
      await moreButton(page).click();
      await expect(linksItem(page)).toHaveAttribute("aria-current", "page");
      // The page one is already on: the menu closes all the same.
      await linksItem(page).click();
      await expectClosed(page);

      // The two pages open in a new tab, which knows nothing of this one.
      const referrers: (string | undefined)[] = [];
      await context.route("https://example.invalid/**", (route) => {
        referrers.push(route.request().headers().referer);
        return route.fulfill({ contentType: "text/html", body: "Notion" });
      });
      for (const [label, url] of [
        ["Allenamento", "https://example.invalid/allenamento"],
        ["Programmi alimentari", "https://example.invalid/alimentazione"],
      ]) {
        const link = links(page).getByRole("link", { name: label });
        await expect(link).toHaveAccessibleName(
          new RegExp(`^${label} Apri.*in una nuova scheda$`),
        );
        expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        const [opened] = await Promise.all([
          context.waitForEvent("page"),
          link.click(),
        ]);
        await expect(opened.getByText("Notion")).toBeVisible();
        expect(opened.url()).toBe(url);
        expect(await opened.evaluate(() => window.opener)).toBeNull();
        await opened.close();
      }
      expect(referrers).toEqual([undefined, undefined]);
      expect(currentPath(page)).toBe("/collegamenti");
    });

    test("no sideways scroll", async ({ page }) => {
      await page.setViewportSize({ ...use.viewport, width: 320 });
      await signIn(page, `narrow-${name}`);
      await page.goto("/collegamenti");
      await expect(links(page)).toBeVisible();
      await moreButton(page).click();
      const box = (await menu(page).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(320);
    });
  });
}

test("with the keyboard only", async ({ page }) => {
  await signIn(page, "keyboard");
  await page.goto("/task");
  await expect(heading(page, "Task")).toBeVisible();
  const press = (key: string) => page.keyboard.press(key);

  // Skip link, then the menu.
  await press("Tab");
  await press("Tab");
  await expect(moreButton(page)).toBeFocused();
  for (const key of ["Enter", "Space"]) {
    await press(key);
    await expectOpen(page);
    await expect(moreButton(page)).toBeFocused();
    await press("Escape");
    await expectClosed(page);
    await expect(moreButton(page)).toBeFocused();
  }

  // Closed: Tab goes past what is in it.
  await press("Tab");
  await expect(section(page, "Oggi")).toBeFocused();
  await press("Shift+Tab");
  await expect(moreButton(page)).toBeFocused();

  // From inside, Esc brings the focus back.
  await press("Enter");
  await press("Tab");
  await expect(linksItem(page)).toBeFocused();
  await press("Tab");
  await expect(areasItem(page)).toBeFocused();
  await press("Tab");
  await expect(logoutItem(page)).toBeFocused();
  await press("Escape");
  await expectClosed(page);
  await expect(moreButton(page)).toBeFocused();

  // Walking out, forwards and backwards: it closes, and the focus goes where it was going.
  await press("Enter");
  for (let i = 0; i < 4; i++) await press("Tab");
  await expectClosed(page);
  await expect(section(page, "Oggi")).toBeFocused();
  await press("Shift+Tab");
  await press("Enter");
  await expectOpen(page);
  await press("Shift+Tab");
  await expectClosed(page);
  await expect(
    page.getByRole("link", { name: "Vai al contenuto" }),
  ).toBeFocused();

  // To a page: the focus is not lost with the item that was pressed.
  await press("Tab");
  await press("Enter");
  await press("Tab");
  await press("Enter");
  await expect(heading(page, "Collegamenti")).toBeVisible();
  await expectClosed(page);
  await expect(moreButton(page)).toBeFocused();
});

test("'back' closes the menu, and it is closed on return after a logout", async ({
  page,
}) => {
  const user = await signIn(page, "back");
  await section(page, "Task").click();
  await expect(heading(page, "Task")).toBeVisible();
  await moreButton(page).click();
  await expectOpen(page);
  await page.goBack();
  await expect(heading(page, "Oggi")).toBeVisible();
  await expectClosed(page);

  await logOut(page);
  await expect(page).toHaveURL(/\/login$/);
  await expect(logoutItem(page)).toBeHidden();
  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/verify/);
});

test("a logout that fails says so, even if the menu was closed meanwhile", async ({
  page,
}) => {
  await signIn(page, "failed");
  // The request stays on its way until it is let go, and then it fails.
  let fail = () => {};
  const held = new Promise<void>((resolve) => (fail = resolve));
  await page.route("**/*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await held;
    await route.abort();
  });
  const error = page.getByRole("alert").filter({ hasText: "Uscita" });

  await moreButton(page).focus();
  await page.keyboard.press("Enter");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(logoutItem(page)).toHaveAttribute("aria-disabled", "true");
  await page.keyboard.press("Escape");
  await expectClosed(page);
  fail();
  await expect(error).toHaveText("Uscita non riuscita.");
  await expect(error).toBeVisible();
  await expectOpen(page);

  // Again, with the menu open: the focus is still on the button.
  await logoutItem(page).focus();
  await page.keyboard.press("Enter");
  await expect(error).toBeVisible();
  await expect(logoutItem(page)).toBeFocused();

  await page.unroute("**/*");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/login$/);
});

test("the links need the second factor", async ({ page, request }) => {
  const noAddress = async (response: { text(): Promise<string> }) =>
    expect(await response.text()).not.toContain("example.invalid/al");

  // Without a session: no page, and no address in what does arrive.
  const anonymous = await request.get("/collegamenti");
  expect(new URL(anonymous.url()).pathname).toBe("/login");
  await noAddress(anonymous);

  const user = await createTestUser(newEmail("aal1"));
  await enrollVerifiedTotp(user);
  await loginWithPassword(page, user);
  await page.goto("/collegamenti");
  await expect(page).toHaveURL(/\/mfa\/verify\?next=%2Fcollegamenti$/);
  await noAddress(await page.request.get("/collegamenti"));
  await noAddress(
    await page.request.get("/collegamenti", { headers: { RSC: "1" } }),
  );
});
