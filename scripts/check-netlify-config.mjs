#!/usr/bin/env node
// Guards netlify.toml against being overwritten with a stale or generated copy.
//
//   node scripts/check-netlify-config.mjs [path/to/netlify.toml]   exit 1 if a critical setting is missing
//
// It reads scripts/netlify-config-baseline.json (the redirects and per-function settings that must exist, the build
// guards and the header rules) and compares them with netlify.toml. Adding to netlify.toml never fails the check.
// REMOVING or CHANGING a baseline item fails it, so a deliberate removal has to edit the baseline in the same commit,
// which is where a reviewer sees it. No dependencies: netlify.toml is read with a small line scanner.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tomlPath = path.resolve(process.argv[2] || path.join(root, 'netlify.toml'));
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'netlify-config-baseline.json'), 'utf8'));

const unquote = (v) => {
  const t = v.trim();
  if (t.startsWith('"')) { try { return JSON.parse(t); } catch { return t.slice(1, -1); } }
  return t;
};

// -> { build: {key: value}, redirects: [{from,to,status,force}], functions: {name: {key: value}}, headers: [{for, values}] }
export const parseNetlifyToml = (text) => {
  const out = { build: {}, redirects: [], functions: {}, headers: [] };
  let target = null;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '');
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    let m;
    if (t === '[[redirects]]') { target = {}; out.redirects.push(target); continue; }
    if (t === '[[headers]]') { target = { values: {} }; out.headers.push(target); continue; }
    if (t === '[headers.values]') { target = out.headers[out.headers.length - 1]?.values || null; continue; }
    if ((m = t.match(/^\[functions\.("?)([^"\]]+)\1\]$/))) { target = out.functions[m[2]] = {}; continue; }
    if (t === '[build]') { target = out.build; continue; }
    if (t.startsWith('[')) { target = null; continue; }
    if (target && (m = t.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/))) target[m[1]] = unquote(m[2]);
  }
  return out;
};

const failures = [];
const fail = (msg) => failures.push(msg);

const cfg = parseNetlifyToml(fs.readFileSync(tomlPath, 'utf8'));

for (const want of baseline.redirects) {
  const got = cfg.redirects.find((r) => r.from === want.from);
  if (!got) { fail(`redirect removed: ${want.from}`); continue; }
  if (got.to !== want.to || String(got.status) !== String(want.status)) fail(`redirect changed: ${want.from} (now ${got.to} ${got.status}, expected ${want.to} ${want.status})`);
}
for (const [name, want] of Object.entries(baseline.functions)) {
  const got = cfg.functions[name];
  if (!got) { fail(`function settings removed: [functions."${name}"]`); continue; }
  for (const [k, v] of Object.entries(want)) if (got[k] !== v) fail(`function setting changed: [functions."${name}"] ${k} (now ${got[k]}, expected ${v})`);
}
for (const part of baseline.buildCommandMustInclude) {
  if (!String(cfg.build.command || '').includes(part)) fail(`build command no longer runs: ${part}`);
}
const headerValues = cfg.headers.flatMap((h) => Object.entries(h.values));
const headerOf = (name) => headerValues.filter(([k]) => k === name).map(([, v]) => v).join(' | ');
for (const rule of baseline.headers) {
  const v = headerOf(rule.name);
  if (!v) { fail(`header removed: ${rule.name}`); continue; }
  for (const part of rule.mustInclude || []) if (!v.includes(part)) fail(`header ${rule.name} lost: ${part}`);
  for (const part of rule.mustNotInclude || []) if (v.includes(part)) fail(`header ${rule.name} must not contain: ${part}`);
}
if (cfg.redirects.length < baseline.minRedirects) fail(`only ${cfg.redirects.length} redirects (at least ${baseline.minRedirects} expected)`);
if (Object.keys(cfg.functions).length < baseline.minFunctionBlocks) fail(`only ${Object.keys(cfg.functions).length} [functions.*] blocks (at least ${baseline.minFunctionBlocks} expected)`);

if (failures.length) {
  console.error(`netlify.toml is missing critical configuration (${failures.length} problem${failures.length === 1 ? '' : 's'}):`);
  for (const f of failures) console.error('  - ' + f);
  console.error('\nMake a targeted edit to netlify.toml instead of replacing it. If a removal is deliberate, update scripts/netlify-config-baseline.json in the same commit. See docs/NETLIFY_CONFIG_REGRESSION.md.');
  process.exit(1);
}
console.log(`netlify.toml ok: ${cfg.redirects.length} redirects, ${Object.keys(cfg.functions).length} function blocks, ${baseline.headers.length} guarded headers, build guards present.`);
