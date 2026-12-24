import { expect, test } from '@playwright/test';

test.describe('sign in', () => {
  test('every page header offers Sign in, linking to the account page with a return path', async ({ page }) => {
    for (const p of ['', 'catalogue/', 'cards/fog-shelter/', 'studio/']) {
      await page.goto(p);
      const link = page.locator('[data-signin]');
      await expect(link).toHaveText('Sign in');
      await expect(link).toHaveAttribute('href', /\/GateCard\/account\/(\?next=|$)/); // plain link before hydration
      await expect(link).toHaveAttribute('href', /\/GateCard\/account\/\?next=/);
    }
  });

  test('mobile: Sign in is in the menu', async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
    const page = await ctx.newPage();
    await page.goto('');
    await page.getByRole('button', { name: 'Menu' }).click();
    await expect(page.locator('[data-signin]')).toBeVisible();
    await ctx.close();
  });

  test('without accounts configured, the account page explains the fallback', async ({ page }) => {
    await page.goto('account/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Sign in');
    await expect(page.locator('[data-account-off]')).toContainText('saved in this browser');
  });

  test('with a (mocked) provider: form renders, sends the magic link back to where you came from', async ({ page }) => {
    await page.addInitScript(() => {
      const calls: unknown[] = [];
      (window as unknown as Record<string, unknown>).__authCalls = calls;
      (window as unknown as Record<string, unknown>).__GATECARD_TEST_PROVIDERS__ = {
        provider: undefined,
        signedIn: false,
        cloudStatus: 'signed-out',
        cloud: {
          signInWithEmail: async (email: string, redirectTo: string) => { calls.push({ email, redirectTo }); },
          signInWithGitHub: async (redirectTo: string) => { calls.push({ github: redirectTo }); },
          user: async () => null,
          signOut: async () => {},
        },
      };
    });
    await page.goto('account/?next=%2FGateCard%2Fcards%2Ffog-shelter%2F');
    await expect(page.locator('[data-account-form]')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Continue with GitHub' })).toBeVisible();
    await page.getByLabel('Email address').fill('visitor@example.org');
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    await expect(page.locator('[data-account-sent]')).toContainText('Check your email');
    const calls = await page.evaluate(() => (window as unknown as { __authCalls: { email: string; redirectTo: string }[] }).__authCalls);
    expect(calls[0].email).toBe('visitor@example.org');
    expect(new URL(calls[0].redirectTo).pathname).toBe('/GateCard/cards/fog-shelter/');
  });

  test('a hostile next= parameter cannot redirect off-site', async ({ page }) => {
    await page.addInitScript(() => {
      const calls: unknown[] = [];
      (window as unknown as Record<string, unknown>).__authCalls = calls;
      (window as unknown as Record<string, unknown>).__GATECARD_TEST_PROVIDERS__ = {
        signedIn: false, cloudStatus: 'signed-out',
        cloud: { signInWithEmail: async (email: string, redirectTo: string) => { calls.push({ email, redirectTo }); }, signInWithGitHub: async () => {}, user: async () => null, signOut: async () => {} },
      };
    });
    await page.goto('account/?next=' + encodeURIComponent('//evil.example/phish'));
    await page.getByLabel('Email address').fill('a@b.org');
    await page.getByRole('button', { name: 'Email me a sign-in link' }).click();
    const calls = await page.evaluate(() => (window as unknown as { __authCalls: { redirectTo: string }[] }).__authCalls);
    const u = new URL(calls[0].redirectTo);
    expect(u.hostname).toBe('localhost');
    expect(u.pathname).toBe('/GateCard/studio/');
  });

  test('signed in (mocked): header shows the handle with a menu', async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as Record<string, unknown>).__GATECARD_TEST_PROVIDERS__ = {
        signedIn: true, cloudStatus: 'ready',
        cloud: { user: async () => ({ id: 'u1', email: 'a@b.org', handle: 'asha', isModerator: true }), signOut: async () => {}, signInWithEmail: async () => {}, signInWithGitHub: async () => {} },
      };
    });
    await page.goto('');
    await page.locator('[data-account]').click();
    await expect(page.getByRole('menuitem', { name: 'My studio' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Moderation' })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: 'Sign out' })).toBeVisible();
    await expect(page.locator('[data-account]')).toContainText('@asha');
  });
});
