import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
});

test('reviewer resolves a seeded case in the standalone demo', async ({ page }) => {
  await page.goto('/queue');
  await expect(page.getByTestId('mode-badge')).toHaveText(/Demo mode/);
  const first = page.getByTestId('case-row').first();
  await expect(first).toContainText('High');
  await first.click();

  await expect(page.getByTestId('simulated-alert')).toBeVisible();
  await page.getByTestId('assign-me').click();
  const form = page.getByTestId('resolve-form');
  await form.getByRole('radio', { name: /Manipulated media/ }).click();
  await form.getByLabel('Public rationale').fill('Demo check: portrait is generated; no outlet published it.');
  await form.getByRole('button', { name: 'Resolve case' }).click();

  await expect(page.getByTestId('resolution')).toContainText('Manipulated media');
  await expect(page.getByTestId('audit-timeline')).toContainText('resolved the case');

  await page.goto('/queue');
  await page.getByRole('tab', { name: /Resolved/ }).click();
  await expect(page.getByTestId('case-row')).toHaveCount(2);
});

test('new text scan → simulated report → fact-check request → appears in queue', async ({ page }) => {
  await page.goto('/scans');
  await page.getByTestId('new-scan').click();
  await page.getByRole('tab', { name: 'Text' }).click();
  await page.getByLabel('Claim or post text').fill('A viral post quotes a minister saying something outrageous (demo-quote).');
  await page.getByRole('button', { name: 'Scan text' }).click();

  const report = page.getByTestId('scan-report');
  await expect(report.getByTestId('scan-progress')).toBeVisible();
  await expect(report.getByText('Inconclusive')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByTestId('simulated-alert')).toBeVisible();

  await page.getByTestId('request-fact-check').click();
  await page.getByLabel('Note for reviewers').fill('Shared by a family member');
  await page.getByTestId('confirm-fact-check').click();
  await expect(page.getByTestId('case-summary')).toContainText('Awaiting review');

  await page.goto('/queue');
  await expect(page.getByTestId('case-row').filter({ hasText: 'minister' })).toBeVisible();
});

test('demo feed renders scannable demonstration content', async ({ page }) => {
  await page.goto('/demo-feed');
  await expect(page.locator('[data-vf-post]')).toHaveCount(5);
  const img = page.locator('img[src*="vf-demo-portrait"]');
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);
});

test('subscription: submitter upgrades through the demo checkout', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('combobox', { name: 'Demo identity' }).first().click();
  await page.getByRole('option', { name: /Sam Submitter/ }).click();
  await page.goto('/subscription');
  await expect(page.getByTestId('current-plan')).toHaveText(/Free Plan/);
  await expect(page.getByTestId('demo-billing-note')).toBeVisible();
  await page.getByRole('radio', { name: 'Annual' }).click();
  await page.getByTestId('choose-pro').click();
  await expect(page.getByTestId('checkout')).toContainText('Annual');
  await page.getByTestId('confirm-checkout').click();
  await expect(page.getByTestId('checkout-success')).toContainText('You’re on Pro');
  await page.goto('/subscription');
  await expect(page.getByTestId('current-plan')).toHaveText(/Pro Plan/);
  await page.getByRole('button', { name: 'Cancel Subscription' }).click();
  await page.getByTestId('confirm-cancel').click();
  await expect(page.getByTestId('resume-subscription')).toBeVisible();
});

test('demo feed inline warning opens a simulated report', async ({ page }) => {
  await page.goto('/demo-feed');
  const post = page.locator('[data-vf-post="portrait"]');
  await expect(post.getByTestId('inline-pill')).toHaveText(/Suspicious Content Detected/);
  await post.getByTestId('inline-card').click();
  await expect(page.getByTestId('scan-report')).toBeVisible();
  await expect(page.getByTestId('simulated-alert')).toBeVisible();
  await expect(page.getByTestId('result-headline').or(page.getByText('Signs of AI generation')).first()).toBeVisible({ timeout: 10_000 });
});

test('admin analytics: KPIs, drill-downs, filters and access control', async ({ page }) => {
  await page.goto('/admin');
  await expect(page.getByTestId('admin-forbidden')).toBeVisible(); // reviewer is the default demo identity
  await page.getByRole('button', { name: /Switch demo identity to Avery Admin/ }).click();

  await expect(page.getByRole('heading', { name: 'Analytics Overview' })).toBeVisible();
  await expect(page.getByTestId('data-source')).toContainText('Demo data');
  await expect(page.getByTestId('kpi-total-scans')).toContainText(/\d{1,3},\d{3}/);
  await expect(page.getByTestId('scan-activity-chart')).toBeVisible();
  await expect(page.getByTestId('detection-chart')).toBeVisible();
  await expect(page.getByTestId('activity-table')).toBeVisible();

  // Interval control re-aggregates via the URL.
  await page.getByRole('radio', { name: 'Weekly' }).click();
  await expect(page).toHaveURL(/interval=week/);

  // Content-type drill-down opens Scan Analytics filtered to that type.
  await page.getByTestId('type-donut-video').click();
  await expect(page.getByRole('heading', { name: 'Scan Analytics' })).toBeVisible();
  await expect(page.getByText('Type: Video')).toBeVisible();

  // Pending reviews card opens the filtered Fact-Check Queue inside the admin shell.
  await page.getByRole('link', { name: 'Dashboard' }).click();
  await page.getByTestId('kpi-pending-reviews').click();
  await expect(page).toHaveURL(/\/admin\/reviews\?status=open/);
  await expect(page.getByRole('heading', { name: 'Fact-Check Queue' })).toBeVisible();

  // Alerts lead to System Health jobs.
  await page.goto('/admin/system?jobs=failed#jobs');
  await expect(page.getByTestId('jobs-table')).toBeVisible();

  // CSV export downloads.
  await page.goto('/admin');
  await page.getByTestId('export-button').click();
  const download = page.waitForEvent('download');
  await page.getByTestId('export-csv').click();
  expect((await download).suggestedFilename()).toMatch(/^verifyfeed-analytics-.*\.csv$/);
});
