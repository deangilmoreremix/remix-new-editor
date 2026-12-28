/* global process */
// Video Pages browser checks against THIS repo's Vite dev server with stand-in services (see e2e/video-pages/support/backend.js).
// Not production verification. Run:  npx playwright test --config=playwright.video-pages-local.config.js
// PW_CHROMIUM_PATH points at a Chromium build when the Playwright-pinned one is not installed.
import { defineConfig } from '@playwright/test';

const PORT = process.env.VIDEO_PAGES_E2E_PORT || '3199';
export default defineConfig({
  testDir: './e2e/video-pages',
  testMatch: '*.spec.js',
  timeout: 180_000,
  workers: 1,
  outputDir: process.env.VIDEO_PAGES_E2E_OUT || '/tmp/video-pages-e2e-output', // not ./test-results, which is tracked
  reporter: [['list']],
  expect: { timeout: 15_000 },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
  },
  webServer: {
    command: `node node_modules/.bin/vite --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: true,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: 'https://fake-supabase.test', VITE_SUPABASE_ANON_KEY: 'anon-test', VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_ZmFrZS5jbGVyay5hY2NvdW50cy5kZXYk' },
  },
});
