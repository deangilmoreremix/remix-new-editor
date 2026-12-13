#!/usr/bin/env node
/**
 * One shared Scrapling worker lives in both repositories (remix-new-editor is the deploy source). This keeps the two copies from drifting.
 *
 *   node scripts/worker-parity.mjs --write                 write services/scrapling-worker/PARITY_MANIFEST.json (sha256 of every source file)
 *   node scripts/worker-parity.mjs --check                 fail if this copy no longer matches its own manifest
 *   node scripts/worker-parity.mjs --compare <other repo>  fail if the other repo's worker differs file by file, and print the result
 *
 * Caches and the manifest itself are not hashed.
 */
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

const SKIP_DIRS = new Set(['__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', 'node_modules', '.venv', '.git'])
const MANIFEST = 'PARITY_MANIFEST.json'
const workerDir = (repo) => join(resolve(repo), 'services', 'scrapling-worker')

function walk(dir, base = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name) || name.endsWith('.pyc')) continue
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, base, out)
    else if (name !== MANIFEST) out.push(relative(base, p).split('\\').join('/'))
  }
  return out
}
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
export function hashes(repo) {
  const dir = workerDir(repo)
  return Object.fromEntries(walk(dir).map((f) => [f, sha(join(dir, f))]))
}
const read = (repo) => JSON.parse(readFileSync(join(workerDir(repo), MANIFEST), 'utf8'))

const [mode, other] = process.argv.slice(2)
const here = resolve(new URL('..', import.meta.url).pathname)
if (mode === '--write') {
  const files = hashes(here)
  writeFileSync(join(workerDir(here), MANIFEST), JSON.stringify({ note: 'sha256 of every worker source and test file; regenerate with node scripts/worker-parity.mjs --write', files }, null, 2) + '\n')
  console.log(`wrote ${Object.keys(files).length} hashes`)
} else if (mode === '--check') {
  const want = read(here).files, got = hashes(here)
  const bad = [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((f) => want[f] !== got[f])
  if (bad.length) { console.error(`worker differs from its manifest: ${bad.join(', ')}`); process.exit(1) }
  console.log(`worker matches its manifest (${Object.keys(got).length} files)`)
} else if (mode === '--compare' && other) {
  if (!existsSync(workerDir(other))) { console.error('no worker folder in ' + other); process.exit(2) }
  const a = hashes(here), b = hashes(other)
  const all = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()
  const diff = all.filter((f) => a[f] !== b[f])
  const result = { compared: all.length, identical: all.length - diff.length, different: diff.map((f) => ({ file: f, here: a[f] ?? null, other: b[f] ?? null })) }
  const sameManifest = existsSync(join(workerDir(other), MANIFEST)) && JSON.stringify(read(here)) === JSON.stringify(read(other))
  console.log(JSON.stringify({ ...result, manifestsIdentical: sameManifest }, null, 2))
  process.exit(diff.length || !sameManifest ? 1 : 0)
} else { console.error('usage: --write | --check | --compare <other repo>'); process.exit(2) }
