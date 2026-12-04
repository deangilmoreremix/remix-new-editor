import { defineConfig, devices } from '@playwright/test';
import fs from 'node:fs';

/**
 * Browser tests for the shared media viewer (PreviewMediaModal / EmbeddedMediaViewer / MediaViewerEmbed) and the
 * players around personalized video. Separate from playwright.config.ts (the certification gate), which is untouched.
 *
 *   npx playwright test -c playwright.viewer.config.ts
 *
 * Needs ffmpeg (the fixture clip is converted to WebM: the test Chromium cannot decode H.264).
 * PW_CHROMIUM_PATH overrides the browser binary.
 */
const DEFAULT_CHROMIUM = '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome';
const executablePath = process.env.PW_CHROMIUM_PATH || (fs.existsSync(DEFAULT_CHROMIUM) ? DEFAULT_CHROMIUM : undefined);

export default defineConfig({
  testDir: './tests/e2e/viewer',
  testMatch: '**/*.spec.js',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['line']],
  timeout: 90_000,
  expect: { timeout: 10_000 },
  globalSetup: './tests/e2e/viewer/global-setup.js',
  use: {
    baseURL: 'http://127.0.0.1:3100',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 15_000,
    navigationTimeout: 60_000,
    acceptDownloads: true,
    permissions: ['camera', 'microphone', 'clipboard-read', 'clipboard-write'],
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1280, height: 900 },
        launchOptions: {
          executablePath,
          args: [
            '--no-sandbox',
            '--autoplay-policy=no-user-gesture-required',
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
          ],
        },
      },
    },
  ],
  outputDir: './test-results/viewer',
  webServer: {
    command: 'npm run dev',
    url: 'http://127.0.0.1:3100',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    // The watch page refuses to load without a Supabase URL; the tests stub the network, so any value works.
    env: { VITE_SUPABASE_URL: 'https://sb.test', VITE_SUPABASE_ANON_KEY: 'test' },
  },
});
