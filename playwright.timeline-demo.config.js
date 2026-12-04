import { defineConfig } from '@playwright/test';

// Config for tests/e2e/timeline-demo/timeline-demo.spec.js (full Timeline Editor walkthrough video).
// Needs `npm run dev:ui-check` running on http://127.0.0.1:3100. Run it with `npm run capture:timeline-demo`.
export default defineConfig({
  testDir: './tests/e2e/timeline-demo',
  testMatch: 'timeline-demo.spec.js',
  fullyParallel: false,
  retries: 0,
  workers: 1,
  timeout: 30 * 60 * 1000,
  reporter: 'list',
  outputDir: 'node_modules/.cache/timeline-demo-pw', // not the default test-results/, which holds tracked files
  use: { trace: 'off', video: 'off', actionTimeout: 10000 },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
