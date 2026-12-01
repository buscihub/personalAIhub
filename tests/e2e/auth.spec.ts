import { expect, test, type Page } from "@playwright/test";
import { currentPath, loginWithPassword, submitCode } from "./helpers/pages";
import {
  clearInbox,
  createTestUser,
  deleteUsersByEmail,
  enrollVerifiedTotp,
  factorsOf,
  leaveUnverifiedFactor,
  passwordWorks,
  recoveryLink,
  strongPassword,
  type TestUser,
} from "./helpers/supabase";
import { totpCode, wrongCode } from "@/tests/helpers/totp";

// Task 0.5: login → TOTP against the local stack. Each test has its own user, deleted at the end.

const emails: string[] = [];

async function newUser(name: string): Promise<TestUser> {
  const email = `e2e-${name}@example.invalid`;
  emails.push(email);
  return createTestUser(email);
}

test.afterAll(async () => {
  for (const email of emails) await deleteUsersByEmail(email);
});

const homeGreeting = (page: Page, user: TestUser) =>
  page.getByText(`Accesso come ${user.email}`);

test("first login: TOTP enrollment, then access; later logins ask for the code", async ({
  page,
}) => {
  const user = await newUser("enroll");
  // Leftover of an interrupted enrollment: it must not block the new one.
  const leftover = await leaveUnverifiedFactor(user);

  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/enroll$/);
  // Without a factor, a protected page leads to the enrollment too (proxy → /mfa/verify →
  // /mfa/enroll). Reopening the page starts a new enrollment: the factor shown is the last one.
  await page.goto("/");
  await expect(page).toHaveURL(/\/mfa\/enroll$/);
  await expect(
    page.getByAltText("Codice QR per Google Authenticator"),
  ).toBeVisible();
  const secret = (await page.getByTestId("totp-secret").textContent())!.trim();

  // A wrong code is refused and the same enrollment stays on screen.
  await submitCode(page, wrongCode(secret), "Attiva");
  await expect(page.getByText(/Codice non valido/)).toBeVisible();
  await expect(page.getByTestId("totp-secret")).toHaveText(secret);

  await submitCode(page, totpCode(secret), "Attiva");
  await expect(page).toHaveURL(/\/$/);
  await expect(homeGreeting(page, user)).toBeVisible();

  const factors = await factorsOf(user);
  expect(factors).toHaveLength(1);
  expect(factors[0]).toMatchObject({ status: "verified" });
  expect(factors[0].id).not.toBe(leftover);

  // Logout → login: the password alone is not enough any more.
  await page.getByRole("button", { name: "Esci" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/verify$/);
  await submitCode(page, totpCode(secret), "Verifica");
  await expect(page).toHaveURL(/\/$/);
  await expect(homeGreeting(page, user)).toBeVisible();
});

test("/mfa/enroll: the form of a replaced QR code says to use the newest one", async ({
  page,
  context,
}) => {
  const user = await newUser("enroll-replaced");
  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/enroll$/);
  const oldSecret = (await page
    .getByTestId("totp-secret")
    .textContent())!.trim();

  // A second tab opens the enrollment again: the factor of the first tab is replaced.
  const second = await context.newPage();
  await second.goto("/mfa/enroll");
  const newSecret = (await second
    .getByTestId("totp-secret")
    .textContent())!.trim();
  expect(newSecret).not.toBe(oldSecret);

  await submitCode(page, totpCode(oldSecret), "Attiva");
  // (Next's route announcer is a role="alert" too: look for the message by its text.)
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "sostituito da uno più recente" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/mfa\/enroll$/);
  expect(await factorsOf(user)).toEqual([
    expect.objectContaining({ status: "unverified" }),
  ]);

  // The newest QR code works.
  await submitCode(second, totpCode(newSecret), "Attiva");
  await expect(second).toHaveURL(/\/$/);
  await expect(homeGreeting(second, user)).toBeVisible();
});

test("a wrong code is refused at login", async ({ page }) => {
  const user = await newUser("wrong-code");
  const secret = await enrollVerifiedTotp(user);

  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/verify$/);
  await submitCode(page, wrongCode(secret), "Verifica");
  await expect(page.getByText(/Codice non valido/)).toBeVisible();
  await expect(page).toHaveURL(/\/mfa\/verify$/);

  await page.goto("/");
  await expect(page).toHaveURL(/\/mfa\/verify$/);
});

test("an aal1 session (password only) reaches no protected page", async ({
  page,
}) => {
  const user = await newUser("aal1");
  await enrollVerifiedTotp(user);
  await loginWithPassword(page, user);
  await expect(page).toHaveURL(/\/mfa\/verify$/);

  for (const [path, expected] of [
    ["/", "/mfa/verify"],
    ["/reset-password/new", "/mfa/verify?next=%2Freset-password%2Fnew"],
    ["/inbox", "/mfa/verify?next=%2Finbox"],
    ["/task", "/mfa/verify?next=%2Ftask"],
    ["/task/1", "/mfa/verify?next=%2Ftask%2F1"],
    ["/revisioni", "/mfa/verify?next=%2Frevisioni"],
  ]) {
    await page.goto(path);
    expect(currentPath(page)).toBe(expected);
    await expect(page.getByLabel("Nuova password")).toHaveCount(0);
    await expect(homeGreeting(page, user)).toHaveCount(0);
  }
});

test("/mfa/enroll does not allow a new enrollment once a factor exists", async ({
  page,
}) => {
  const user = await newUser("no-second-factor");
  const secret = await enrollVerifiedTotp(user);
  const before = await factorsOf(user);

  // With the password only: sent to the code of the existing factor.
  await loginWithPassword(page, user);
  await page.goto("/mfa/enroll");
  await expect(page).toHaveURL(/\/mfa\/verify$/);
  await expect(page.getByTestId("totp-secret")).toHaveCount(0);

  // With aal2 as well: nothing to enroll, back home.
  await submitCode(page, totpCode(secret), "Verifica");
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/mfa/enroll");
  await expect(page).toHaveURL(/\/$/);

  expect(await factorsOf(user)).toEqual(before);
});

// Asks for the link from the page and reads it from the email.
async function requestRecoveryLink(page: Page, user: TestUser) {
  await clearInbox(user);
  await page.goto("/reset-password");
  await expect(page.getByText(/in questo stesso browser/)).toBeVisible();
  await page.getByLabel("Email").fill(user.email);
  await page.getByRole("button", { name: "Invia il link" }).click();
  await expect(page.getByText(/Se l'indirizzo è registrato/)).toBeVisible();
  return recoveryLink(user);
}

async function expectInvalidLink(page: Page) {
  expect(currentPath(page)).toBe("/reset-password?errore=link");
  await expect(page.getByText(/Il link non è valido/)).toBeVisible();
}

test("password reset: the email link alone is not enough, the code is asked first (ADR-0009)", async ({
  page,
}) => {
  const user = await newUser("reset");
  const secret = await enrollVerifiedTotp(user);
  const link = await requestRecoveryLink(page, user);
  expect(new URL(link).pathname).toBe("/auth/v1/verify");

  const confirmed = page.waitForRequest(/\/auth\/confirm\?/);
  await page.goto(link);
  const confirmUrl = (await confirmed).url();
  expect(currentPath(page)).toBe("/mfa/verify?next=%2Freset-password%2Fnew");
  await expect(page.getByLabel("Nuova password")).toHaveCount(0);

  await submitCode(page, totpCode(secret), "Verifica");
  await expect(page).toHaveURL(/\/reset-password\/new$/);

  const newPassword = strongPassword();
  await page.getByLabel("Nuova password").fill(newPassword);
  await page.getByLabel("Ripeti la password").fill(newPassword);
  await page.getByRole("button", { name: "Salva la password" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(homeGreeting(page, user)).toBeVisible();

  expect(await passwordWorks(user, newPassword)).toBe(true);
  expect(await passwordWorks(user, user.password)).toBe(false);

  // Neither the code nor the link works a second time, even in the same browser.
  await page.goto(confirmUrl);
  await expectInvalidLink(page);
  await page.goto(link);
  await expectInvalidLink(page);
});

test("password reset: a link opened in another browser is refused (ADR-0010)", async ({
  page,
  browser,
}) => {
  const user = await newUser("reset-other-browser");
  await enrollVerifiedTotp(user);
  const link = await requestRecoveryLink(page, user);

  const context = await browser.newContext();
  const other = await context.newPage();
  await other.goto(link);
  await expectInvalidLink(other);
  // No session at all, not even aal1.
  await other.goto("/reset-password/new");
  expect(currentPath(other)).toBe("/login");
  await context.close();
});
