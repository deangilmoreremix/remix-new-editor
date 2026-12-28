// @vitest-environment node
/**
 * The MCP Netlify functions must still bundle and load the way Netlify builds them (esbuild, CommonJS, Node).
 * Two real failures only showed up on a deploy preview and no other test caught them:
 *   - a Vite-only `import.meta.glob` reached the gateway (Video Pages modules) and threw "import_meta.glob is not a function";
 *   - the MCP SDK, declared only by packages/studio-mcp-core, was missing from the deployed function.
 * Bundling here with the same settings and loading the result reproduces both.
 */
import { describe, it, expect } from 'vitest';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdtempSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '../..');
const require_ = createRequire(import.meta.url);
const FUNCTIONS = ['mcp-gateway', 'mcp-http', 'mcp-keys', 'mcp-bridge'];

describe('MCP Netlify functions bundle and load', () => {
  for (const name of FUNCTIONS) {
    it(`${name} bundles with esbuild and exports a handler`, async () => {
      const out = join(mkdtempSync(join(tmpdir(), 'mcp-bundle-')), `${name}.cjs`);
      const result = await build({
        entryPoints: [join(root, 'netlify/functions', `${name}.js`)],
        bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent',
        external: ['@sparticuz/chromium', 'playwright-core', 'playwright'],
      });
      expect(result.errors).toEqual([]);
      expect(existsSync(out)).toBe(true);
      const mod = require_(out);
      expect(typeof mod.handler).toBe('function');
    }, 120_000);
  }

  it('netlify.toml bundles the two functions that need the MCP SDK with esbuild', () => {
    const toml = readFileSync(join(root, 'netlify.toml'), 'utf8');
    for (const name of ['mcp-gateway', 'mcp-http']) {
      const m = new RegExp(`\\[functions\\."${name}"\\]([\\s\\S]*?)(?=\\n\\[|$)`).exec(toml);
      expect(m, `${name} section`).toBeTruthy();
      expect(m[1]).toMatch(/node_bundler\s*=\s*"esbuild"/);
    }
  });

  it('mcp-http carries the Director agent list inside the bundle (no runtime file read)', async () => {
    const out = join(mkdtempSync(join(tmpdir(), 'mcp-bundle-')), 'mcp-http.cjs');
    await build({
      entryPoints: [join(root, 'netlify/functions', 'mcp-http.js')],
      bundle: true, platform: 'node', format: 'cjs', outfile: out, logLevel: 'silent',
      external: ['@sparticuz/chromium', 'playwright-core', 'playwright'],
    });
    const text = readFileSync(out, 'utf8');
    expect(text).toContain('Video Summarizer');
    expect(text).not.toMatch(/readFileSync\([^)]*director-agents/);
  }, 120_000);
});
