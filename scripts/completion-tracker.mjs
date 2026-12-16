#!/usr/bin/env node
// The Personalization Modal completion tracker.
//
//   node scripts/completion-tracker.mjs check [--release]   validate the tracker (--release also fails while anything is unfinished)
//   node scripts/completion-tracker.mjs render              rewrite docs/personalization/INVENTORY_CHECKLIST.md from the tracker
//   node scripts/completion-tracker.mjs set PM-01-01 key=value ...   change one row (arrays are comma separated)
//   node scripts/completion-tracker.mjs summary             counts by implementation and verification status
//
// Why this exists: a status used to be decided by finding the item's words in a source file and a test file, which proves nothing.
// Here a row may only claim verification when the test it names (1) exists, (2) contains at least one assertion, and (3) mentions the
// callable the feature is reached through (its entry point). Browser, export and live statuses also need an evidence file that exists.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.join(root, 'docs/personalization');
const TRACKER = path.join(dir, 'COMPLETION_TRACKER.json');
const REQS = path.join(dir, 'requirements.json');
const MANIFEST = path.join(root, 'docs/marketing/personalization/FEATURE_MANIFEST.json');

export const IMPLEMENTATION = ['missing', 'partial', 'implemented_disconnected', 'implemented_connected', 'blocked', 'not_applicable', 'needs_review'];
export const VERIFICATION = ['unverified', 'behavior_tested', 'browser_verified', 'export_verified', 'live_worker_verified', 'production_verified'];
const NEEDS_EVIDENCE_FILE = new Set(['browser_verified', 'export_verified', 'live_worker_verified', 'production_verified']);
const LABEL = {
  missing: 'Missing', partial: 'Partially implemented', implemented_disconnected: 'Implemented but disconnected',
  implemented_connected: 'Implemented and connected', blocked: 'Blocked by an external dependency', not_applicable: 'Not applicable',
  needs_review: 'Needs review (not yet classified)',
  unverified: 'Unverified', behavior_tested: 'Behavior-tested', browser_verified: 'Browser-verified', export_verified: 'Export-verified',
  live_worker_verified: 'Live-worker-verified', production_verified: 'Production-verified',
};
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// ── Finding a test and reading its body ─────────────────────────────────────
function skipString(src, i) {
  const q = src[i];
  i++;
  while (i < src.length) {
    if (src[i] === '\\') { i += 2; continue; }
    if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = skipBraces(src, i + 1) + 1; continue; }
    if (src[i] === q) return i;
    i++;
  }
  return i;
}
function skipBraces(src, i) { // i is at '{'; returns the index of the matching '}'
  let depth = 0;
  for (; i < src.length; i++) {
    const c = src[i];
    if (c === '"' || c === "'" || c === '`') { i = skipString(src, i); continue; }
    if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) return src.length; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i); if (i < 0) return src.length; i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return src.length;
}
const unescape = (s) => s.replace(/\\(['"`\\])/g, '$1');

/** The body of the named test, or null. `title` is the it()/test() title, or the Python function name. */
export function findTestBody(file, title) {
  let src;
  try { src = fs.readFileSync(file, 'utf8'); } catch { return null; }
  if (file.endsWith('.py')) {
    const m = new RegExp(`^(\\s*)(?:async\\s+)?def\\s+${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*\\(`, 'm').exec(src);
    if (!m) return null;
    const rest = src.slice(m.index + m[0].length);
    const next = /^(?:\S|\s{0,3}def\s|\s{0,3}class\s)/m.exec(rest.slice(rest.indexOf('\n') + 1));
    return next ? rest.slice(0, rest.indexOf('\n') + 1 + next.index) : rest;
  }
  const decl = /\b(?:it|test)(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
  let m;
  while ((m = decl.exec(src))) {
    if (unescape(m[2]) !== title) continue;
    const after = m.index + m[0].length;
    const open = src.indexOf('{', src.indexOf('=>', after) >= 0 ? src.indexOf('=>', after) : after);
    if (open < 0) return null;
    return src.slice(open, skipBraces(src, open) + 1);
  }
  return null;
}
const ASSERTION = /\bexpect\s*\(|\bassert\b|\.toBe|\.toEqual|\.toThrow|\.toMatch|pytest\.raises/;

function checkRef(ref, entryPoints, problems, id) {
  const sep = ref.indexOf('::');
  if (sep < 0) return problems.push(`${id}: test ref "${ref}" must look like path::test title`);
  // Test paths are written for the canonical repository; the other repository keeps the same files under its own modal folder.
  let rel = ref.slice(0, sep);
  if (!fs.existsSync(path.join(root, rel)) && rel.startsWith('src/shared/personalization/')) rel = rel.replace('src/shared/personalization/', 'src/features/personalization/shared/personalization/');
  const file = path.join(root, rel);
  const title = ref.slice(sep + 2);
  const body = findTestBody(file, title);
  if (body == null) return problems.push(`${id}: test not found: ${ref}`);
  if (!ASSERTION.test(body)) return problems.push(`${id}: test has no assertion: ${ref}`);
  const hits = (entryPoints ?? []).filter((s) => body.includes(s));
  if (!hits.length) problems.push(`${id}: test does not reference any entry point (${(entryPoints ?? []).join(', ') || 'none named'}): ${ref}`);
}

// ── check ───────────────────────────────────────────────────────────────────
export function check({ release = false } = {}) {
  const reqs = readJson(REQS).requirements;
  const tracker = readJson(TRACKER).entries;
  // The feature manifest lives in one of the two repos; where it is absent the feature-id cross-check is skipped.
  const manifestIds = fs.existsSync(MANIFEST) ? new Set((readJson(MANIFEST).features ?? []).map((f) => f.id)) : null;
  const problems = [];
  const byId = new Map();
  for (const e of tracker) {
    if (byId.has(e.id)) problems.push(`${e.id}: duplicate entry`);
    byId.set(e.id, e);
  }
  for (const r of reqs) if (!byId.has(r.id)) problems.push(`${r.id}: requirement has no tracker entry`);
  const reqIds = new Set(reqs.map((r) => r.id));
  for (const e of tracker) if (!reqIds.has(e.id)) problems.push(`${e.id}: tracker entry has no requirement`);

  for (const e of tracker) {
    const id = e.id;
    if (!IMPLEMENTATION.includes(e.implementation)) problems.push(`${id}: bad implementation status "${e.implementation}"`);
    if (!VERIFICATION.includes(e.verification)) problems.push(`${id}: bad verification status "${e.verification}"`);
    for (const f of e.featureIds ?? []) if (manifestIds && !manifestIds.has(f)) problems.push(`${id}: feature id not in the manifest: ${f}`);
    if (e.implementation === 'not_applicable' && !e.blocker) problems.push(`${id}: not_applicable needs a justification in "blocker"`);
    if (e.implementation === 'blocked' && !e.blocker) problems.push(`${id}: blocked needs the blocker named`);
    if (e.verification !== 'unverified') {
      if (!['implemented_connected', 'not_applicable'].includes(e.implementation)) problems.push(`${id}: ${e.verification} but implementation is ${e.implementation}`);
      if (!(e.behaviorTest ?? []).length) problems.push(`${id}: ${e.verification} needs at least one behaviorTest`);
      if (!(e.entryPoint ?? []).length) problems.push(`${id}: ${e.verification} needs the entryPoint symbol(s)`);
      for (const ref of e.behaviorTest ?? []) checkRef(ref, e.entryPoint, problems, id);
      if (!e.lastVerifiedCommit) problems.push(`${id}: ${e.verification} needs lastVerifiedCommit`);
      else {
        // The commit that last verified a row is in the canonical repository (OpenHiggsBolt); the other repository cannot see it.
        if (fs.existsSync(path.join(root, 'src/shared/personalization'))) {
          try { execFileSync('git', ['cat-file', '-e', `${e.lastVerifiedCommit}^{commit}`], { cwd: root, stdio: 'ignore' }); }
          catch { problems.push(`${id}: lastVerifiedCommit ${e.lastVerifiedCommit} is not a commit in this repository`); }
        }
      }
    }
    if (NEEDS_EVIDENCE_FILE.has(e.verification)) {
      if (!(e.runtimeEvidence ?? []).length) problems.push(`${id}: ${e.verification} needs runtimeEvidence`);
      for (const f of e.runtimeEvidence ?? []) if (!fs.existsSync(path.join(root, f))) problems.push(`${id}: evidence file missing: ${f}`);
    }
    if (release) {
      if (['needs_review', 'missing', 'partial', 'implemented_disconnected'].includes(e.implementation)) problems.push(`${id}: not finished (${e.implementation})`);
      if (e.verification === 'unverified' && e.implementation !== 'not_applicable' && e.implementation !== 'blocked') problems.push(`${id}: unverified`);
    }
  }
  return problems;
}

// ── summary / render ────────────────────────────────────────────────────────
function counts(entries) {
  const impl = {}; const ver = {};
  for (const e of entries) { impl[e.implementation] = (impl[e.implementation] ?? 0) + 1; ver[e.verification] = (ver[e.verification] ?? 0) + 1; }
  return { impl, ver };
}
function render() {
  const tracker = readJson(TRACKER);
  const reqs = readJson(REQS).requirements;
  const by = new Map(tracker.entries.map((e) => [e.id, e]));
  const { impl, ver } = counts(tracker.entries);
  const lines = [
    '# Personalization Modal completion checklist',
    '',
    'Generated from `COMPLETION_TRACKER.json` by `node scripts/completion-tracker.mjs render`. Do not edit by hand.',
    '',
    'A row is only "Behavior-tested" when the test it names exists, contains an assertion and mentions the feature\'s entry point (checked by `node scripts/completion-tracker.mjs check`). Words found in a file prove nothing and are not used.',
    '',
    `**${tracker.entries.length} requirements.**`,
    '',
    'Implementation: ' + IMPLEMENTATION.filter((k) => impl[k]).map((k) => `${LABEL[k]} ${impl[k]}`).join(' · '),
    '',
    'Verification: ' + VERIFICATION.filter((k) => ver[k]).map((k) => `${LABEL[k]} ${ver[k]}`).join(' · '),
    '',
  ];
  let cat = null;
  for (const r of reqs) {
    const e = by.get(r.id);
    if (r.categoryNumber !== cat) {
      cat = r.categoryNumber;
      lines.push('', `## ${cat}. ${r.category}`, '', '| ID | Requirement | Implementation | Verification | Entry point | Behavior test | Blocker |', '|---|---|---|---|---|---|---|');
    }
    const esc = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
    lines.push(`| ${r.id} | ${esc(r.name)} | ${LABEL[e.implementation]} | ${LABEL[e.verification]} | ${esc((e.entryPoint ?? []).join(', ')) || '—'} | ${esc((e.behaviorTest ?? []).join('; ')) || '—'} | ${esc(e.blocker) || '—'} |`);
  }
  fs.writeFileSync(path.join(dir, 'INVENTORY_CHECKLIST.md'), lines.join('\n') + '\n');
}

// ── set ─────────────────────────────────────────────────────────────────────
const ARRAY_KEYS = new Set(['featureIds', 'ohbSources', 'rneSources', 'freeApis', 'behaviorTest', 'entryPoint', 'runtimeEvidence']);
function setRow(id, pairs) {
  const t = readJson(TRACKER);
  const e = t.entries.find((x) => x.id === id);
  if (!e) throw new Error(`no entry ${id}`);
  for (const p of pairs) {
    const i = p.indexOf('=');
    const k = p.slice(0, i); const v = p.slice(i + 1);
    e[k] = ARRAY_KEYS.has(k) ? v.split(';;').map((s) => s.trim()).filter(Boolean) : (v === 'null' ? null : v);
  }
  fs.writeFileSync(TRACKER, JSON.stringify(t, null, 2) + '\n');
}

const [, , cmd, ...args] = process.argv;
if (import.meta.url === `file://${process.argv[1]}`) {
  if (cmd === 'check') {
    const problems = check({ release: args.includes('--release') });
    if (problems.length) { console.error(problems.join('\n')); console.error(`\n${problems.length} problem(s)`); process.exit(1); }
    console.log('completion tracker: ok');
  } else if (cmd === 'render') { render(); console.log('rendered INVENTORY_CHECKLIST.md'); }
  else if (cmd === 'set') { setRow(args[0], args.slice(1)); }
  else if (cmd === 'summary') { console.log(JSON.stringify(counts(readJson(TRACKER).entries), null, 2)); }
  else { console.error('usage: check [--release] | render | set ID key=value ... | summary'); process.exit(2); }
}
