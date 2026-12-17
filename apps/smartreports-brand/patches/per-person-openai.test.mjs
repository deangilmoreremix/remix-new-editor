import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { applyTo, FILES, MARK, VITALS_MARK } from './per-person-openai.mjs';

const vendored = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../smartreports');
const dirs = [];
function copy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pr-patch-test-'));
  dirs.push(root);
  for (const rel of Object.keys(FILES)) { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.copyFileSync(path.join(vendored, rel), path.join(root, rel)); }
  return root;
}
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });
const read = (root, rel) => fs.readFileSync(path.join(root, rel), 'utf8');

describe('per-person OpenAI patch', () => {
  it('applies to the vendored upstream files and changes nothing in the vendored copy', () => {
    const before = Object.keys(FILES).map((f) => read(vendored, f));
    const root = copy();
    assert.equal(applyTo(root), 5); // three edited files and two new ones
    assert.deepEqual(Object.keys(FILES).map((f) => read(vendored, f)), before);
    const provider = read(root, 'src/lib/ai/providers/openai.ts');
    const route = read(root, 'src/app/api/audit/route.ts');
    assert.ok(provider.includes(MARK) && route.includes(MARK));
    assert.match(route, /runWithPersonOpenAIKey\(request\.headers\.get\("x-pr-openai-key"\), \(\) => runAuditPipeline\(\{/);
    assert.match(route, /\}\)\)\n\s+\.then\(async \(\{ result, scores \}\)/);
  });

  it('counts a measured zero (a perfect layout shift) as passing, and a missing measurement as not passed', () => {
    const root = copy(); applyTo(root);
    const code = read(root, 'src/lib/agents/tools/pagespeed.ts');
    assert.ok(code.includes(VITALS_MARK));
    assert.match(code, /const clsPass = typeof cls === "number" \? cls <= 0\.1 : false;/);
    // Evaluate the three patched lines the way the file does, with the values the PageSpeed response can give.
    const lines = code.split('\n').filter((l) => /^\s*const (lcp|cls|inp)Pass = /.test(l)).map((l) => l.trim().replace(/^const /, 'var ')).join('\n');
    const pass = (lcp, cls, inp) => new Function('lcp', 'cls', 'inp', `${lines}\nreturn [lcpPass, clsPass, inpPass];`)(lcp, cls, inp);
    assert.deepEqual(pass(1200, 0, 80), [true, true, true], 'CLS 0 passes');
    assert.deepEqual(pass(0, 0, 0), [true, true, true], 'zero is a measurement');
    assert.deepEqual(pass(3000, 0.3, 500), [false, false, false], 'real failures still fail');
    assert.deepEqual(pass(undefined, undefined, undefined), [false, false, false], 'not measured is not passed');
    assert.deepEqual(pass(null, null, null), [false, false, false]);
    // The findings below the flags only speak when a value exists and failed, so a zero adds no false finding.
    assert.match(code, /if \(!clsPass && cls\)/);
    // Everything else in the file is untouched.
    const upstream = read(vendored, 'src/lib/agents/tools/pagespeed.ts').split('\n');
    const patched = code.split('\n');
    assert.equal(patched.length - upstream.length, 1, 'one comment line added, three lines changed in place');
  });

  it('leaves no way to use a key of the pod\'s own', () => {
    const provider = read((() => { const r = copy(); applyTo(r); return r; })(), 'src/lib/ai/providers/openai.ts');
    // Codex logins and the environment's key and OAuth token are only reachable after an early return in person-only mode.
    assert.match(provider, /function getCodexCreds\(\): CodexCredentials \| null \{\n  if \(PERSON_KEYS_ONLY\) return null;/);
    assert.match(provider, /if \(scope\) return scope\.apiKey \? .*: null;\n  if \(PERSON_KEYS_ONLY\) return null;\n\n  if \(_client !== undefined\)/);
    assert.match(provider, /export function isUsingCodex\(\): boolean \{\n  if \(PERSON_KEYS_ONLY\) return false;/);
    assert.match(provider, /const PERSON_KEYS_ONLY = true;/);
    // The per-person client never carries the pod's organisation id.
    const build = provider.slice(provider.indexOf('function buildPersonClient'), provider.indexOf('// Codex state'));
    assert.ok(!/OPENAI_ORG_ID|OPENAI_API_KEY|OPENAI_OAUTH_TOKEN/.test(build));
  });

  it('refuses to apply twice, and changes nothing when it refuses', () => {
    const root = copy(); applyTo(root);
    const snapshot = Object.keys(FILES).map((f) => read(root, f));
    assert.throws(() => applyTo(root), /already exists|already patched/);
    assert.deepEqual(Object.keys(FILES).map((f) => read(root, f)), snapshot);
  });

  it('fails loudly, writing nothing, when upstream has moved the code it expects', () => {
    const root = copy();
    const route = path.join(root, 'src/app/api/audit/route.ts');
    fs.writeFileSync(route, fs.readFileSync(route, 'utf8').replace('runAuditPipeline({', 'runAuditPipelineV2({'));
    const providerBefore = read(root, 'src/lib/ai/providers/openai.ts');
    assert.throws(() => applyTo(root), /matched 0 places.*Upstream changed/);
    assert.equal(read(root, 'src/lib/ai/providers/openai.ts'), providerBefore, 'the first file must not be half-patched');
  });

  it('adds the public-only fetch files and never overwrites an instrumentation file upstream ships itself', () => {
    const root = copy(); applyTo(root);
    assert.match(read(root, 'src/instrumentation.ts'), /installPublicOnlyFetch/);
    assert.match(read(root, 'src/lib/public-only-fetch.ts'), /SmartVideo patch: public-only fetch/);
    const other = copy();
    fs.writeFileSync(path.join(other, 'src/instrumentation.ts'), 'export async function register() { /* upstream */ }\n');
    const route = read(other, 'src/app/api/audit/route.ts');
    assert.throws(() => applyTo(other), /src\/instrumentation\.ts already exists/);
    assert.equal(read(other, 'src/app/api/audit/route.ts'), route, 'nothing may be half-patched');
    assert.equal(read(other, 'src/instrumentation.ts'), 'export async function register() { /* upstream */ }\n');
  });

  it('fails when a file is missing', () => {
    const root = copy(); fs.rmSync(path.join(root, 'src/app/api/audit/route.ts'));
    assert.throws(() => applyTo(root), /route\.ts not found/);
  });
});
