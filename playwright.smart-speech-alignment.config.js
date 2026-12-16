import { defineConfig } from '@playwright/test';

// Real-app Smart Speech → MP4 workflow (tests/e2e/smart-speech-alignment.spec.js). Real models, real export, no mocks.
//   APP=http://127.0.0.1:3150 (default; start with `node scripts/dev-ui-check.mjs`)  SPEECH_PROVIDER=piper|head|multi|local
//   Behind a proxy set HTTPS_PROXY; localhost is bypassed. PW_CHROMIUM_PATH=/opt/pw-browsers/chromium if needed.
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: /smart-speech-(alignment|analyzer|scrapling)\.spec\.js$/,
  workers: 1,
  retries: Number(process.env.SS_RETRIES || 0), // a shared machine can OOM-kill the browser: SS_RETRIES=3 reruns the whole test
  reporter: 'list',
  outputDir: process.env.SS_PW_OUTPUT || './test-results/smart-speech-alignment',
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
