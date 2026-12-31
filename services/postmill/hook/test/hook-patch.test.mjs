// Repo-level checks for patch 0003 (the optional SmartVideo agent-tools hook) re-ported onto upstream v2.0.0.
// The behavioural tests (policy registration, fail-closed validation, RBAC, approval parking, MCP list) are vitest specs that the patch adds
// to the patched tree (`smartvideo.hook.spec.ts`, `load.tools.smartvideo.spec.ts`) and that run there; this file checks what can be checked
// from this repository without installing the tree: the patch applies cleanly in order, touches only what it should, keeps the hook OFF
// by default and the publishing class out, and the contract document names every field the loader enforces.
//   node --test services/postmill/hook/test/hook-patch.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../../..')
const patchFile = join(root, 'services/postmill/patches/0003-smartvideo-agent-tools-hook.patch')
const patch = readFileSync(patchFile, 'utf8')
const CHAT = 'libraries/nestjs-libraries/src/chat'

const filesIn = (text) => [...text.matchAll(/^diff --git a\/(\S+) b\/\S+$/gm)].map((m) => m[1]).sort()

test('the patch lives in the applied set (not in pending-v2) and sorts before 0004', () => {
  assert.ok(existsSync(patchFile))
  assert.ok(!existsSync(join(root, 'services/postmill/patches/pending-v2/0003-smartvideo-agent-tools-hook.patch')))
  const names = readdirSync(join(root, 'services/postmill/patches')).filter((n) => n.endsWith('.patch')).sort()
  const i = names.indexOf('0003-smartvideo-agent-tools-hook.patch')
  assert.ok(i > names.indexOf('0002-smartvideo-bulk-create-video-output.patch') && i < names.indexOf('0004-smartvideo-frame-ancestors.patch'))
})

test('it touches only the loader, the permission map, the hook and its two specs', () => {
  assert.deepEqual(filesIn(patch), [
    `${CHAT}/load.tools.service.ts`,
    `${CHAT}/load.tools.smartvideo.spec.ts`,
    `${CHAT}/tools/smartvideo.hook.spec.ts`,
    `${CHAT}/tools/smartvideo.hook.ts`,
    `${CHAT}/tools/tool-permissions.ts`,
  ])
})

test('OFF by default: no module variable means {} and nothing registered; the variable is the only switch', () => {
  assert.match(patch, /^\+\s*if \(!modulePath\) return \{\};$/m)
  assert.match(patch, /process\.env\.SMARTVIDEO_AGENT_TOOLS_MODULE/)
  // the built-in policy map is not edited: only an additive registry beside it
  assert.doesNotMatch(patch, /^[-+]\s+(integrationList|schedulePostTool|deletePost): /m)
})

test('fail closed and never publishing: allowed classes are read/write/paid only, no policy or a publishing class throws, ids must equal names', () => {
  assert.match(patch, /^\+const ALLOWED_SIDE_EFFECTS = \['read', 'write', 'paid'\] as const;$/m)
  assert.match(patch, /has no declared policy/)
  assert.match(patch, /declares the publishing class/)
  assert.match(patch, /readOnlyHint, which would bypass the approval gate/)
  assert.match(patch, /must have id/)
  assert.match(patch, /collides with an existing tool/)
  assert.match(patch, /checkAuth\(inputData, context\);\n\+\s+requireToolPermission\(context, name, inputData\);/)
})

test('loadTools() keeps the order comms gate (outside) over firewall (inside) for hook tools', () => {
  assert.match(patch, /tools\[name\] = this\._commsGate\.wrap\(name, this\._toolFirewall\.wrap\(name, tool\)\);/)
})

test('the contract document names every field the loader enforces', () => {
  const doc = readFileSync(join(root, 'docs/postmill/AGENT_TOOLS_HOOK.md'), 'utf8')
  for (const needle of ['SMARTVIDEO_AGENT_TOOLS_MODULE', 'createSmartVideoTools', 'policies', 'sideEffect', 'permissions', 'assignment', 'readOnlyHint', 'publish', 'MuAPI', 'requireToolPermission', 'checkAuth', 'approval']) {
    assert.ok(doc.includes(needle), `AGENT_TOOLS_HOOK.md does not mention ${needle}`)
  }
})

test('applies on a fresh copy of the snapshot in the real order with zero offset, fuzz and rejects (and leaves vendor untouched)', () => {
  const vendorLoader = readFileSync(join(root, 'vendor/postmill', CHAT, 'load.tools.service.ts'), 'utf8')
  assert.ok(!vendorLoader.includes('smartvideo'), 'vendor/postmill must stay verbatim upstream')
  const d = mkdtempSync(join(tmpdir(), 'hook-'))
  try {
    cpSync(join(root, 'vendor/postmill'), join(d, 'postmill'), { recursive: true })
    const r = spawnSync('bash', [join(root, 'services/postmill/apply-patches.sh'), join(d, 'postmill')], { encoding: 'utf8', env: { ...process.env, SMARTVIDEO_SKIP_BRAND: '1' } })
    assert.equal(r.status, 0, r.stderr + r.stdout)
    const out = r.stdout
    assert.ok(out.indexOf('applying 0002-smartvideo-bulk-create-video-output.patch') < out.indexOf('applying 0003-smartvideo-agent-tools-hook.patch'))
    assert.ok(out.indexOf('applying 0003-smartvideo-agent-tools-hook.patch') < out.indexOf('applying 0004-smartvideo-frame-ancestors.patch'))
    assert.doesNotMatch(out, /offset|fuzz|FAILED|rej/i)
    assert.ok(existsSync(join(d, 'postmill', CHAT, 'tools/smartvideo.hook.ts')))
  } finally { rmSync(d, { recursive: true, force: true }) }
})
