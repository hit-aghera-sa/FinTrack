// ENGINE-OWNED: e2e/access-invariants.engine.spec.ts: the access invariants (OR-02, owner 29 Nov 2026). Regenerated from
// access-contract.json before every acceptance run; never edit it. A change that breaks one fails here.
import { expect, test } from '@playwright/test';
import { ACCESS, accountFor, signIn, signInThroughForm, signOut } from './support/sign-in';

test.describe('access invariants', () => {
  test('the sign-in screen opens signed out', async ({ page }) => {
    await page.context().clearCookies();
    const res = await page.goto(ACCESS.signInPage);
    expect(res?.status() ?? 0).toBeLessThan(400);
    await expect(page).toHaveURL(new RegExp(ACCESS.signInPage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?:[?#]|$)'));
  });

  test('the first administrator signs in through the sign-in address, and the session sticks', async ({ page }) => {
    await signIn(page);
    const me = await page.request.get(ACCESS.sessionPath);
    expect(me.status()).toBe(200);
    expect(JSON.stringify(await me.json())).toContain(ACCESS.adminRole);
    await signOut(page);
    expect((await page.request.get(ACCESS.sessionPath)).status()).toBe(401);
  });

  test('the first administrator signs in through the approved form', async ({ page }) => {
    await signInThroughForm(page);
  });

  test('a wrong password is refused', async ({ page }) => {
    const admin = await accountFor(page.request);
    const res = await page.request.post(ACCESS.loginPath, { data: { email: admin.email, password: admin.password + '-wrong' } });
    expect(res.status()).toBe(401);
  });
});
