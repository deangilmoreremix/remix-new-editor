import os from 'node:os';
import path from 'node:path';
import { defineConfig } from '@playwright/test';

/** Smart Website Builder checks that need a real browser but no app server. Run: npx playwright test --config=playwright.openthorn.config.js */
export default defineConfig({ testDir: './e2e/openthorn', outputDir: path.join(os.tmpdir(), 'openthorn-e2e'), workers: 1, timeout: 60_000, reporter: 'list' });
