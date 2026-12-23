import { defineConfig } from '@playwright/test';
// Wave 3 (Scrapling / visual sync / variables) real-app specs. APP=http://127.0.0.1:3223  W3_SPEC=<file regex>
const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
export default defineConfig({
  testDir: './tests/e2e',
  testMatch: new RegExp(process.env.W3_SPEC || 'wave3-.*\\.spec\\.js$'),
  workers: 1, retries: Number(process.env.SS_RETRIES || 0), reporter: 'list',
  outputDir: process.env.SS_PW_OUTPUT || './test-results/wave3',
  use: { trace: 'off', actionTimeout: 45000, launchOptions: { args: ['--no-sandbox', '--disable-gpu'], ...(proxy ? { proxy: { server: proxy, bypass: 'localhost,127.0.0.1' } } : {}), ...(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {}) } },
  projects: [{ name: 'chromium' }],
});
