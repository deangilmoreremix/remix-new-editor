import { defineConfig } from '@playwright/test';

// Quality check in the real Personalization Modal (tests/e2e/personalization-qa.spec.js). Real app, real Chromium, real audio files,
// real MP4 export; nothing is mocked. It breaks the project on purpose and checks the panel reports it, then fixes it.
//   QA_PORT=5812 (default). Starts the dev server itself (no sign-in) unless one is already running on that port.
//   Behind a proxy set HTTPS_PROXY; localhost is bypassed. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium/... if needed.
const port = Number(process.env.QA_PORT || 5812);
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'personalization-qa.spec.js',
  workers: 1,
  retries: 0,
  reporter: 'list',
  timeout: 15 * 60 * 1000,
  outputDir: process.env.QA_PW_OUTPUT || './test-results/personalization-qa',
  webServer: {
    command: `node scripts/dev-ui-check.mjs --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/?dev`,
    reuseExistingServer: true,
    timeout: 5 * 60 * 1000,
  },
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    trace: 'off',
    launchOptions: {
      args: ['--no-sandbox', '--disable-gpu'],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    },
  },
  projects: [{ name: 'chromium' }],
});
