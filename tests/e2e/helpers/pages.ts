import { expect, type Page } from "@playwright/test";
import type { TestUser } from "./supabase";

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
