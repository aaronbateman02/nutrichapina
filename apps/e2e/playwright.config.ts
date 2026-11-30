import { defineConfig, devices } from '@playwright/test';

// M6.5 committed browser regression suite (staging only, fictional data).
// Requires a running staging stack:
//   STAGING_BASE_URL  e.g. https://staging.nutrichapina.com (default http://localhost:8080)
//   E2E_DB_URL        postgres connection used ONLY to verify email + clean e2e.play.* rows
// Run:  npm run test   (from apps/e2e, after `npx playwright install chromium`)
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.STAGING_BASE_URL ?? 'http://localhost:8080',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    locale: 'en-US',
  },
  projects: [
    { name: 'desktop-en', use: { ...devices['Desktop Chrome'], locale: 'en-US' } },
    { name: 'desktop-es', use: { ...devices['Desktop Chrome'], locale: 'es-ES' } },
    { name: 'mobile-en', use: { ...devices['Pixel 5'] } },
  ],
});
