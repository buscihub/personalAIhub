import { expect, type Locator, type Page } from "@playwright/test";
import { totpCode } from "@/tests/helpers/totp";
import { createTestUser, enrollVerifiedTotp, type TestUser } from "./supabase";

// Password step only: afterwards the session is aal1.
export async function loginWithPassword(page: Page, user: TestUser) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Accedi" }).click();
  await expect(page).not.toHaveURL(/\/login$/);
}

export async function submitCode(page: Page, code: string, button: string) {
  await page.getByLabel("Codice a 6 cifre").fill(code);
  await page.getByRole("button", { name: button }).click();
}

// Pathname + search of the current page.
export function currentPath(page: Page): string {
  const url = new URL(page.url());
  return `${url.pathname}${url.search}`;
}

export const moreButton = (page: Page) =>
  page.getByRole("button", { name: "Altro", exact: true });

// From the menu "Altro". The caller checks how it ended.
export async function logOut(page: Page) {
  await moreButton(page).click();
  await page.getByRole("button", { name: "Esci" }).click();
}

// A new user, signed in with the second factor, on the home page. Whoever calls this deletes the
// user at the end.
export async function signInNewUser(
  page: Page,
  email: string,
): Promise<TestUser> {
  const user = await createTestUser(email);
  const secret = await enrollVerifiedTotp(user);
  await loginWithPassword(page, user);
  await submitCode(page, totpCode(secret), "Verifica");
  await expect(page).toHaveURL(/\/$/);
  return user;
}

// Until React has taken over the element the server sent. Needed before writing, right after a
// page.goto, in a textarea that already has a text: hydration writes that text in it once more.
// Playwright's own checks cannot see it, the markup is the same before and after. The element has
// its fiber while hydration is still being prepared (and it can start again), so the fiber has to
// be in the tree on screen, the `current` one of the root.
export async function waitForHydration(locator: Locator) {
  const element = await locator.elementHandle();
  await locator.page().waitForFunction((node) => {
    type Fiber = {
      return: Fiber | null;
      child: Fiber | null;
      sibling: Fiber | null;
      stateNode: unknown;
    };
    const key = Object.keys(node!).find((name) =>
      name.startsWith("__reactFiber$"),
    );
    if (!key) return false;

    let top = (node as unknown as Record<string, Fiber>)[key];
    while (top.return) top = top.return;
    const { current } = top.stateNode as { current: Fiber };

    const toVisit: (Fiber | null)[] = [current];
    while (toVisit.length > 0) {
      const fiber = toVisit.pop();
      if (!fiber) continue;
      if (fiber.stateNode === node) return true;
      toVisit.push(fiber.sibling, fiber.child);
    }
    return false;
  }, element);
}
