/* global process */
import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * Interactive video on published pages: real Chromium against the real Vite app on /p/<slug>.
 * Only the network edge is faked (Supabase REST, the lead-capture function and the video file); the page, player, cue layer,
 * form and event code are the production ones.
 *   npx playwright test --config=playwright.interactive.config.js
 * Set PW_CHROME=/path/to/chrome to use an installed browser instead of Playwright's download.
 */
const PORT = Number(process.env.IV_PORT || 3197);
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: ['**/interactive-video.spec.js'],
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  outputDir: join(tmpdir(), 'interactive-video-e2e'), // never inside the repo (the tracked test-results folder must stay untouched)
  reporter: [['line']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    ...devices['Desktop Chrome'],
    launchOptions: { ...(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {}), args: ['--autoplay-policy=no-user-gesture-required', '--no-sandbox'] },
  },
  webServer: {
    command: `npx vite --port ${PORT} --host 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { VITE_SUPABASE_URL: 'https://stub.supabase.test', VITE_SUPABASE_ANON_KEY: 'stub-anon-key' },
  },
});
