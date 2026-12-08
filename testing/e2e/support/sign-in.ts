// ENGINE-OWNED: e2e/support/sign-in.ts: the engine's sign-in for the acceptance suite (OR-02, owner 29 Nov 2026).
// Regenerated from access-contract.json before every acceptance run: never edit it, never write your own sign-in.
//   import { signIn, signInThroughForm, signOut } from '../support/sign-in';   // from e2e/features/<name>.spec.ts
//   await signIn(page);                 // the first administrator (APP_INITIAL_ADMIN_EMAIL / APP_INITIAL_ADMIN_PASSWORD)
//   await signIn(page, 'Front desk');   // a test account holding that role
// page and page.request share the session after it.
import { expect } from '@playwright/test';
import type { APIRequestContext, Page } from '@playwright/test';

export const ACCESS = {
  "signInPage": "/sign-in",
  "loginPath": "/api/auth/login",
  "logoutPath": "/api/auth/logout",
  "sessionPath": "/api/auth/me",
  "qaAccountPath": "/api/auth/qa-account",
  "emailEnv": "APP_INITIAL_ADMIN_EMAIL",
  "passwordEnv": "APP_INITIAL_ADMIN_PASSWORD",
  "adminRole": "Administrator",
  "roles": [
    "Administrator"
  ],
  "emailField": null,
  "passwordField": null,
  "submit": null
} as const;

function firstAdmin(): { email: string; password: string } {
  const email = process.env[ACCESS.emailEnv] ?? '';
  const password = process.env[ACCESS.passwordEnv] ?? '';
  if (email === '' || password === '') throw new Error(ACCESS.emailEnv + ' and ' + ACCESS.passwordEnv + ' are not set');
  return { email, password };
}

// One rule for "the same role", the kernel's own (case, spaces, underscores and hyphens do not count).
function roleKey(name: string): string {
  return name.trim().toLowerCase().replace(/[\s_-]+/g, ' ').trim();
}

function sameRole(a: string, b: string): boolean {
  return roleKey(a) === roleKey(b);
}

async function postSignIn(request: APIRequestContext, email: string, password: string): Promise<void> {
  const res = await request.post(ACCESS.loginPath, { data: { email, password } });
  if (!res.ok()) throw new Error('sign-in refused: ' + res.status() + ' ' + (await res.text()).slice(0, 300) + ' (at ' + ACCESS.loginPath + ')');
}

/** The email and password of an account holding `role`: the first administrator, or the QA test account of that role. */
export async function accountFor(request: APIRequestContext, role: string = ACCESS.adminRole): Promise<{ email: string; password: string }> {
  const admin = firstAdmin();
  if (sameRole(role, ACCESS.adminRole)) return admin;
  if (!ACCESS.roles.some((r) => sameRole(r, role))) throw new Error('"' + role + '" is not a role of this app (' + ACCESS.roles.join(', ') + ')');
  await postSignIn(request, admin.email, admin.password);
  const res = await request.post(ACCESS.qaAccountPath, { data: { role } });
  if (!res.ok()) throw new Error('no test account of the role "' + role + '": ' + res.status() + ' ' + (await res.text()).slice(0, 300));
  const body = (await res.json()) as { email?: unknown };
  if (typeof body.email !== 'string') throw new Error('no test account of the role "' + role + '": the answer named no email');
  return { email: body.email, password: admin.password };
}

/** Signs `page` in as `role` through the sign-in address. */
export async function signIn(page: Page, role: string = ACCESS.adminRole): Promise<{ email: string }> {
  const account = await accountFor(page.request, role);
  await postSignIn(page.request, account.email, account.password);
  return { email: account.email };
}

/** Signs in through the approved sign-in FORM as `role`, with the fields the contract bound. */
export async function signInThroughForm(page: Page, role: string = ACCESS.adminRole): Promise<{ email: string }> {
  if (ACCESS.emailField === null || ACCESS.passwordField === null || ACCESS.submit === null) {
    throw new Error('the approved sign-in screen ' + ACCESS.signInPage + ' has no email and password form the contract could bind');
  }
  const account = await accountFor(page.request, role);
  await page.context().clearCookies();
  await page.goto(ACCESS.signInPage);
  await page.locator(ACCESS.emailField).first().fill(account.email);
  await page.locator(ACCESS.passwordField).first().fill(account.password);
  await page.locator(ACCESS.submit).first().click();
  await expect.poll(async () => (await page.request.get(ACCESS.sessionPath)).status(), { timeout: 15000 }).toBe(200);
  return { email: account.email };
}

/** Signs out through the sign-out address. */
export async function signOut(page: Page): Promise<void> {
  await page.request.post(ACCESS.logoutPath);
}
