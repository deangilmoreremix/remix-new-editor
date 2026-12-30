#!/usr/bin/env node
// Guards netlify.toml against being overwritten with a stale or generated copy.
//
//   node scripts/check-netlify-config.mjs [path/to/netlify.toml]   exit 1 if a critical setting is missing
//
// It compares netlify.toml with scripts/netlify-config-baseline.json: every baseline redirect (with its target and
// status) and per-function setting must still exist and the SPA catch-all must not move ahead of them, the build
// command must still run lint and the studio smoke test before the build, the guarded headers must still apply to their
// URL scope with their exact origins, and the secret-scan exemptions must not grow. Adding to netlify.toml never fails
// the check. REMOVING or CHANGING a baseline item does, so a deliberate removal has to edit the baseline in the same
// commit, where a reviewer sees it. No dependencies: netlify.toml is read with a small line scanner.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// A TOML value: a quoted string (anything after the closing quote, such as a comment, is ignored), a one-line array
// (whitespace removed so spacing does not matter) or a bare value without its trailing comment.
const readValue = (raw) => {
  const v = raw.trim();
  let m;
  if ((m = v.match(/^"((?:[^"\\]|\\.)*)"/))) { try { return JSON.parse(`"${m[1]}"`); } catch { return m[1]; } }
  if ((m = v.match(/^\[[^\]]*\]/))) return m[0].replace(/\s+/g, '');
  return v.replace(/\s+#.*$/, '').trim();
};

// -> { build, env, redirects: [{from,to,status,force}], functions: {name: {key: value}}, headers: [{for, values}] }
export const parseNetlifyToml = (text) => {
  const out = { build: {}, env: {}, redirects: [], functions: {}, headers: [] };
  let target = null;
  for (const raw of text.split('\n')) {
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    let m;
    if (t === '[[redirects]]') { target = {}; out.redirects.push(target); continue; }
    if (t === '[[headers]]') { target = { values: {} }; out.headers.push(target); continue; }
    if (t === '[headers.values]') { target = out.headers[out.headers.length - 1]?.values || null; continue; }
    if ((m = t.match(/^\[functions\.("?)([^"\]]+)\1\]$/))) { target = out.functions[m[2]] = {}; continue; }
    if (t === '[build]') { target = out.build; continue; }
    if (t === '[build.environment]') { target = out.env; continue; }
    if (t.startsWith('[')) { target = null; continue; }
    if (target && (m = t.match(/^([A-Za-z0-9_.-]+)\s*=\s*(.*)$/))) target[m[1]] = readValue(m[2]);
  }
  return out;
};

// "frame-ancestors 'self' https://a; script-src x" -> Map(directive -> [tokens])
const cspDirectives = (csp) => new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).filter((p) => p[0]).map((p) => [p[0], p.slice(1)]));
// 'camera=(self), microphone=(self "https://a")' -> Map(feature -> [allowed origins/keywords])
const policyDirectives = (pp) => new Map([...pp.matchAll(/([a-z-]+)=\(([^)]*)\)/g)].map((m) => [m[1], (m[2].match(/"[^"]*"|\S+/g) || []).map((s) => s.replace(/^"|"$/g, ''))]));
// Executable steps of a shell command: a `#` starts a shell comment, `&&` and `;` separate steps.
const buildSteps = (cmd) => cmd.split('\n').map((l) => l.replace(/(^|\s)#.*$/, '')).join(' ').split(/&&|;/).map((s) => s.trim()).filter(Boolean);

export const checkNetlifyConfig = (cfg, baseline) => {
  const failures = [];
  const fail = (msg) => failures.push(msg);

  const indexOf = (from) => cfg.redirects.findIndex((r) => r.from === from);
  for (const want of baseline.redirects) {
    const i = indexOf(want.from);
    if (i < 0) { fail(`redirect removed: ${want.from}`); continue; }
    const got = cfg.redirects[i];
    if (got.to !== want.to || String(got.status) !== String(want.status)) fail(`redirect changed: ${want.from} (now ${got.to} ${got.status}, expected ${want.to} ${want.status})`);
  }
  // Netlify uses the first matching redirect, so the SPA catch-all must come after every protected route.
  const lastProtected = Math.max(-1, ...baseline.redirects.filter((r) => r.from !== '/*').map((r) => indexOf(r.from)));
  const catchAll = indexOf('/*');
  if (catchAll >= 0 && catchAll < lastProtected) fail(`the "/*" catch-all redirect now comes before ${cfg.redirects[lastProtected].from}, so it shadows the redirects after it`);

  for (const [name, want] of Object.entries(baseline.functions)) {
    const got = cfg.functions[name];
    if (!got) { fail(`function settings removed: [functions."${name}"]`); continue; }
    for (const [k, v] of Object.entries(want)) if (got[k] !== v) fail(`function setting changed: [functions."${name}"] ${k} (now ${got[k]}, expected ${v})`);
  }

  const steps = buildSteps(String(cfg.build.command || ''));
  for (const s of baseline.buildSteps) if (!steps.includes(s)) fail(`build command no longer runs the step: ${s}`);
  const at = (s) => steps.indexOf(s);
  for (const [first, later] of baseline.buildOrder) if (at(first) >= 0 && at(later) >= 0 && at(first) > at(later)) fail(`build step "${first}" must run before "${later}"`);

  const allowedOmit = new Set(baseline.secretsScanOmitAllowed);
  for (const k of String(cfg.env.SECRETS_SCAN_OMIT_KEYS || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    if (!allowedOmit.has(k)) fail(`SECRETS_SCAN_OMIT_KEYS gained "${k}": find where the value leaks into the build output instead (docs/NETLIFY_CONFIG_REGRESSION.md)`);
  }

  for (const rule of baseline.headers) {
    const blocks = cfg.headers.filter((h) => h.for === rule.for && h.values[rule.name] !== undefined);
    if (!blocks.length) { fail(`header ${rule.name} no longer applies to for = "${rule.for}"`); continue; }
    const values = blocks.map((b) => b.values[rule.name]);
    if (rule.equals && !values.some((v) => v === rule.equals)) fail(`header ${rule.name} for "${rule.for}" is not ${rule.equals}`);
    if (rule.csp) {
      const dirs = values.map(cspDirectives);
      for (const [dir, tokens] of Object.entries(rule.csp.require)) {
        const have = new Set(dirs.flatMap((d) => d.get(dir) || []));
        for (const t of tokens) if (!have.has(t)) fail(`${rule.name} directive ${dir} lost: ${t}`);
      }
      for (const dir of rule.csp.forbid) if (dirs.some((d) => d.has(dir))) fail(`${rule.name} must not contain a ${dir} directive (it blocks the framed studios)`);
    }
    if (rule.policy) {
      const dirs = values.map(policyDirectives);
      for (const [feature, tokens] of Object.entries(rule.policy)) {
        const have = new Set(dirs.flatMap((d) => d.get(feature) || []));
        for (const t of tokens) if (!have.has(t)) fail(`${rule.name} ${feature}= lost: ${t}`);
      }
    }
  }
  if (cfg.redirects.length < baseline.minRedirects) fail(`only ${cfg.redirects.length} redirects (at least ${baseline.minRedirects} expected)`);
  if (Object.keys(cfg.functions).length < baseline.minFunctionBlocks) fail(`only ${Object.keys(cfg.functions).length} [functions.*] blocks (at least ${baseline.minFunctionBlocks} expected)`);
  return failures;
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const tomlPath = path.resolve(process.argv[2] || path.join(root, 'netlify.toml'));
  const baseline = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'netlify-config-baseline.json'), 'utf8'));
  const cfg = parseNetlifyToml(fs.readFileSync(tomlPath, 'utf8'));
  const failures = checkNetlifyConfig(cfg, baseline);
  if (failures.length) {
    console.error(`netlify.toml is missing critical configuration (${failures.length} problem${failures.length === 1 ? '' : 's'}):`);
    for (const f of failures) console.error('  - ' + f);
    console.error('\nMake a targeted edit to netlify.toml instead of replacing it. If a removal is deliberate, update scripts/netlify-config-baseline.json in the same commit. See docs/NETLIFY_CONFIG_REGRESSION.md.');
    process.exit(1);
  }
  console.log(`netlify.toml ok: ${cfg.redirects.length} redirects, ${Object.keys(cfg.functions).length} function blocks, ${baseline.headers.length} guarded headers, build guards present.`);
}
