import { expect, type APIRequestContext, test } from '@playwright/test';

/**
 * Connected mode against the real API (ANALYSIS_MODE=real). The submitter
 * calls the API exactly as the extension's HttpClient does; the reviewer uses
 * the dashboard; both see the same records.
 */
const API = 'http://localhost:8010/api/v1';
const PASSWORD = 'e2e-password-123';

async function token(request: APIRequestContext, email: string) {
  const res = await request.post(`${API}/auth/login`, { data: { email, password: PASSWORD, client: 'extension' } });
  expect(res.ok()).toBeTruthy();
  return (await res.json()).token as string;
}

test('submitter scan + fact-check request syncs to reviewer dashboard and back', async ({ page, request }) => {
  const submitter = { Authorization: `Bearer ${await token(request, 'submitter@verifyfeed.test')}` };

  // 1. "Extension" submits a claim and asks for a fact-check.
  const claim = `Connected E2E claim ${Date.now()}: the bridge collapsed this morning`;
  const created = await request.post(`${API}/scans`, { headers: submitter, data: { source_type: 'text', text: claim, page_url: 'https://social.example.org/post/1' } });
  expect(created.status()).toBe(202);
  const scanId = (await created.json()).id as string;
  await expect
    .poll(async () => (await (await request.get(`${API}/scans/${scanId}`, { headers: submitter })).json()).status)
    .toBe('completed');
  const scan = await (await request.get(`${API}/scans/${scanId}`, { headers: submitter })).json();
  expect(scan.mode).toBe('real');
  expect(scan.simulated).toBe(false);
  expect(scan.assessment).toBe('insufficient_evidence'); // honest: no evaluated text detector
  const fc = await request.post(`${API}/scans/${scanId}/fact-check`, { headers: submitter, data: { note: 'Is this real?' } });
  expect(fc.status()).toBe(201);

  // 2. Reviewer signs in to the dashboard and resolves it.
  await page.goto('/login');
  await page.getByLabel('Email').fill('reviewer@verifyfeed.test');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Welcome back, Riley/)).toBeVisible();
  await page.goto('/queue');
  await expect(page.getByRole('heading', { name: 'Fact-Check Queue' })).toBeVisible();
  await expect(page.getByTestId('mode-badge')).toHaveText(/real analysis/);
  await page.getByTestId('case-row').filter({ hasText: 'bridge collapsed' }).click();
  await expect(page.getByTestId('simulated-alert')).toHaveCount(0);
  await expect(page.getByText('Insufficient evidence')).toBeVisible();
  await page.getByTestId('assign-me').click();
  const form = page.getByTestId('resolve-form');
  await form.getByRole('radio', { name: /^False/ }).click();
  await form.getByLabel('Public rationale').fill('City transport authority confirms the bridge is open; photo is from 2019.');
  await form.getByRole('button', { name: 'Resolve case' }).click();
  await expect(page.getByTestId('resolution')).toContainText('False');

  // 3. The submitter's view (extension) shows the reviewer's resolution.
  const after = await (await request.get(`${API}/scans/${scanId}`, { headers: submitter })).json();
  expect(after.case.status).toBe('resolved');
  expect(after.case.resolution).toBe('false');

  // 4. The resolution is in the audit log.
  const admin = { Authorization: `Bearer ${await token(request, 'admin@verifyfeed.test')}` };
  const audit = await (await request.get(`${API}/audit`, { headers: admin })).json();
  expect(audit.items.some((e: { action: string; data: { resolution?: string } }) => e.action === 'case.resolved' && e.data.resolution === 'false')).toBe(true);
});

test('real-mode image upload runs real detectors and shows no simulated labels', async ({ page, request }) => {
  const submitterToken = await token(request, 'submitter@verifyfeed.test');
  // 1×1 PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYPj/HwADAgH/eL9GtQAAAABJRU5ErkJggg==', 'base64');
  const res = await request.post(`${API}/scans/upload`, {
    headers: { Authorization: `Bearer ${submitterToken}` },
    multipart: { file: { name: 'photo.png', mimeType: 'image/png', buffer: png } },
  });
  expect(res.status()).toBe(202);
  const id = (await res.json()).id;

  await page.goto('/login');
  await page.getByLabel('Email').fill('submitter@verifyfeed.test');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Welcome back, Sam/)).toBeVisible(); // signed in (home)
  await page.goto(`/scans/${id}`);
  const report = page.getByTestId('scan-report');
  await expect(report.getByTestId('simulated-badge')).toHaveCount(0);
  await report.getByRole('tab', { name: 'Sources' }).click();
  await expect(report.getByText('Error level analysis map').first()).toBeVisible();
  // Free plan: detector provenance is withheld by the server.
  await report.getByRole('tab', { name: /Details/ }).click();
  await expect(report.getByTestId('details-locked')).toBeVisible();

  // Upgrade through the dashboard's demo checkout; the server then returns the full report.
  await page.goto('/subscription');
  await expect(page.getByTestId('current-plan')).toHaveText(/Free Plan/);
  await page.getByTestId('choose-pro').click();
  await page.getByTestId('confirm-checkout').click();
  await expect(page.getByTestId('checkout-success')).toContainText('Pro');
  await page.goto(`/scans/${id}`);
  await page.getByTestId('scan-report').getByRole('tab', { name: 'Details' }).click();
  await expect(page.getByRole('button', { name: /Pretrained synthetic-image classifier/ })).toBeVisible(); // listed, reported unavailable
  const sub = await (await request.get(`${API}/billing/subscription`, { headers: { Authorization: `Bearer ${submitterToken}` } })).json();
  expect(sub.plan.id).toBe('pro');
  expect(sub.billing_mode).toBe('demo');
});

test('admin analytics use live data and are refused to reviewers by the API', async ({ page, request }) => {
  const reviewer = { Authorization: `Bearer ${await token(request, 'reviewer@verifyfeed.test')}` };
  expect((await request.get(`${API}/admin/analytics`, { headers: reviewer })).status()).toBe(403);
  const admin = { Authorization: `Bearer ${await token(request, 'admin@verifyfeed.test')}` };
  const live = await (await request.get(`${API}/admin/analytics`, { headers: admin })).json();
  expect(live.data_source).toBe('live');

  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@verifyfeed.test');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText(/Welcome back, Avery/)).toBeVisible();
  await page.getByRole('link', { name: 'Admin analytics' }).click();
  await expect(page.getByRole('heading', { name: 'Analytics Overview' })).toBeVisible();
  await expect(page.getByTestId('data-source')).toContainText('Live data');
  await expect(page.getByTestId('kpi-total-scans')).toContainText(String(live.kpis.total_scans.value));
});
