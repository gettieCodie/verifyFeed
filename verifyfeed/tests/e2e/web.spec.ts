import { expect, test } from '@playwright/test';

test('landing page has every section and no blockchain or crypto claims', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Verify what you see\.\s*Trust what you share\./);
  await expect(page.getByRole('link', { name: /Add to Chrome/ })).toBeVisible();
  for (const id of ['product', 'how', 'pricing', 'faq']) await expect(page.locator(`#${id}`)).toHaveCount(1);
  // Real VerifyFeed components render the previews, labelled as simulated.
  await page.locator('#detailed-report').scrollIntoViewIfNeeded();
  await expect(page.getByTestId('scan-report').first()).toBeVisible();
  await expect(page.getByTestId('simulated-alert').first()).toBeVisible();
  const text = (await page.locator('body').innerText()).toLowerCase();
  for (const word of ['blockchain', 'crypto', 'wallet', 'token', 'nft', 'web3', 'on-chain']) expect(text).not.toContain(word);
});

test('pricing links paid plans to the dashboard checkout and states demo billing', async ({ page }) => {
  await page.goto('/pricing/');
  await expect(page.getByTestId('plan-pro')).toContainText('₱199');
  await page.getByRole('radio', { name: 'Annual' }).click();
  await expect(page.getByTestId('plan-pro')).toContainText('₱1,990');
  await expect(page.getByRole('link', { name: 'Upgrade to Pro' })).toHaveAttribute('href', 'http://localhost:4174/subscription/checkout/pro?interval=year');
  await expect(page.getByTestId('demo-billing-note')).toContainText('No payment details are collected');
  await expect(page.getByTestId('plan-team')).toContainText('Custom');
});
