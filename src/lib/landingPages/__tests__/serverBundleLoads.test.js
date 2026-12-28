// The video-pages server function is bundled by esbuild on Netlify (see netlify.toml: node_bundler = "esbuild"), which has no Vite
// helpers such as import.meta.glob. A module that calls one at load time makes every action of the function answer 502, and the unit
// tests in this folder cannot see it because Vitest runs through Vite. So load the function the way Netlify builds it.
import { describe, it, expect } from 'vitest';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

const ENTRY = path.resolve('netlify/functions/landing-pages-server.js');

describe('landing-pages-server as bundled for Netlify', () => {
  it('loads without Vite-only helpers and exposes its handler', () => {
    const { outputFiles } = buildSync({ entryPoints: [ENTRY], bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false, logLevel: 'silent' });
    const mod = { exports: {} };
    // Resolve the external packages from the function's own folder, as the deployed bundle does.
    new Function('module', 'exports', 'require', outputFiles[0].text)(mod, mod.exports, createRequire(ENTRY));
    expect(typeof mod.exports.handler).toBe('function');
  });
});
