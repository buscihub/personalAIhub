import { expect, test, type Page } from "@playwright/test";
import { loginWithPassword, submitCode } from "./helpers/pages";
import {
  createTestUser,
  deleteUsersByEmail,
  enrollVerifiedTotp,
} from "./helpers/supabase";
import { totpCode } from "@/tests/helpers/totp";

// Task 0.6: after login + code, the navigation is visible and every section opens its page,
// on a phone (bottom bar) and on a desktop (sidebar).

const SECTIONS = [
  { label: "Oggi", path: "/" },
  { label: "Inbox", path: "/inbox" },
  { label: "Task", path: "/task" },
  { label: "Note", path: "/note" },
  { label: "Calendario", path: "/calendario" },
  { label: "Revisioni", path: "/revisioni" },
];

const emails: string[] = [];

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

async function signIn(page: Page, name: string) {
  const email = `e2e-nav-${name}@example.invalid`;
  emails.push(email);
  const user = await createTestUser(email);
  const secret = await enrollVerifiedTotp(user);
  await loginWithPassword(page, user);
  await submitCode(page, totpCode(secret), "Verifica");
  await expect(page).toHaveURL(/\/$/);
}

const nav = (page: Page) => page.getByRole("navigation", { name: "Sezioni" });

async function visitEverySection(page: Page) {
  for (const { label, path } of SECTIONS) {
    await nav(page).getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "" : path}/?$`));
    expect(new URL(page.url()).pathname).toBe(path);
    await expect(
      page.getByRole("heading", { level: 1, name: label }),
    ).toBeVisible();
    // Only the current section is marked as such.
    await expect(nav(page).locator('[aria-current="page"]')).toHaveText([
      label,
    ]);
    // Next keeps the pages already visited mounted but hidden (React <Activity>): only the
    // visible text counts.
    await expect(
      page
        .getByRole("main")
        .getByText(/In arrivo/)
        .filter({ visible: true }),
    ).toHaveCount(1);
  }
}

test.describe("phone", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });

  test("bottom bar with every section; logout at the top", async ({ page }) => {
    await signIn(page, "phone");
    await expect(nav(page)).toBeVisible();

    // The bar sits at the bottom of the screen and spans its width.
    const box = (await nav(page).boundingBox())!;
    expect(box.y + box.height).toBeCloseTo(844, 0);
    expect(box.width).toBeCloseTo(390, 0);
    // Touch targets at least 44 px high.
    for (const link of await nav(page).getByRole("link").all()) {
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    await visitEverySection(page);

    await page.getByRole("button", { name: "Esci" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("sidebar with every section; logout at its top", async ({ page }) => {
    await signIn(page, "desktop");
    await expect(nav(page)).toBeVisible();

    // A vertical list on the left: the links are stacked, not side by side.
    const links = await nav(page).getByRole("link").all();
    const first = (await links[0].boundingBox())!;
    const last = (await links[links.length - 1].boundingBox())!;
    expect(first.x).toBeLessThan(300);
    expect(last.x).toBeCloseTo(first.x, 0);
    expect(last.y).toBeGreaterThan(first.y);

    await visitEverySection(page);

    // From a fresh load, the first Tab lands on the skip link (keyboard users jump the nav).
    await page.goto("/task");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Vai al contenuto" }),
    ).toBeFocused();

    await page.getByRole("button", { name: "Esci" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });
});
