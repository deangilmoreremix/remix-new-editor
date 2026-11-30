// Config for `npm run test:smoke`, the studio mount check that Netlify runs between lint and build.
//
// Some studios start a lazy import() of their React app when they mount (the Recorder does). If that import is still
// loading when the last test finishes, Vitest tears the environment down and reports an EnvironmentTeardownError, and
// exits 1 although every studio mounted fine. That made the gate fail about one run in three. A teardown error says
// nothing about whether a studio mounts, so it is ignored here; every other unhandled error still fails the run.
import { defineConfig, mergeConfig } from 'vitest/config';
import base from './vitest.config.js';

export default mergeConfig(base, defineConfig({
  test: {
    onUnhandledError(error) {
      if (error?.name === 'EnvironmentTeardownError') return false;
    },
  },
}));
