#!/usr/bin/env node
/* global URL */
/**
 * Measures how far the two copies of the shared Personalization modal have drifted.
 *   OpenHiggsBolt: src/shared/personalization      remix-new-editor: src/features/personalization/shared/personalization
 * Usage: node scripts/personalization-drift.mjs [--files] [--json]   (OHB_ROOT / RNE_ROOT override the sibling-folder defaults)
 *
 * For every file in both copies it counts the lines only OpenHiggsBolt has and the lines only remix-new-editor has, then splits each
 * difference into hunks: a PURE hunk adds lines to one side and touches nothing on the other (safe to apply mechanically), a MIXED hunk
 * is a place both sides edited (needs a careful merge). Lint-directive lines (eslint-disable, 'use client', @ts-ignore) are ignored.
 * Whole files that exist on only one side are listed too. Tests are excluded.
 */
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..')
const pick = (rel, ...candidates) => candidates.find((c) => fs.existsSync(path.join(c, rel)))
const OHB = process.env.OHB_ROOT || pick('src/shared/personalization', here, path.resolve(here, '../OpenHiggsBolt'))
const RNE = process.env.RNE_ROOT || pick('src/features/personalization/shared/personalization', here, path.resolve(here, '../remix-new-editor'))
if (!OHB || !RNE) { console.error('Could not find both repositories; set OHB_ROOT and RNE_ROOT.'); process.exit(2) }
const O = path.join(OHB, 'src/shared/personalization')
const R = path.join(RNE, 'src/features/personalization/shared/personalization')
const NOISE = /eslint-disable|'use client'|"use client"|@ts-ignore/
const showFiles = process.argv.includes('--files'), asJson = process.argv.includes('--json')

const walk = (dir, base = dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== '__tests__' && e.name !== 'node_modules') walk(p, base, out) } else if (/\.(ts|tsx|js|json)$/.test(e.name)) out.push(path.relative(base, p))
  }
  return out
}
const real = (l) => l.trim() && !NOISE.test(l)
const hunks = (a, b) => {
  let out
  try { out = execFileSync('diff', ['-U0', a, b], { encoding: 'utf8', maxBuffer: 1 << 26 }) } catch (e) { out = e.stdout || '' }
  const hs = []
  let cur = null
  for (const l of out.split('\n')) {
    if (l.startsWith('@@')) { cur = { minus: [], plus: [] }; hs.push(cur) }
    else if (cur && l.startsWith('-') && !l.startsWith('---')) cur.minus.push(l.slice(1))
    else if (cur && l.startsWith('+') && !l.startsWith('+++')) cur.plus.push(l.slice(1))
  }
  return hs
}

const ofiles = new Set(walk(O)), rfiles = new Set(walk(R))
const onlyO = [...ofiles].filter((f) => !rfiles.has(f)).sort(), onlyR = [...rfiles].filter((f) => !ofiles.has(f)).sort()
let identical = 0
const rows = []
for (const f of [...ofiles].filter((x) => rfiles.has(x)).sort()) {
  const a = path.join(O, f), b = path.join(R, f)
  if (fs.readFileSync(a).equals(fs.readFileSync(b))) { identical++; continue }
  const hs = hunks(a, b)   // '-' = OpenHiggsBolt only, '+' = remix-new-editor only
  const ohbOnly = hs.reduce((n, h) => n + h.minus.filter(real).length, 0), rneOnly = hs.reduce((n, h) => n + h.plus.filter(real).length, 0)
  if (!ohbOnly && !rneOnly) continue
  const pureRne = hs.filter((h) => !h.minus.some(real) && h.plus.some(real)), pureOhb = hs.filter((h) => !h.plus.some(real) && h.minus.some(real))
  const mixed = hs.filter((h) => h.minus.some(real) && h.plus.some(real))
  rows.push({ file: f, ohbOnly, rneOnly, pureRneHunks: pureRne.length, pureOhbHunks: pureOhb.length, mixedHunks: mixed.length })
}
const sum = (k) => rows.reduce((n, r) => n + r[k], 0)
const result = {
  identicalFiles: identical, differingFiles: rows.length,
  oneSidedFiles: { remixOnly: rows.filter((r) => !r.ohbOnly).length, openHiggsOnly: rows.filter((r) => !r.rneOnly).length },
  lines: { onlyInRemixNewEditor: sum('rneOnly'), onlyInOpenHiggsBolt: sum('ohbOnly') },
  hunks: { pureAdditionsFromRemix: sum('pureRneHunks'), pureAdditionsFromOpenHiggs: sum('pureOhbHunks'), mixed: sum('mixedHunks') },
  filesOnlyInRemixNewEditor: onlyR, filesOnlyInOpenHiggsBolt: onlyO,
}
if (asJson) { console.log(JSON.stringify({ ...result, rows }, null, 2)); process.exit(0) }
console.log(`identical files: ${result.identicalFiles}   differing (beyond lint lines): ${result.differingFiles}`)
console.log(`lines only in remix-new-editor: ${result.lines.onlyInRemixNewEditor}   only in OpenHiggsBolt: ${result.lines.onlyInOpenHiggsBolt}`)
console.log(`hunks: pure additions from remix ${result.hunks.pureAdditionsFromRemix}, from OpenHiggsBolt ${result.hunks.pureAdditionsFromOpenHiggs}, mixed (both edited the place) ${result.hunks.mixed}`)
console.log(`whole files only in remix-new-editor: ${onlyR.length}   only in OpenHiggsBolt: ${onlyO.length}`)
if (showFiles) {
  console.log('\nlargest differences (remix-only / OHB-only lines, pure hunks R/O, mixed hunks):')
  for (const r of [...rows].sort((x, y) => y.rneOnly + y.ohbOnly - x.rneOnly - x.ohbOnly).slice(0, 40)) console.log(`  ${String(r.rneOnly).padStart(4)} / ${String(r.ohbOnly).padStart(4)}   pure ${r.pureRneHunks}/${r.pureOhbHunks}  mixed ${r.mixedHunks}   ${r.file}`)
  console.log('\nonly in remix-new-editor:\n  ' + onlyR.join('\n  ')); console.log('\nonly in OpenHiggsBolt:\n  ' + onlyO.join('\n  '))
}
