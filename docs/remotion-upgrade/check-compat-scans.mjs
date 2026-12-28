// Phase 22 scans against the base branch (default origin/develop).
//  1. Gating/entitlement files: are any of them different from the base?
//  2. Added source lines that could start a network call (fetch, XHR, MuAPI, AI vendor names, /api/ paths).
// Usage (repo root): node docs/remotion-upgrade/check-compat-scans.mjs [baseRef]   -> writes docs/remotion-upgrade/compat-scan.json, prints a summary.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
const args = process.argv.slice(2)
const noWrite = args.includes('--no-write')
const base = args.find((a) => !a.startsWith('--')) || 'origin/develop'
const git = (...a) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 })
const resolvable = (() => { try { git('rev-parse', '--verify', base); return true } catch { return false } })()
if (!resolvable) { console.error(`base ref ${base} not available`); process.exit(2) }
const mergeBase = git('merge-base', base, 'HEAD').trim()
const GATING = /(entitle|\/access\/|gating|paywall|quota|usageLimit|creditGate|planGuard|planLimit|tokenGate|accountGate|codeGate|directorGate|onboarding\/gate|requirePlan|subscription)/i
const SKIP = /(_upstream|__tests__|\.test\.|CreditsRoll|credits-roll|\.md$)/
const tracked = git('ls-files', 'src', 'netlify', 'supabase').split('\n').filter((f) => f && GATING.test(f) && !SKIP.test(f))
const changed = new Set(git('diff', '--name-only', mergeBase, 'HEAD').split('\n').filter(Boolean))
// A gating file that did not exist on the base is an addition, not a modification of existing gating code; it is listed separately
// (gatingFilesAdded) so it stays visible, but it does not count as "changed".
const addedFiles = new Set(git('diff', '--name-only', '--diff-filter=A', mergeBase, 'HEAD').split('\n').filter(Boolean))
const gating = tracked.map((f) => ({ file: f, changedVsBase: changed.has(f) && !addedFiles.has(f), addedVsBase: addedFiles.has(f) }))
// Files that import a gating module and are changed
const GATING_USE = /(access\/entitlements|clerkEntitlements|SmartVideoAccess|apiRequireEntitlement|requireEntitlement)/
// A changed file only counts when its own diff adds or removes a line that touches gating code. A file that merely
// contains an unchanged entitlement import or call (for example TimelineEditorPage.jsx) is still flagged if that line changes.
const touchesGating = (f) => git('diff', '-U0', mergeBase, 'HEAD', '--', f).split('\n').some((l) => (l.startsWith('+') || l.startsWith('-')) && !l.startsWith('+++') && !l.startsWith('---') && GATING_USE.test(l))
const importers = [...changed].filter((f) => /\.(tsx?|jsx?|mjs)$/.test(f) && fs.existsSync(f)).filter((f) => !/check-compat-scans\.mjs$/.test(f)).filter((f) => GATING_USE.test(fs.readFileSync(f, 'utf8'))).filter(touchesGating)
// Added lines
const diff = git('diff', '-U0', mergeBase, 'HEAD', '--', '*.ts', '*.tsx', '*.js', '*.jsx', '*.mjs', ':!docs', ':!**/__tests__/**', ':!**/*.test.*')
const NET = /\bfetch\s*\(|XMLHttpRequest|\baxios\b|\bWebSocket\b|sendBeacon|muapi|api\.openai|openai|anthropic|replicate\.|fal\.ai|elevenlabs|\/api\/|\/\.netlify\/functions/i
const added = []
let file = ''
for (const line of diff.split('\n')) {
  if (line.startsWith('+++ b/')) file = line.slice(6)
  else if (line.startsWith('+') && !line.startsWith('+++') && NET.test(line)) added.push({ file, line: line.slice(1).trim().slice(0, 200) })
}
const out = { base, mergeBase, head: git('rev-parse', 'HEAD').trim(), changedFileCount: changed.size, gatingFiles: gating.length, gatingFilesChanged: gating.filter((g) => g.changedVsBase).map((g) => g.file), gatingFilesAdded: gating.filter((g) => g.addedVsBase).map((g) => g.file), changedFilesImportingGating: importers, addedNetworkLines: added }
if (!noWrite) fs.writeFileSync('docs/remotion-upgrade/compat-scan.json', JSON.stringify(out, null, 1) + '\n')
console.log(JSON.stringify({ gatingFiles: out.gatingFiles, gatingFilesChanged: out.gatingFilesChanged, changedFilesImportingGating: importers, addedNetworkLines: added.length, added }, null, 1))
