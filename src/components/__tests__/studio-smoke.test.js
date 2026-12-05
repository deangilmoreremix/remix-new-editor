import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// The Recorder page starts a lazy import() of its whole React app as soon as it mounts. This test only checks that each
// page factory mounts, and that import can still be loading when the last test finishes. Vitest then reports an
// EnvironmentTeardownError and exits 1 although every studio mounted, which failed about 1 run in 3 (and so, in the Netlify
// build, a deploy). Stub just that module: the factory still runs, and nothing is left loading after the run.
vi.mock('../../features/recorder/mount.tsx', () => ({ mountRecorderStudio: () => () => {} }));

// Clerk can't load its UI from the CDN in the jsdom test environment (no network). Studios conditionally import
// clerkInit and handle its failure gracefully (.catch(() => null)), but the unhandled rejection still surfaces
// in Vitest. Suppress Clerk-specific unhandled rejections so they don't fail the smoke test.
const unhandledRejectionHandler = (event) => {
  const reason = event?.reason ?? event;
  if (reason?.code === 'failed_to_load_clerk_ui' || reason?.clerkError) {
    event.preventDefault?.();
    return;
  }
};
process.on('unhandledRejection', unhandledRejectionHandler);
afterAll(() => process.off('unhandledRejection', unhandledRejectionHandler));

const componentsDir = join(import.meta.dirname, '..');
const studioFiles = readdirSync(componentsDir)
  .filter(f => f.endsWith('.js') && /Studio\.js$|Page\.js$/.test(f) && !f.endsWith('.test.js'));

describe('Studio runtime smoke tests', () => {
  let errors = [];
  let consoleError;
  let windowError;

  beforeEach(() => {
    errors = [];
    consoleError = vi.spyOn(console, 'error').mockImplementation((...args) => {
      errors.push(args.join(' '));
    });
    windowError = vi.spyOn(window, 'alert').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
    windowError.mockRestore();
  });

  for (const file of studioFiles) {
    it(`${file} mounts without ReferenceError`, async () => {
      const fullPath = join(componentsDir, file);
      const source = readFileSync(fullPath, 'utf8');
      
      // Prefer the main component factory (Page/Studio) over helper functions.
      const allMatches = [...source.matchAll(/export\s+(?:async\s+)?function\s+(\w+)\s*\(/g)].map(m => m[1]);
      const factoryName = allMatches.find(n => /Page|Studio/.test(n)) || allMatches[0];
      
      if (!factoryName) {
        console.warn(`  Skipping ${file}: no exported factory found`);
        return;
      }

      const module = await import(`../${file}`);
      const factory = module[factoryName];
      if (typeof factory !== 'function') {
        console.warn(`  Skipping ${file}: factory ${factoryName} not callable`);
        return;
      }

      const container = document.createElement('div');
      container.id = 'studio-root';
      document.body.appendChild(container);

      try {
        const result = factory();
        if (result && typeof result.then === 'function') {
          await result;
        }
      } catch (err) {
        console.error(`[SMOKE] ${file} mount threw:`, err);
        throw err;
      }

      const refErrors = errors.filter(e => /ReferenceError|TypeError/.test(e) && !/Clerk/.test(e));
      expect(refErrors).toEqual([]);
    }, 30000); // Generous per-mount timeout: dynamic import + factory for heavier
    // Page components (e.g. AnimatePage) can exceed 15s under full-suite CPU load.
    // This test passes in isolation; the headroom prevents load-induced flakes.
  }
});
