// Standalone config: the host repos exclude services/postmill/** from their own vitest runs, so these tests run through this file:
//   npx vitest run --config services/postmill/muapi/vitest.config.ts
import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

export default defineConfig({
  root: fileURLToPath(new URL('.', import.meta.url)),
  resolve: {
    alias: [
      // Test-only: the OpenHiggsBolt catalog re-exports from the `studio` workspace package (drift test reads it).
      { find: /^studio\/(.*)$/, replacement: fileURLToPath(new URL('../../../packages/studio/$1', import.meta.url)) },
      // Test-only: lets the host's REAL publish orchestrator load (it imports the app's MuAPI client; deps are injected so it is never used).
      { find: /^@\/lib\/muapi$/, replacement: fileURLToPath(new URL('./test/stubs-hostMuapi.ts', import.meta.url)) },
      { find: /^@ohb\/lib\/muapi$/, replacement: fileURLToPath(new URL('./test/stubs-hostMuapi.ts', import.meta.url)) },
    ],
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    testTimeout: 15000,
  },
})
