import { defineConfig } from '@playwright/test';

// Real-app Smart Speech → MP4 workflow (tests/e2e/dub-local-app.spec.js). Real models, real export, no mocks.
//   APP=http://127.0.0.1:3100 (default; start with `node scripts/dev-ui-check.mjs`)  DUB_SOURCE=path/to/video.mp4 DUB_TARGETS=es,fr
//   Behind a proxy set HTTPS_PROXY; localhost is bypassed. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium if needed.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: 'dub-local-app.spec.js',
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.DUB_PW_OUTPUT || './test-results/dub-local-app',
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
