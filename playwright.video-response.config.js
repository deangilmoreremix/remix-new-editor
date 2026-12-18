// Video response request, real Chromium with fake camera/mic and a stubbed endpoint:
//   npx playwright test --config=playwright.video-response.config.js
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'video-response.spec.js',
  timeout: 60_000,
  workers: 1,
  reporter: [['list']],
});
