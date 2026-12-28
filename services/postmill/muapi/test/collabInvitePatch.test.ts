// PORT-FIX-06 part A, patch 0110: team invitations and membership under SmartVideo SSO.
// Pins what the patch may touch (no migration, no schema, no password, no e-mail based account lookup, nothing in the host broker) and runs the
// pure modules carried inside the patch (ledger and acceptance rules) so drift in the carried text fails here even though the Nest, React and
// Next specs inside the patch need the patched tree's dependencies.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const PATCH = 'services/postmill/patches/0110-smartvideo-collab-under-sso.patch'
const patch = read(PATCH)
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo/collab'

const createdBy = (path: string): string => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
const added = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
}
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh']

describe('patch 0110: what it touches', () => {
  it('sorts after 0101 and before the calendar-sharing patch 0111', () => {
    const names = ['0101-smartvideo-brand-memory-and-agent-tools.patch', '0110-smartvideo-collab-under-sso.patch', '0111-smartvideo-next.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('touches exactly the reviewed code files: no migration, no schema, no vendor path, no calendar-share or org-settings file', () => {
    const code = files.filter((f) => !f.endsWith('translation.json') && !/\.spec\.tsx?$/.test(f)).sort()
    expect(code).toEqual([
      'apps/backend/src/api/routes/settings.controller.ts',
      'apps/backend/src/api/routes/users.controller.ts',
      'apps/backend/src/services/auth/auth.service.ts',
      'apps/frontend/src/app/(app)/(site)/layout.tsx',
      'apps/frontend/src/components/settings/teams.component.tsx',
      `apps/frontend/src/components/smartvideo/collab/smartvideo-invite-notice.tsx`,
      `apps/frontend/src/components/smartvideo/collab/sso-invite-link.tsx`,
      `apps/frontend/src/components/smartvideo/collab/use-sso-collab.ts`,
      'apps/frontend/src/proxy.ts',
      'libraries/nestjs-libraries/src/database/prisma/organizations/organization.service.ts',
      'libraries/nestjs-libraries/src/database/prisma/users/email-verification.ts',
      'libraries/nestjs-libraries/src/dtos/settings/add.team.member.dto.ts',
      'libraries/nestjs-libraries/src/services/email.service.ts',
      `${SV}/invite-ledger.ts`,
      `${SV}/team-invites.ts`,
    ].sort())
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\/|node_modules|\.vite/)
      expect(f).not.toMatch(/calendar-share|design-share|organization\.repository\.ts|settings\.service|org-settings|provider-config/)
    }
  })

  it('adds a spec for every concern: ledger, acceptance, wiring, e-mail suppression, create-user guard, copy-link UX, banner, proxy', () => {
    for (const f of [
      `${SV}/invite-ledger.spec.ts`,
      `${SV}/team-invites.spec.ts`,
      'libraries/nestjs-libraries/src/database/prisma/organizations/organization.service.sso-invite.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/users/email-verification.sso.spec.ts',
      'libraries/nestjs-libraries/src/services/email.service.spec.ts',
      'apps/backend/src/api/routes/settings.controller.sso-invites.spec.ts',
      'apps/backend/src/services/auth/auth.service.spec.ts',
      'apps/frontend/src/components/smartvideo/collab/sso-invite-link.spec.tsx',
      'apps/frontend/src/components/smartvideo/collab/smartvideo-invite-notice.spec.tsx',
      'apps/frontend/src/proxy.spec.ts',
    ]) expect(files).toContain(f)
  })

  it('adds the strings to all 16 catalogs and nothing else in them', () => {
    for (const l of LOCALES) {
      const f = `libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`
      expect(files).toContain(f)
      const lines = added(f).split('\n').filter((x) => x.trim() && x.trim() !== '}')
      expect(lines.length, f).toBeGreaterThanOrEqual(20)
      for (const line of lines) expect(line, f).toMatch(/^\s*"(?:sv_invite_[a-z_]+|sv_open_invites|"?[a-z_]+)"\s*:|^\s*\},?$|^\s*"[a-z_]+": "[^"]*",?$/)
    }
  })

  it('creates no second login: no password, no hashing, no registration, no e-mail based account lookup, no new network call or secret', () => {
    for (const f of files.filter((x) => !/\.spec\.tsx?$/.test(x) && !x.endsWith('.json'))) {
      const text = added(f)
      expect(text, f).not.toMatch(/hashPassword|comparePassword|createOrgAndUser|createTeamUser|password\s*[:=]/i)
      expect(text, f).not.toMatch(/getUserByEmail|findFirst\(\{\s*where:\s*\{\s*email|where:\s*\{\s*email|findUnique\(\{\s*where:\s*\{\s*email/)
      expect(text, f).not.toMatch(/https?:\/\/(?!social\.example)/)
      expect(text, f).not.toMatch(/process\.env\.(?!SMARTVIDEO_|FRONTEND_URL|JWT_SECRET)[A-Z_]+/)
    }
  })

  it('closes "create user" (e-mail + password) behind the SSO guard and rate-limits invitations, revocation and acceptance', () => {
    const settings = added('apps/backend/src/api/routes/settings.controller.ts')
    expect(settings).toContain('@UseGuards(SsoNativeAuthDisabledGuard)')
    expect(settings).toMatch(/@Delete\('\/team\/invites\/:id'\)/)
    expect(settings.match(/@Throttle\(/g)?.length).toBe(2)
    expect(added('apps/backend/src/api/routes/users.controller.ts')).toContain("@Throttle({ default: { limit: 10, ttl: 60000 } })")
  })

  it('every acceptance path goes through the one gate: addUserToOrg, SSO first sign-in included', () => {
    const svc = added('libraries/nestjs-libraries/src/database/prisma/organizations/organization.service.ts')
    expect(svc).toContain('if (ssoEnabled()) {\n      return this._acceptSsoInvite(userId, id, orgId, role, roleId);')
    expect(svc).toContain('if (ssoEnabled()) {\n      return this._inviteTeamMemberSso(orgId, actor, body);')
    expect(svc).toContain("purpose: 'invite'")
    const auth = added('apps/backend/src/services/auth/auth.service.ts')
    expect(auth).toContain('this._organizationService.addUserToOrg(\n            ssoUser.id,')
  })

  it('suppresses mail to the synthetic address in the one test every e-mail path asks, and at the queue', () => {
    expect(added('libraries/nestjs-libraries/src/database/prisma/users/email-verification.ts')).toContain('isSsoSyntheticEmail(normalized)')
    expect(added('libraries/nestjs-libraries/src/services/email.service.ts')).toContain('if (isSsoSyntheticEmail(to))')
    const p0006 = read('services/postmill/patches/0006-smartvideo-seamless-login.patch')
    expect(p0006).toContain("SSO_SYNTHETIC_EMAIL_SUFFIX = '.sso.smartvid.app'")
  })

  it('adds no migration and no DDL', () => {
    expect(patch).not.toMatch(/^\+.*\b(CREATE|ALTER|DROP) (TABLE|EXTENSION|INDEX|POLICY)/m)
  })
})

describe('the host broker already gives acceptance its entitlement and no-merge guarantees (unchanged by 0110)', () => {
  const tokens = read('services/postmill/broker/src/tokens.mjs')
  it('a handoff without the social entitlement is refused, so an unpaid or other-product customer never gets a Postmill session to accept with', () => {
    expect(tokens).toContain("claims.ent.includes('social')")
    expect(tokens).toContain("'not-entitled'")
  })
  it('the same e-mail in two apps stays two identities: nothing merges accounts by address', () => {
    expect(read('services/postmill/broker/test/broker.test.mjs')).toContain('same email in two apps stays two separate Postmill identities')
  })
  it('this patch changes nothing in the broker, bridge, host-core or the app routes', () => {
    expect(files.some((f) => /services\/postmill\/(broker|bridge|host-core)|netlify\/functions/.test(f))).toBe(false)
  })
})

type Mod = Record<string, any>
const loadModules = async (): Promise<{ ledger: Mod; rules: Mod }> => {
  const dir = mkdtempSync(join(tmpdir(), 'collab-'))
  try {
    writeFileSync(join(dir, 'redis-stub.ts'), 'export const ioRedis = {}\n')
    const ledgerSrc = createdBy(`${SV}/invite-ledger.ts`).replace("'@postmill-ai/nestjs-libraries/redis/redis.service'", "'./redis-stub.ts'")
    writeFileSync(join(dir, 'invite-ledger.ts'), ledgerSrc)
    const rulesSrc = createdBy(`${SV}/team-invites.ts`).replace("'@postmill-ai/nestjs-libraries/smartvideo/collab/invite-ledger'", "'./invite-ledger.ts'")
    writeFileSync(join(dir, 'team-invites.ts'), rulesSrc)
    const ledger = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'invite-ledger.ts')).href)
    const rules = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'team-invites.ts')).href)
    return { ledger, rules }
  } finally {
    // Modules are already evaluated; the files can go.
    setTimeout(() => rmSync(dir, { recursive: true, force: true }), 500)
  }
}

const memory = () => {
  const kv = new Map<string, string>()
  const sets = new Map<string, Set<string>>()
  let n = 0
  return {
    set: async (k: string, v: string) => void kv.set(k, v),
    get: async (k: string) => kv.get(k) ?? null,
    take: async (k: string) => { const v = kv.get(k) ?? null; kv.delete(k); return v },
    del: async (k: string) => void kv.delete(k),
    sadd: async (k: string, m: string) => void (sets.get(k) ?? sets.set(k, new Set()).get(k)!).add(m),
    srem: async (k: string, m: string) => void sets.get(k)?.delete(m),
    smembers: async (k: string) => [...(sets.get(k) ?? [])],
    incr: async () => ++n,
  }
}

describe('the carried ledger and acceptance rules (extracted from the patch and run)', () => {
  it('an invite is single use, scoped to its organization and revocable', async () => {
    const { ledger } = await loadModules()
    const store = memory()
    const a = await ledger.issueInvite(store, { orgId: 'org-a', createdBy: 'u1', role: 'USER' })
    const b = await ledger.issueInvite(store, { orgId: 'org-b', createdBy: 'u2', role: 'ADMIN' })
    expect(a.id).toMatch(ledger.INVITE_ID_PATTERN)
    expect((await ledger.listInvites(store, 'org-a')).map((i: any) => i.id)).toEqual([a.id])
    expect(await ledger.claimInvite(store, 'org-b', a.id)).toBeNull()
    expect(await ledger.revokeInvite(store, 'org-b', a.id)).toBe(false)
    expect(await ledger.revokeInvite(store, 'org-b', b.id)).toBe(true)
    const wins = await Promise.all([ledger.claimInvite(store, 'org-a', a.id), ledger.claimInvite(store, 'org-a', a.id)])
    expect(wins.filter(Boolean)).toHaveLength(1)
    expect(await ledger.claimInvite(store, 'org-a', a.id)).toBeNull()
  })

  it('expires, bounds its lifetime, limits creation and open invites, and fails closed without Redis', async () => {
    const { ledger } = await loadModules()
    expect(ledger.inviteTtlSeconds({})).toBe(72 * 3600)
    expect(ledger.inviteTtlSeconds({ SMARTVIDEO_INVITE_TTL_HOURS: '1000000' })).toBe(14 * 24 * 3600)
    const store = memory()
    const rec = await ledger.issueInvite(store, { orgId: 'org-a', createdBy: 'u1', role: 'USER' }, 1000)
    expect(await ledger.claimInvite(store, 'org-a', rec.id, rec.expiresAt + 1)).toBeNull()
    for (let i = 0; i < ledger.INVITE_MAX_OPEN_PER_ORG; i += 1) await ledger.issueInvite(store, { orgId: 'org-c', createdBy: 'u1', role: 'USER' })
    await expect(ledger.issueInvite(store, { orgId: 'org-c', createdBy: 'u1', role: 'USER' })).rejects.toMatchObject({ code: 'invite_cap_reached' })
    // No ioRedis methods: the real store reports unavailable instead of accepting anything.
    await expect(ledger.redisInviteStore().take('k')).rejects.toMatchObject({ code: 'invite_store_unavailable' })
  })

  it('acceptance joins by user id only, takes the role from the server record, and gives the link back when the organization refuses', async () => {
    const { ledger, rules } = await loadModules()
    const store = memory()
    const rec = await ledger.issueInvite(store, { orgId: 'org-a', createdBy: 'owner', role: 'ADMIN', roleId: 'r1' })
    const joined: unknown[][] = []
    const deps = (ok: boolean) => ({
      store,
      membershipOf: async () => null,
      join: async (...args: unknown[]) => { joined.push(args); return ok ? { organizationId: 'org-a' } : false },
    })
    const refused = await rules.acceptSsoInvite(deps(false), 'user-2', { id: rec.id, orgId: 'org-a', role: 'USER', roleId: 'forged' })
    expect(refused).toEqual({ ok: false, reason: 'invitation_join_failed' })
    const ok = await rules.acceptSsoInvite(deps(true), 'user-2', { id: rec.id, orgId: 'org-a', role: 'USER', roleId: 'forged' })
    expect(ok.ok).toBe(true)
    expect(joined[1]).toEqual(['user-2', rec.id, 'org-a', 'ADMIN', 'r1'])
    expect(await rules.acceptSsoInvite(deps(true), 'user-3', { id: rec.id, orgId: 'org-a', role: 'USER' })).toEqual({ ok: false, reason: 'invitation_already_used' })
    for (const call of joined) expect(call.map(String).join(' ')).not.toContain('@')
  })

  it('the optional e-mail is skipped quietly in every case where it cannot work', async () => {
    const { rules } = await loadModules()
    const base = { hasProvider: true, isUnmailable: (e: string) => e.endsWith('.sso.smartvid.app') }
    expect(rules.planInviteEmail({ ...base, sendEmail: false, email: 'a@b.co' }).send).toBe(false)
    expect(rules.planInviteEmail({ ...base, sendEmail: true, email: '' }).outcome.emailSkipped).toBe('no_address')
    expect(rules.planInviteEmail({ ...base, sendEmail: true, email: 'u@app.sso.smartvid.app' }).outcome.emailSkipped).toBe('synthetic_address')
    expect(rules.planInviteEmail({ ...base, hasProvider: false, sendEmail: true, email: 'a@b.co' }).outcome.emailSkipped).toBe('no_email_provider')
    expect(rules.planInviteEmail({ ...base, sendEmail: true, email: 'a@b.co' }).send).toBe(true)
  })
})
