import { defineConfig } from '@playwright/test';

// Real-app Smart Speech → MP4 workflow (tests/e2e/smart-speech-app.spec.js). Real models, real export, no mocks.
//   APP=http://127.0.0.1:3100 (default; start with `node scripts/dev-ui-check.mjs`)  SPEECH_PROVIDER=piper|head|multi|local
//   Behind a proxy set HTTPS_PROXY; localhost is bypassed. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium if needed.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /smart-speech-(explore|timeline-editor-.+|app|timeline|timeline-rendering|modal-rendering|modes|extra-.+|w3-.+|sectrn)\.spec\.js$/,
  workers: 1,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.SS_PW_OUTPUT || './test-results/smart-speech-app',
  use: {
    trace: 'off',
    actionTimeout: 90000,
    launchOptions: {
      args: ['--no-sandbox', '--disable-gpu', ...(process.env.SS_CHROME_ARGS ? process.env.SS_CHROME_ARGS.split(' ') : [])],
      ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}),
      ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}),
    },
  },
  projects: [{ name: 'chromium' }],
});
