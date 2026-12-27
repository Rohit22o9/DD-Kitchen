import { defineConfig } from '@playwright/test';
import settings from './e2e/settings.cjs';

const { WEB, WEB_PORT, API } = settings;

/**
 * Runs the production build in a real browser against the real API.
 * PW_CHANNEL=chrome (or msedge) uses an installed browser instead of the downloaded one.
 */
export default defineConfig({
  testDir: './e2e',
  workers: 4, // files run side by side; tests in one file run in order
  retries: 0,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: WEB,
    channel: process.env.PW_CHANNEL || undefined,
    locale: 'en-AU',
    timezoneId: 'Australia/Sydney', // not Perth on purpose: times must still be Perth times
    actionTimeout: 8_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    { command: 'node ../frontend/e2e/server.cjs', cwd: '../backend', url: `${API}/health`, timeout: 90_000, reuseExistingServer: false },
    {
      command: `npx vite build --outDir dist-e2e --emptyOutDir --logLevel warn && npx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      url: WEB,
      timeout: 90_000,
      reuseExistingServer: false,
      env: { VITE_API_BASE_URL: API },
    },
  ],
});
