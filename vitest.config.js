// This root config file is not covered by the src/** globals block in
// eslint.config.js; declare the Node global it uses (Vite shims it at load
// time, so it is available at runtime despite the flat config).
/* global __dirname */
import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.js'],
    // The default 5s testTimeout is too tight for async/fetch-loop suites (e.g. the
    // apps/openthorn agent tests) under full-suite CPU contention; they pass quickly
    // in isolation but flake past 5s when every worker competes for the machine.
    // Raising the timeout is non-weakening — no assertion changes — and mirrors the
    // per-mount headroom added for studio-smoke.
    testTimeout: 30000,
    // E2E specs are run by Playwright, not vitest (they need a browser + dev server).
    // tests/visual/** are Playwright specs too (playwright.config.visual.ts).
    // tests/integration/*.mjs are env-gated Node scripts (`node tests/integration/<file>.mjs`)
    // that call process.exit, so they are not Vitest suites.
    // Agent worktrees under .kilo are scratch space and must not be collected.
    // Backend Jest suites live under backend/__tests__ and root __tests__; keep them out of vitest.
    // Backend vitest suites under backend/tests need backend-only deps; run from that package.
    // apps/vimax/frontend is a separate Create React App (own package.json: `react-scripts test`,
    // own setupTests.js, own testing-library). Its CRA/jsdom-jest tests must not be collected by
    // this root Vitest (they need react-scripts' babel/jest transform, not Vite). Exclude the whole
    // package so it runs under its own toolchain instead of failing to parse here.
    // .agents/skills/media-use/scripts tests are Node test-runner scripts (`node:test`) plus a custom
    // self-executing harness (not Vitest suites); they run/pass via `node --test`, so keep them out of
    // this Vitest collector. The same goes for apps/smartagentsdr-help (`npm run test:smartagentsdr-help`).
    // scripts/__tests__/verify-beam-worker.test.mjs and apps/decroche/host/apply.test.mjs are also `node:test` scripts (Vite cannot bundle
    // node:test); run them with `node --test <file>`.
    // this Vitest collector. **/.git/** is never test source — exclude it defensively.
    exclude: ['**/node_modules/**', 'vendor/postmill/**', 'services/postmill/**', '**/tests/e2e/**', '**/tests/visual/**', 'tests/integration/**/*.mjs', '**/e2e/**', '**/dist/**', '**/.kilo/**', '**/tests/studio-demo/**', 'backend/__tests__/**', '__tests__/**', 'backend/tests/**', 'apps/vimax/**', 'apps/cinegen/**', 'apps/agentsdr/**', 'apps/vidbee/**', 'apps/warmbly-web/**', 'apps/warmbly-server/**', 'apps/smartwarmupai-help/**', 'apps/smartagentsdr-help/**', 'apps/smartwarmupai-brand/**', 'apps/smartreports/**', 'apps/smartreports-brand/**', '.agents/skills/media-use/**', 'scripts/__tests__/verify-beam-worker.test.mjs', 'apps/decroche/host/apply.test.mjs', '**/.git/**', '**/.claude/worktrees/**'],
  },
  resolve: {
    alias: {
      '../../lib/socialPublishHelpers': path.resolve(__dirname, 'src/lib/socialPublishHelpers.js'),
      // components/modals/SocialPublishModal.jsx reaches src/lib through the app's `lib/` resolver
      // (vite.config.js); mirror the modules the modal imports so it can be rendered under test.
      '../../lib/socialPublishing': path.resolve(__dirname, 'src/lib/socialPublishing.js'),
      '../../lib/socialSchedule': path.resolve(__dirname, 'src/lib/socialSchedule.js'),
      '../../lib/socialPostEnhancer': path.resolve(__dirname, 'src/lib/socialPostEnhancer.js'),
      '../../lib/socialPublisherThumbnail': path.resolve(__dirname, 'src/lib/socialPublisherThumbnail.js'),
      '../../lib/config/openaiConfig.js': path.resolve(__dirname, 'src/lib/config/openaiConfig.js'),
      '@ohb': path.resolve(__dirname, 'src/features/personalization'),
      // tests/unit/timeline-*.unit.spec.ts import through the `@/` layout:
      // `@` is the PROJECT ROOT, so `@/src/components/Timeline` resolves to
      // src/components/Timeline.js and `@/components/base/Component` to
      // components/base/Component.js (the base class the components import
      // via their own relative specifier — one module instance, so
      // `instanceof` holds). Vite only matches a string alias when the
      // importee equals it or starts with it + '/', so scoped packages such
      // as @clerk/*, @supabase/* and @vue/* are unaffected.
      // Vendored CineGen source (see src/cinegen/NOTICE.md): its own `@/` imports are `@cinegen/`.
      '@cinegen': path.resolve(__dirname, 'src/cinegen'),
      '@': path.resolve(__dirname),
    },
  },
});