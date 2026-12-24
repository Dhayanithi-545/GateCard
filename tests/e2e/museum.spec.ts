import { expect, test, type Page } from '@playwright/test';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const cards = readdirSync('src/content/inventions').map((f) => JSON.parse(readFileSync(join('src/content/inventions', f), 'utf8')));
const ids: string[] = cards.map((c) => c.id);

async function thirdPartyRequests(page: Page, path: string) {
  const foreign: string[] = [];
  page.on('request', (r) => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) foreign.push(r.url()); });
  await page.goto(path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  return foreign;
}

test.describe('museum pages', () => {
  test('no third-party requests on page load (home, catalogue, every card)', async ({ page }) => {
    test.setTimeout(300_000);
    for (const p of ['', 'catalogue/', 'halls/', 'method/', ...ids.map((id) => `cards/${id}/`)]) {
      expect({ page: p, foreign: await thirdPartyRequests(page, p) }).toEqual({ page: p, foreign: [] });
    }
  });

  test('every page carries a CSP and every editorial card says "Editorial demo"; no fake counts anywhere', async ({ page }) => {
    test.setTimeout(300_000);
    for (const id of ids) {
      await page.goto(`cards/${id}/`);
      const csp = await page.locator('meta[http-equiv="content-security-policy"]').getAttribute('content');
      expect(csp).toMatch(/script-src 'self'/);
      expect(csp).toMatch(/object-src 'none'/);
      await expect(page.locator('[data-demo-badge]')).toHaveText('Editorial demo');
      const text = await page.locator('body').innerText();
      expect(text).not.toMatch(/\b\d[\d,.]*\s*(likes?|followers?|views?|upvotes?|ratings?)\b/i);
    }
  });

  test('browse: halls to a room to a card', async ({ page }) => {
    await page.goto('');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every invention has six gates.');
    await page.getByRole('link', { name: 'Enter the halls' }).click();
    await page.getByRole('link', { name: 'Climate inventions' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Climate inventions');
    await page.getByRole('link', { name: 'The Fog Shelter' }).first().click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('The Fog Shelter');
  });

  test('search is typo tolerant', async ({ page }) => {
    await page.goto('catalogue/');
    await page.getByLabel('Search exhibits').fill('sheltar');
    await expect(page.locator('[data-result-note]')).toContainText('match');
    await expect(page.locator('[data-card-id="fog-shelter"]')).toBeVisible();
    await expect(page.locator('[data-card-id="space-elevator"]')).toBeHidden();
    await page.getByLabel('Search exhibits').fill('nanotub');
    await expect(page.locator('[data-card-id="space-elevator"]')).toBeVisible();
  });

  test('interactive card: diagram parts, step-through, sandbox and calculator', async ({ page }) => {
    await page.goto('cards/footstep-doormat/');
    // Sandbox: open the energy gate and the derived verdict changes, the official one does not.
    const sandbox = page.locator('.sandbox');
    await sandbox.scrollIntoViewIfNeeded();
    await expect(sandbox.locator('.verdict').first()).toHaveText('Speculative');
    const energy = sandbox.getByRole('button', { name: /^Energy: Closed/ });
    await energy.click(); // closed -> ajar
    await expect(sandbox.locator('.sandbox-verdict .verdict').nth(1)).toHaveText('Engineering extrapolation');
    await expect(page.locator('.art-hero .verdict').first()).toHaveText('Speculative');
    // Calculator: change steps per day, output updates deterministically.
    const calc = page.locator('#budget');
    await calc.scrollIntoViewIfNeeded();
    await expect(calc.locator('.calc-out.key .v')).toContainText('415');
    await expect(page.locator('astro-island[component-url*="EnergyCalculator"]')).not.toHaveAttribute('ssr', /.*/); // hydrated
    await calc.getByRole('spinbutton', { name: /Steps on the mat per day/ }).fill('20000');
    await expect(calc.locator('.calc-out.key .v')).toContainText('0.83');
    // Diagram: pick a part from the list and its role is explained.
    const fig = page.locator('#how figure').first();
    await fig.scrollIntoViewIfNeeded();
    await fig.getByRole('button', { name: 'Sprung top plate' }).click();
    await expect(fig.locator('.part-info')).toContainText('Moves a few millimetres');
    await fig.getByRole('tab', { name: /step by step/ }).click();
    await expect(fig.locator('output')).toContainText('Step 1 of');
  });
});

test.describe('local-first studio', () => {
  test('collect, remix, export, clear, import: lineage intact', async ({ page }) => {
    page.on('dialog', (d) => d.accept());
    await page.goto('cards/fog-shelter/');
    await page.getByRole('button', { name: 'Collect' }).first().click();
    await expect(page.locator('[data-tray-count]')).toHaveText('1');

    await page.getByRole('link', { name: 'Remix this card' }).click();
    await expect(page.getByText(/Remix of\s+The Fog Shelter, version 1/).first()).toBeVisible();
    await page.getByLabel('Title', { exact: true }).fill('The Fog Shelter, planter edition');
    await expect(page.getByText(/Saved in this browser at/)).toBeVisible({ timeout: 10_000 });

    await page.goto('studio/');
    const row = page.locator('[data-draft-id]').filter({ hasText: 'planter edition' });
    await expect(row).toBeVisible();
    await expect(row.locator('[data-lineage]')).toContainText('Remix of The Fog Shelter v1');
    await expect(page.locator('.shelf-card')).toHaveCount(1);

    const [download] = await Promise.all([page.waitForEvent('download'), page.locator('[data-export]').click()]);
    const file = join(tmpdir(), `gatecard-e2e-${Date.now()}.gatecard.json`);
    await download.saveAs(file);
    const bundle = JSON.parse(readFileSync(file, 'utf8'));
    expect(bundle.format).toBe('gatecard-bundle');
    expect(bundle.drafts[0].card.lineage.parent.id).toBe('fog-shelter');

    await page.getByRole('button', { name: "Erase this browser's studio" }).click();
    await expect(page.locator('[data-draft-id]')).toHaveCount(0);
    await expect(page.locator('[data-tray-count]')).toBeHidden();
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    await page.reload();
    await expect(page.locator('[data-draft-id]')).toHaveCount(0);

    await page.locator('[data-import]').setInputFiles(file);
    await expect(page.locator('[data-import-report]')).toContainText('2 items imported');
    const back = page.locator('[data-draft-id]').filter({ hasText: 'planter edition' });
    await expect(back.locator('[data-lineage]')).toContainText('Remix of The Fog Shelter v1');
    await expect(page.locator('.shelf-card')).toHaveCount(1);
    await back.getByRole('link', { name: 'View' }).click();
    await expect(page.locator('[data-lineage]')).toContainText('Remix of The Fog Shelter, version 1, by GateCard editorial desk');
  });

  test('a hostile import executes nothing and reports problems', async ({ page }) => {
    let fired = false;
    page.on('dialog', async (d) => { if (/pwned/.test(d.message())) fired = true; await d.accept(); });
    const base = cards.find((c) => c.id === 'fog-shelter');
    const evil = { ...base, id: 'evil-import', status: 'draft', title: '<img src=x onerror="window.__pwned=1;alert(\'pwned\')">',
      principle: '[click me](javascript:alert("pwned")) <script>window.__pwned=1</script> <svg onload="alert(\'pwned\')"></svg>' };
    const bundle = { format: 'gatecard-bundle', formatVersion: 1, exportedAt: 'x', drafts: [{ card: evil, state: 'draft' }, { card: { nope: true } }], collections: [], watch: [],
      images: [{ id: 'img-evil1', dataUrl: 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoInB3bmVkIik+' }] };
    const file = join(tmpdir(), `gatecard-evil-${Date.now()}.json`);
    writeFileSync(file, JSON.stringify(bundle));
    await page.goto('studio/');
    await page.locator('[data-import]').setInputFiles(file);
    await expect(page.locator('[data-import-report]')).toContainText('problems');
    await page.goto('studio/view/?id=evil-import');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('<img src=x');
    await page.getByRole('link', { name: 'click me' }).count().then((n) => expect(n).toBe(0));
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    expect(fired).toBe(false);
  });
});

test.describe('resilience', () => {
  test('360 px wide: no horizontal scroll', async ({ browser }) => {
    test.setTimeout(300_000);
    const ctx = await browser.newContext({ viewport: { width: 360, height: 780 } });
    const page = await ctx.newPage();
    for (const p of ['', 'halls/', 'catalogue/', 'method/', 'studio/', 'studio/edit/', ...ids.map((id) => `cards/${id}/`)]) {
      await page.goto(p, { waitUntil: 'networkidle' });
      const w = await page.evaluate(() => document.documentElement.scrollWidth);
      expect({ page: p, scrollWidth: w }).toEqual({ page: p, scrollWidth: 360 });
    }
    await ctx.close();
  });

  test('pages render their full content with JavaScript disabled', async ({ browser }) => {
    test.setTimeout(300_000);
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const page = await ctx.newPage();
    await page.goto('');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('.halls .hall')).toHaveCount(6);
    await page.goto('catalogue/');
    await expect(page.locator('[data-card-id]')).toHaveCount(ids.length);
    for (const id of ids) {
      await page.goto(`cards/${id}/`);
      await expect(page.locator('#how svg').first()).toBeVisible();
      await expect(page.locator('#ledger .claim').first()).toBeVisible();
      await expect(page.locator('.gate-detail')).toHaveCount(6);
      await expect(page.locator('#references .refs li').first()).toBeVisible();
    }
    await ctx.close();
  });
});
