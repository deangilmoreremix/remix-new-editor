import { defineConfig } from '@playwright/test';

// Video analyzer (tests/e2e/video-analyzer.spec.js). Real Chromium, real Web Worker, real IndexedDB, real Tesseract and Whisper.
//   node node_modules/vite/bin/vite.js --config scripts/video-analyzer/harness/vite.config.mjs --port 5471   # the bare harness page
//   NODE_USE_ENV_PROXY=1 npx playwright test --config=playwright.video-analyzer.config.js
//   APP_MODAL=http://127.0.0.1:3100 ...   also drives the real Personalization Modal (node scripts/dev-ui-check.mjs)
// Behind a proxy set HTTPS_PROXY (localhost is bypassed). PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome if needed.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /video-analyzer(-recognition)?\.spec\.js/,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.VA_PW_OUTPUT || './test-results/video-analyzer',
  use: {
    trace: 'off',
    launchOptions: {
      args: ['--no-sandbox', '--disable-gpu'],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    },
  },
  projects: [{ name: 'chromium' }],
});
