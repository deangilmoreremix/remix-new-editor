/* global process */
// VO-07: the audio library, music, sound effects, ducking and export in the real Video Outreach studio, in real Chromium with synthetic media and STAND-IN providers.
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-vo07.config.js --trace off
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.OUTREACH_VO07_PORT || 5198);

export default defineConfig({
  testDir: './tests/e2e/outreach-scale',
  testMatch: /outreach-vo07-(audio|review-fixes)\.spec\.js/,
  timeout: 10 * 60_000,
  workers: 1,
  outputDir: path.join(os.tmpdir(), 'outreach-vo07-results'),
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    actionTimeout: 30_000,
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] },
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
