/* global URL, window */
// Bundles the app's own photo classifier for a real-browser run (see run.mjs).
import { build } from 'esbuild'
await build({ entryPoints: [new URL('./entry.ts', import.meta.url).pathname], bundle: true, format: 'esm', splitting: true, outdir: new URL('./out', import.meta.url).pathname, platform: 'browser', logLevel: 'error', nodePaths: [new URL('../../node_modules', import.meta.url).pathname], define: { 'process.env.NODE_ENV': '"production"' }, loader: { '.node': 'empty' }, external: ['onnxruntime-node', 'sharp', 'node:*', 'fs', 'path', 'url', 'os'] })
