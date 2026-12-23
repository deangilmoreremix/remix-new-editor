/* global process */
// Production-readiness checks for Video Outreach and the public video page, in whatever browsers are installed: capability report,
// throttled-CPU smoke tests, a real MediaRecorder run, and a "no paid host is ever contacted" listener.
//   PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npx playwright test --config=playwright.outreach-production.config.js --trace off
// PW_BROWSERS=chromium,firefox,webkit adds the other engines when they are installed (npx playwright install firefox webkit).
// The dev server gets a made-up Supabase address so the public page believes the video service is configured; the test answers it itself.
import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

const port = Number(process.env.OUTREACH_PROD_PORT || 5199);
const names = String(process.env.PW_BROWSERS || 'chromium').split(',').map((s) => s.trim()).filter(Boolean);

export default defineConfig({
  testDir: './tests/e2e/outreach-scale',
  testMatch: /outreach-production\.spec\.js/,
  timeout: 10 * 60_000,
  workers: 1,
  outputDir: path.join(os.tmpdir(), 'outreach-production-results'),
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
    launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] },
  },
  projects: names.map((name) => ({ name, use: { browserName: name, ...(name === 'chromium' ? {} : { launchOptions: {} }) } })),
  webServer: {
    command: `npx vite --port ${port} --strictPort --host 127.0.0.1`,
    url: `http://127.0.0.1:${port}/robots.txt`,
    reuseExistingServer: true,
    timeout: 180_000,
    env: { VITE_SUPABASE_URL: 'https://stub-project.supabase.test', VITE_SUPABASE_ANON_KEY: 'stub-anon-key' },
  },
});
