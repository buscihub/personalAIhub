import { expect, type Page } from "@playwright/test";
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
