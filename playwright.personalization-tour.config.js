import { defineConfig } from '@playwright/test';

// Records the personalization-modal tour on production. Needs TOUR_STATE (a signed-in storageState file kept
// OUTSIDE the repo; see tests/e2e/personalization-tour/signin.mjs). Video is recorded by the spec itself.
export default defineConfig({
  testDir: './tests/e2e/personalization-tour',
  testMatch: 'personalization-tour.spec.js',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.TOUR_PW_OUTPUT || './test-results/personalization-tour',
  use: {
    trace: 'off',
    launchOptions: {
      args: ['--no-sandbox', '--disable-gpu'],
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    },
  },
  projects: [{ name: 'chromium' }],
});
