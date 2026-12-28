/* global process */
// VO-06 repairs in the real Video Outreach studio, in real Chromium with synthetic media (Chromium's fake camera/microphone, ffmpeg-made clips).
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-vo06.config.js --trace off
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.OUTREACH_VO06_PORT || 5197);

export default defineConfig({
  testDir: './tests/e2e/outreach-scale',
  testMatch: /outreach-vo06-(repairs|livesync)\.spec\.js/,
  timeout: 10 * 60_000,
  workers: 1,
  outputDir: path.join(os.tmpdir(), 'outreach-vo06-results'),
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
