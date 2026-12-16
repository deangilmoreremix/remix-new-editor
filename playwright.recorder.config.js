/* global process */
// Real Chromium with fake camera and microphone devices, driving the recorder's effects and modal:
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.recorder.config.js --trace off
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.RECORDER_TEST_PORT || 5197);

export default defineConfig({
  testDir: './tests/e2e/recorder',
  testMatch: /.*\.spec\.js/,
  timeout: 3 * 60_000,
  workers: 1,
  outputDir: path.join(os.tmpdir(), 'recorder-test-results'),
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    actionTimeout: 30_000,
    launchOptions: {
      executablePath: process.env.PW_CHROMIUM_PATH || undefined,
      args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  webServer: {
    command: `npx vite --config tests/e2e/recorder/vite.config.mjs --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
