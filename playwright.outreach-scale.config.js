/* global process */
// Video Outreach scale test: the real studio in a real browser, a stand-in backend, nothing paid, nothing leaves localhost.
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium OUTREACH_SCALE_CONTACTS=300 \
//   npx playwright test --config=playwright.outreach-scale.config.js --trace off
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.OUTREACH_SCALE_PORT || 5198);

export default defineConfig({
  testDir: './tests/e2e/outreach-scale',
  testMatch: /outreach-(scale|retry|speech|finish|layouts|layouts-studio|campaign-review|pages-button|recovery|task01)\.spec.js/,
  timeout: 25 * 60_000,
  workers: 1,
  // Not the default ./test-results: that folder is tracked in this repo and Playwright empties its output folder.
  outputDir: path.join(os.tmpdir(), 'outreach-scale-results'),
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] },
  },
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
