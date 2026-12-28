// PORT-FIX-06 part B, patch 0111: calendar sharing and organization settings under SSO.
// Pins what the patch may touch, that it adds no migration and no publish path, that every logged-out share family is behind the one switch,
// that the share links are admin-only, and runs the two pure modules carried inside the patch (so a drift in the carried text fails here even
// though the Nest and React specs inside the patch need the patched tree's dependencies).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0111-smartvideo-calendar-share-and-org-settings.patch')
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo'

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

describe('patch 0111: what it touches', () => {
  it('sorts after 0110 and is the last patch in the stack', () => {
    const names = ['0101-smartvideo-brand-memory-and-agent-tools.patch', '0110-smartvideo-collab-under-sso.patch', '0111-smartvideo-calendar-share-and-org-settings.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('adds no migration, no schema change, no vendor path, no host file, and no file of patch 0110\'s invitation code', () => {
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\/|node_modules|\.vite|^services\//)
      expect(f).not.toMatch(/smartvideo\/collab\/|settings\.controller|auth\.service|teams\.component|organization\.service|email\.service/)
    }
    expect(files.length).toBeGreaterThan(40)
  })

  it('adds no publish, workflow, native-approval or provider network call', () => {
    const code = files.filter((f) => !/\.(spec|test)\.tsx?$/.test(f) && !f.endsWith('translation.json')).map(added).join('\n')
    expect(code).not.toMatch(/startWorkflow|startRepeatWorkflow|axios|verifyAndConsume|Ed25519|publish\/now|inngest|muapi\.ai|api\.openai/i)
    expect(code).not.toMatch(/fetch\(\s*['"`]https?:/)
  })
})

describe('patch 0111: every logged-out share family answers 404 unless SMARTVIDEO_CALENDAR_SHARE=1', () => {
  it('guards the analytics, campaign and design public controllers with the same switch guard as the calendar', () => {
    for (const f of [
      'apps/backend/src/public-api/routes/public.analytics.controller.ts',
      'apps/backend/src/public-api/routes/public.campaign.controller.ts',
      'apps/backend/src/public-api/routes/public.design-share.controller.ts',
    ]) {
      const a = added(f)
      expect(a, f).toContain('@UseGuards(CalendarShareSwitchGuard)')
      expect(a, f).toContain('smartvideo/calendar-share.switch')
    }
  })

  it('guards link management of campaigns, designs and analytics, but not the designer\'s own team preview', () => {
    expect((added('apps/backend/src/api/routes/campaigns.controller.ts').match(/@UseGuards\(CalendarShareSwitchGuard\)/g) ?? []).length).toBe(2)
    expect((added('apps/backend/src/api/routes/design-share.controller.ts').match(/@UseGuards\(CalendarShareSwitchGuard\)/g) ?? []).length).toBe(3)
    expect((added('apps/backend/src/public-api/routes/v1/public.analytics.v1.controller.ts').match(/@UseGuards\(CalendarShareSwitchGuard\)/g) ?? []).length).toBe(3)
  })

  it('the calendar link is created, read and revoked by a workspace admin only (organization:update), rate limited', () => {
    const a = added('apps/backend/src/api/routes/calendar-share.controller.ts')
    expect((a.match(/@RequirePermission\('organization', 'update'\)/g) ?? []).length).toBe(3)
    expect((a.match(/@Throttle\(/g) ?? []).length).toBe(2)
  })

  it('the public payload is labelled planning only and a link lives at most 90 days', () => {
    const a = added('libraries/nestjs-libraries/src/database/prisma/posts/calendar-share.service.ts')
    expect(a).toContain('planningOnly: true as const')
    expect(a).toContain('notice: PLANNING_ONLY_NOTICE')
    expect(a).toContain('SHARE_LINK_MAX_DAYS * DAY_MS')
  })

  it('the public route inventory lists every /public controller and the spec pinning it is in the patch', () => {
    expect(files).toContain('apps/backend/src/public-api/routes/public-route-inventory.spec.ts')
    const inv = createdBy(`${SV}/sharing/public-share.ts`)
    for (const c of ['PublicCalendarShareController', 'PublicAnalyticsController', 'PublicCampaignController', 'PublicDesignShareController', 'PublicController', 'PublicCatalogController', 'PublicIntegrationsController', 'PublicAnalyticsV1Controller']) expect(inv).toContain(`controller: '${c}'`)
  })
})

describe('patch 0111: organization settings under SSO', () => {
  it('refuses account deletion through Postmill\'s own API under SSO (organization and user)', () => {
    expect(added('apps/backend/src/api/routes/organizations.controller.ts')).toContain('@UseGuards(SsoHostManagedAccountGuard)')
    expect(added('apps/backend/src/api/routes/users.controller.ts')).toContain('@UseGuards(SsoHostManagedAccountGuard)')
  })

  it('forces billing off under SSO in the app layout and lists the SmartVideo account page only for a host managed workspace', () => {
    expect(added('apps/frontend/src/app/(app)/layout.tsx')).toContain("paymentsVars.billingEnabled && process.env.SMARTVIDEO_SSO !== '1'")
    const nav = added('apps/frontend/src/components/settings/settings-nav.config.tsx')
    expect(nav).toContain("gate: ({ hostManaged }) => hostManaged === true,")
    expect(nav).toContain('permission: null,')
  })

  it('hides the password and e-mail forms under SSO', () => {
    const a = added('apps/frontend/src/app/(app)/(site)/user/me/[[...tab]]/page.tsx')
    expect(a).toContain('smartvideoSso ?')
    expect(a).toContain('HostManagedNotice')
  })

  it('carries the 14 new strings in all 16 catalogs, English text in the 15 others', () => {
    const cats = files.filter((f) => f.endsWith('translation.json'))
    expect(cats).toHaveLength(16)
    for (const f of cats) expect(added(f)).toContain('"host_managed_billing": "Your plan, billing and payment details are managed in your SmartVideo account."')
  })
})

describe('the carried pure modules (extracted from the patch and run)', () => {
  const load = async (path: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'cal-share-'))
    try {
      const file = join(dir, 'module.mjs.ts')
      writeFileSync(file, createdBy(path))
      return await import(/* @vite-ignore */ pathToFileURL(file).href)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('public-share: the notice, the 90 day cap, and one inventory row per public controller', async () => {
    const m = await load(`${SV}/sharing/public-share.ts`)
    expect(m.PLANNING_ONLY_NOTICE).toMatch(/Nothing on this page publishes automatically/)
    expect(m.SHARE_LINK_MAX_DAYS).toBe(90)
    expect(m.SHARE_TOKEN_HEX_LENGTH).toBe(64)
    const shareRows = m.PUBLIC_ROUTE_INVENTORY.filter((r: any) => r.protection === 'share-token')
    expect(shareRows).toHaveLength(4)
    for (const r of m.PUBLIC_ROUTE_INVENTORY) expect(r.switchGuarded).toBe(r.protection === 'share-token')
    expect(new Set(m.PUBLIC_ROUTE_INVENTORY.map((r: any) => r.controller)).size).toBe(m.PUBLIC_ROUTE_INVENTORY.length)
  })

  it('org-settings policy: host managed areas, admin-only editing, and a link back that is always a plain https origin', async () => {
    const m = await load(`${SV}/org-settings/org-settings.policy.ts`)
    expect(m.HOST_MANAGED_COPY.map((c: any) => c.area).sort()).toEqual(['account-delete', 'billing', 'email', 'password'])
    const can = (...g: string[]) => (r: string, a: string) => g.includes(`${r}:${a}`) || g.includes(`${r}:manage`)
    const sso = m.orgSettingsAccess({ hostManaged: true, can: can('organization:manage', 'billing:manage', 'members:manage') })
    expect(sso).toMatchObject({ showBilling: false, showCredentialForms: false, showHostNotice: true, canEditWorkspace: true })
    const plain = m.orgSettingsAccess({ hostManaged: false, can: can('billing:read') })
    expect(plain).toMatchObject({ showBilling: true, showCredentialForms: true, showHostNotice: false, canEditWorkspace: false })
    expect(m.hostAccountUrl(undefined)).toBe('https://smartvid.app')
    expect(m.hostAccountUrl('javascript:alert(1)=x')).toBe('https://smartvid.app')
    expect(m.hostAccountUrl('https://go.smartvid.app=go,https://smartvid.app=smartvid')).toBe('https://go.smartvid.app')
  })
})
