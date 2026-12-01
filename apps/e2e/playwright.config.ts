import { defineConfig, devices } from '@playwright/test';

// M6.5 committed browser regression suite (isolated e2e stack only).
// Required env (see README + ops/staging-e2e-stack.sh):
//   STAGING_BASE_URL  isolated stack entry (default http://127.0.0.1:8095)
//   E2E_DB_URL        isolated test database connection
//   E2E_DB_NAME       expected database name (default nutrichapina_test)
//   E2E_RUN_ID        set by CI for traceability (generated otherwise)
// Global setup fails closed unless the app and the DB connection target the
// same isolated test environment. Never point this at production or the
// shared staging database.
export default defineConfig({
  testDir: './tests',
  globalSetup: './setup/global-setup.ts',
  globalTeardown: './setup/global-teardown.ts',
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.STAGING_BASE_URL ?? 'http://127.0.0.1:8095',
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
