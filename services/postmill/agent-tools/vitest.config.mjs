// The repo-root vitest config excludes services/postmill/**. These tests run on their own:
//   npx vitest run --config services/postmill/agent-tools/vitest.config.mjs
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export default defineConfig({
  root: here,
  test: { environment: 'node', include: ['test/**/*.test.ts'], globals: false, testTimeout: 15000 },
});
