// Minimal config for opt-in real-model runs: no global fetch mock, so Transformers.js can download its model.
import { defineConfig } from 'vitest/config'
export default defineConfig({ test: { environment: 'node', include: ['src/**/*.real.test.ts'], exclude: ['.claude/**', 'node_modules/**'] } })
