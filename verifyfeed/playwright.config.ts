import { defineConfig, devices } from '@playwright/test';

/**
 * Projects:
 *  - dashboard-demo: standalone demo build (no backend)
 *  - connected:      real FastAPI (real analysis mode) + dashboard dev server
 *  - extension:      the built MV3 extension loaded unpacked into Chromium
 *  - web:            the Next.js marketing site (static export)
 *
 * The demo dashboard uses port 4174 so a running `npm run demo` (4173) is never reused.
 *
 * Build the extension first: `npm run build:extension`.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'dashboard-demo', testMatch: /dashboard-demo\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:4174' } },
    { name: 'connected', testMatch: /connected\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:5174' } },
    { name: 'extension', testMatch: /extension\.spec\.ts/ },
    { name: 'web', testMatch: /web\.spec\.ts/, use: { ...devices['Desktop Chrome'], baseURL: 'http://localhost:3100' } },
  ],
  webServer: [
    {
      command: 'npm run build -w @verifyfeed/web && node scripts/serve-static.mjs apps/web/out 3100',
      env: { NEXT_TELEMETRY_DISABLED: '1', NEXT_PUBLIC_DASHBOARD_URL: 'http://localhost:4174' },
      url: 'http://localhost:3100',
      reuseExistingServer: false,
      timeout: 240_000,
    },
    {
      command: 'npm run build:demo -w @verifyfeed/dashboard && npx vite preview --mode demo --outDir dist-demo --port 4174 --strictPort',
      cwd: 'apps/dashboard',
      url: 'http://localhost:4174',
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'node tests/e2e/start-api.mjs',
      url: 'http://localhost:8010/api/v1/health',
      reuseExistingServer: false,
      timeout: 180_000,
    },
    {
      command: 'npx vite --port 5174 --strictPort',
      cwd: 'apps/dashboard',
      env: { VITE_VERIFYFEED_MODE: 'connected', VITE_API_BASE_URL: 'http://localhost:8010' },
      url: 'http://localhost:5174',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
