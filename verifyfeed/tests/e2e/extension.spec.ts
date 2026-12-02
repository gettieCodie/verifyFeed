import { type BrowserContext, chromium, expect, test as base, type Worker } from '@playwright/test';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const EXT_DIR = resolve('apps/extension/.output/chrome-mv3');

const test = base.extend<{ context: BrowserContext; worker: Worker; extensionId: string }>({
  // eslint-disable-next-line no-empty-pattern
  context: async ({}, use) => {
    if (!existsSync(join(EXT_DIR, 'manifest.json'))) throw new Error('Build the extension first: npm run build:extension');
    const context = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'vf-ext-')), {
      channel: 'chromium',
      args: [`--disable-extensions-except=${EXT_DIR}`, `--load-extension=${EXT_DIR}`],
    });
    await use(context);
    await context.close();
  },
  // The MV3 worker registers asynchronously after launch; wait for it.
  worker: async ({ context }, use) => {
    await use(context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker')));
  },
  extensionId: async ({ worker }, use) => {
    await use(new URL(worker.url()).host);
  },
});

test('service worker boots and the manifest is least-privilege MV3', async ({ worker }) => {
  const manifest = await worker.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.manifest_version).toBe(3);
  expect(manifest.host_permissions ?? []).toEqual([]);
  expect(manifest.content_scripts ?? []).toEqual([]);
  expect(manifest.permissions).toEqual(expect.arrayContaining(['activeTab', 'contextMenus', 'storage', 'sidePanel', 'scripting']));
});

test('popup scans a claim in demo mode, labels it simulated, and requests a fact-check', async ({ context, extensionId }) => {
  const page = await context.newPage();
  await page.goto(`chrome-extension://${extensionId}/popup.html`);
  await expect(page.getByTestId('mode-badge')).toHaveText(/Demo mode/);

  await expect(page.getByRole('heading', { name: 'Check this content?' })).toBeVisible();
  for (const kind of ['image', 'video', 'audio', 'text']) await expect(page.getByTestId(`scan-type-${kind}`)).toBeVisible();
  await expect(page.getByTestId('scans-left')).toHaveText(/free scans left/);
  const before = Number((await page.getByTestId('scans-left').textContent())!.match(/\d+/)![0]);

  await page.getByTestId('scan-type-text').click();
  await page.getByLabel('Claim or post text').fill('A post says the mayor resigned today (demo-quote)');
  await page.getByRole('button', { name: 'Scan Text' }).click();
  const report = page.getByTestId('scan-report');
  await expect(report.getByText('Inconclusive')).toBeVisible({ timeout: 10_000 });
  await expect(report.getByTestId('simulated-alert')).toBeVisible();

  await page.getByTestId('ext-request-fact-check').click();
  await page.getByTestId('ext-confirm-fact-check').click();
  await expect(page.getByText('Sent to fact-checkers')).toBeVisible();
  await expect(page.getByTestId('scans-left')).toHaveText(new RegExp(`${before - 1} free scans left`));

  // Full-page report and history read the same storage.
  const history = await context.newPage();
  await history.goto(`chrome-extension://${extensionId}/report.html#/history`);
  const row = history.getByTestId('scan-row').filter({ hasText: 'mayor resigned' });
  await expect(row).toBeVisible();
  await row.click();
  await expect(history.getByTestId('case-summary')).toContainText('Awaiting review');

  // Subscription page and demo checkout inside the extension.
  await history.goto(`chrome-extension://${extensionId}/report.html#/subscription`);
  await expect(history.getByTestId('current-plan')).toHaveText(/Free Plan/);
  await history.getByTestId('choose-pro').click();
  await history.getByTestId('confirm-checkout').click();
  await expect(history.getByTestId('checkout-success')).toContainText('Pro');
});

test('side panel and options pages render', async ({ context, extensionId }) => {
  const panel = await context.newPage();
  await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
  await expect(panel.getByText('Recent scans')).toBeVisible();

  const options = await context.newPage();
  await options.goto(`chrome-extension://${extensionId}/options.html`);
  await expect(options.getByTestId('mode-demo')).toHaveAttribute('aria-checked', 'true');
  await expect(options.getByRole('heading', { name: 'Demo data' })).toBeVisible();
});

test('the MV3 service worker has no DOM', async ({ worker }) => {
  const hasDom = await worker.evaluate(() => typeof (globalThis as { document?: unknown }).document !== 'undefined');
  expect(hasDom).toBe(false);
});
