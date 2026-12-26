// The host repos exclude services/postmill/** from their own vitest runs, so these tests run through this file:
//   npx vitest run --config services/postmill/host-agent-tools/vitest.config.ts
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  test: { environment: 'node', include: ['test/**/*.test.ts'], testTimeout: 15000 },
})
