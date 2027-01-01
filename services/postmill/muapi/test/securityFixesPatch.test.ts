// PORT-FIX-09 part A, patch 0130: upstream security fixes taken without moving the v2.0.0 snapshot.
// Pins the override lines, the lockfile resolutions, the avatar privacy change, that every item names its upstream commit, and that the
// vendored (pristine) tree really contains the vulnerable versions this patch moves (so "applicable" stays true until someone upgrades).
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0130-smartvideo-upstream-security-fixes.patch')
const section = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next)
}
const added = (path: string) => section(path).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
const removed = (path: string) => section(path).split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).map((l) => l.slice(1)).join('\n')

describe('patch 0130: what it touches', () => {
  it('sorts after 0121 and touches only the workspace file, the lockfile and the avatar files', () => {
    const names = ['0121-smartvideo-webhooks-and-chat-channels.patch', '0130-smartvideo-upstream-security-fixes.patch']
    expect([...names].sort()).toEqual(names)
    const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1]).sort()
    expect(files).toEqual([
      'apps/frontend/src/components/settings/teams.component.tsx',
      'apps/frontend/src/components/ui/data-table.tsx',
      'apps/frontend/src/components/ui/user-avatar.spec.tsx',
      'apps/frontend/src/components/ui/user-avatar.tsx',
      'pnpm-lock.yaml',
      'pnpm-workspace.yaml',
    ])
  })

  it('names the upstream commit of every ported item and leaves Next.js alone', () => {
    for (const sha of ['86a0d6a8b', '01f28b80a', '2b54a7ad5', '4202eee79', '3477cee1c']) expect(patch).toContain(sha)
    expect(added('pnpm-workspace.yaml')).not.toMatch(/^\s*next:/m)
    expect(added('pnpm-workspace.yaml')).not.toMatch(/minimumReleaseAge|trustPolicy/)
  })
})

describe('patch 0130: overrides', () => {
  const ws = added('pnpm-workspace.yaml')
  it('pins each patched floor exactly as upstream does', () => {
    expect(ws).toContain("'http-cache-semantics@<4.3.0': '>=4.3.0 <5'")
    expect(ws).toContain("'parse5@>=7.0.0 <8.1.1': '>=8.1.1 <9'")
    expect(ws).toContain("'axios': '^1.21.0'")
    expect(ws).toContain("'es-toolkit': '^1.53.1'")
    expect(ws).toContain("'probe-image-size': '^7.5.0'")
  })
  it('removes only the lines it replaces', () => {
    expect(removed('pnpm-workspace.yaml').split('\n').map((l) => l.trim()).sort()).toEqual(["'axios': '^1.20.0'", "'probe-image-size': '^7.4.0'"])
  })
  it('lockfile overrides block carries the same five keys and resolves the patched versions', () => {
    const lock = added('pnpm-lock.yaml')
    expect(lock).toContain("http-cache-semantics@<4.3.0: '>=4.3.0 <5'")
    expect(lock).toContain("parse5@>=7.0.0 <8.1.1: '>=8.1.1 <9'")
    expect(lock).toContain('axios: ^1.21.0')
    expect(lock).toContain('es-toolkit: ^1.53.1')
    expect(lock).toContain('probe-image-size: ^7.5.0')
    for (const pkg of ['parse5@8.1.1:', 'http-cache-semantics@4.3.0:', 'probe-image-size@7.5.0:', 'axios@1.23.0:', 'es-toolkit@1.54.0:']) expect(lock).toContain(`  ${pkg}`)
    expect(lock).not.toMatch(/^\+\s+(parse5@7\.|parse5@8\.0|http-cache-semantics@4\.2|probe-image-size@7\.4|es-toolkit@1\.47)/m)
  })
})

describe('patch 0130: the vendored tree is still the vulnerable one (applicable stays true)', () => {
  const lock = read('vendor/postmill/pnpm-lock.yaml')
  it('contains the versions the patch replaces', () => {
    for (const v of ['parse5@7.3.0:', 'parse5@8.0.1:', 'http-cache-semantics@4.2.0:', 'probe-image-size@7.4.0:', 'axios@1.20.0:', 'es-toolkit@1.47.0:']) expect(lock).toContain(`  ${v}`)
  })
  it('already has the Next.js line that fixes the seven advisories (16.5.1), so nothing is bumped', () => {
    expect(lock).toContain('  next@16.5.1:')
    expect(read('vendor/postmill/apps/frontend/package.json')).toContain('"next": "16.5.1"')
  })
})

describe('patch 0130: avatar privacy (3477cee1c)', () => {
  it('the team list no longer builds an external avatar URL from member names', () => {
    const t = added('apps/frontend/src/components/settings/teams.component.tsx')
    expect(removed('apps/frontend/src/components/settings/teams.component.tsx')).toContain('ui-avatars.com')
    expect(t).not.toMatch(/ui-avatars|getAvatarUrl/)
    expect(t).toContain('email={m.user.email}')
  })
  it('the carried component and the carried files never mention an external avatar service', () => {
    expect(added('apps/frontend/src/components/ui/user-avatar.tsx')).not.toMatch(/https?:\/\//)
    expect(added('apps/frontend/src/components/ui/data-table.tsx')).not.toMatch(/https?:\/\//)
    expect(added('apps/frontend/src/components/ui/user-avatar.spec.tsx')).toContain("not.toContain('ui-avatars.com')")
  })
})
