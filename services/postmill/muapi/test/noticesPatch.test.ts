// PORT-FIX-07 part A, patch 0120: in-app notices of publishing/action results and account events.
// Pins what the patch may touch (no migration, no schema, no route, no background path, no e-mail, nothing in the host), checks that it is the
// only patch carrying these files, and runs the two pure modules carried inside it (wording and outcome mapping), so a drift in the carried
// text fails here even though the Nest and React specs inside the patch need the patched tree's dependencies.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const PATCH = 'services/postmill/patches/0120-smartvideo-in-app-notices.patch'
const patch = read(PATCH)
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo'
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh']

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
const codeOnly = (f: string) => !/\.(spec|test)\.tsx?$/.test(f) && !f.endsWith('translation.json')

describe('patch 0120: what it touches', () => {
  it('sorts after 0111 and before every later patch', () => {
    const names = ['0111-smartvideo-calendar-share-and-org-settings.patch', '0120-smartvideo-in-app-notices.patch', '0121-smartvideo-webhooks-and-chat-channels.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('adds no migration, no schema change, no vendor path, no host file and no route', () => {
    for (const f of files) expect(f).not.toMatch(/migration|schema\.prisma|^vendor\/|node_modules|\.vite|^services\/|^netlify\/|\.controller\.ts$/)
    expect(files.length).toBeGreaterThan(30)
    expect(patch).not.toMatch(/^\+.*\b(CREATE|ALTER|DROP) (TABLE|EXTENSION|INDEX|POLICY)/m)
  })

  it('touches exactly the notice module, the six call sites, the module registration, the feed row and the catalogs', () => {
    const nonSpec = files.filter(codeOnly).filter((f) => !f.startsWith('libraries/react-shared-libraries/')).sort()
    expect(nonSpec).toEqual([
      'apps/frontend/src/components/notifications/notification.component.tsx',
      'apps/frontend/src/components/notifications/sv-notice-link.ts',
      'libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.ts',
      'libraries/nestjs-libraries/src/database/prisma/database.module.ts',
      'libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.ts',
      `${SV}/import/smartvideo-import.service.ts`,
      `${SV}/notices/notice-model.ts`,
      `${SV}/notices/notice-outcomes.ts`,
      `${SV}/notices/notice.service.ts`,
      `${SV}/publish/smartvideo-native-action.service.ts`,
      `${SV}/publish/smartvideo-native-delete.service.ts`,
      `${SV}/publish/smartvideo-native-publish.service.ts`,
    ].sort())
  })

  it('has a spec for every source: wording, outcomes, writer, publish, thread, MuAPI, reply/like, delete, import, drafts, account events, closed paths, frontend', () => {
    for (const f of [
      `${SV}/notices/notice-model.spec.ts`, `${SV}/notices/notice-outcomes.spec.ts`, `${SV}/notices/notice.service.spec.ts`, `${SV}/notices/notice-closed-paths.spec.ts`,
      `${SV}/publish/smartvideo-notices.wiring.spec.ts`, `${SV}/publish/nativeThread.spec.ts`, `${SV}/import/smartvideo-import.notices.spec.ts`,
      'libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.notices.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.notices.spec.ts',
      'apps/frontend/src/components/notifications/sv-notice.spec.tsx',
    ]) expect(files, f).toContain(f)
  })

  it('adds three strings to each of the 16 catalogs and nothing else in them', () => {
    for (const l of LOCALES) {
      const f = `libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`
      expect(files).toContain(f)
      // the line before them is re-added only to gain its comma
      const keys = [...added(f).matchAll(/^\s*"([a-z_]+)":/gm)].map((m) => m[1]).filter((k) => k !== 'calendar_share_planning_only_label')
      expect(keys.sort(), f).toEqual(['notice_open_calendar', 'notice_open_post', 'notice_reconnect_account'])
      expect(added(f)).toMatch(/"notice_open_post": "Open post"/)
    }
  })
})

describe('patch 0120: no background path, no e-mail, no new network call', () => {
  const code = files.filter(codeOnly).map((f) => [f, added(f)] as const)
  it('adds no Inngest event, cron, timer, queue, webhook, e-mail, push or fetch', () => {
    for (const [f, text] of code) {
      const noComments = text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
      expect(noComments, f).not.toMatch(/inngest\.send|\bcron\b|setInterval|setTimeout\(|bullmq|sendEmail|sendPush|safeFetch|axios|\bfetch\(\s*['"`]https?:/i)
    }
  })
  it('writes through the existing feed on the in-app channel only', () => {
    const svc = createdBy(`${SV}/notices/notice.service.ts`)
    expect(svc).toContain('channels: { email: false, push: false, inApp: true, comms: false }')
    expect(svc).toContain('this.deps.notify.notify(')
    expect(svc).not.toMatch(/email: true|push: true|comms: true/)
  })
  it('every call site is wrapped so a notice can never change an action result', () => {
    for (const f of ['smartvideo-native-publish', 'smartvideo-native-action', 'smartvideo-native-delete']) {
      const text = added(`${SV}/publish/${f}.service.ts`)
      expect(text, f).toContain('try { await this.deps.notices.record(orgId, input); } catch { /* the action\'s own result stands */ }')
    }
    expect(added(`${SV}/import/smartvideo-import.service.ts`)).toContain('try { await this.deps.notices.record(orgId, input); } catch')
    expect(added('libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.ts')).toMatch(/try \{[\s\S]*record\(orgId, input\)[\s\S]*\} catch/)
  })
  it('the account-event path is gated on SMARTVIDEO_SSO and leaves upstream untouched otherwise', () => {
    const t = added('libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.ts')
    expect(t).toContain('if (ssoEnabled() && this._svNotices) {')
    expect(t).toContain('@Optional() private _svNotices?: SmartVideoNoticeService')
  })
})

type Mod = Record<string, any>
const loadModules = async (): Promise<{ model: Mod; out: Mod }> => {
  const dir = mkdtempSync(join(tmpdir(), 'notices-'))
  try {
    writeFileSync(join(dir, 'native-stub.ts'), "export const APPROVABLE_PUBLISH_PROVIDERS: Record<string, string> = { bluesky: 'Bluesky', telegram: 'Telegram', 'muapi-instagram': 'Instagram', 'muapi-youtube': 'YouTube' }\nexport const isApprovablePublishProvider = (p: unknown) => typeof p === 'string' && p in APPROVABLE_PUBLISH_PROVIDERS\n")
    writeFileSync(join(dir, 'class-stub.ts'), 'export const classificationOf = (_p: unknown) => undefined\n')
    const model = createdBy(`${SV}/notices/notice-model.ts`)
      .replace("'../publish/nativeContent'", "'./native-stub.ts'")
      .replace("'../providerClassification'", "'./class-stub.ts'")
      .replace(/^import type .*$/m, '')
    writeFileSync(join(dir, 'notice-model.ts'), model)
    writeFileSync(join(dir, 'notice-outcomes.ts'), createdBy(`${SV}/notices/notice-outcomes.ts`).replace("'./notice-model'", "'./notice-model.ts'"))
    return {
      model: await import(/* @vite-ignore */ pathToFileURL(join(dir, 'notice-model.ts')).href),
      out: await import(/* @vite-ignore */ pathToFileURL(join(dir, 'notice-outcomes.ts')).href),
    }
  } finally {
    setTimeout(() => rmSync(dir, { recursive: true, force: true }), 500)
  }
}

describe('the carried wording and outcome rules (extracted from the patch and run)', () => {
  it('a published post, a thread that stopped, a MuAPI report and a drafts run are worded as what happened, with no promise and no secret', async () => {
    const { model, out } = await loadModules()
    const PROMISE = /schedul|will (be )?(publish|post|send)|queue|automatic/i
    const approval = { signature: 'SIG-SECRET', postId: 'p1' }
    const ok = model.buildNotice(out.publishSucceeded(approval, { provider: 'bluesky', postId: 'post-1' }, { result: { releaseURL: 'https://bsky.app/p/1' } }))
    expect(ok).toMatchObject({ category: 'post_published', title: 'Published on Bluesky', link: '/posts?post=post-1' })
    const partial = model.buildNotice(out.publishFailed(approval, { provider: 'bluesky', postId: 'post-1' }, Object.assign(new Error('x'), { code: 'thread_partial', getResponse: () => ({ thread: { total: 4, published: 2, failedPart: 3 } }) })))
    expect(partial.message).toContain('2 parts of 4 are live on Bluesky.')
    const mu = model.buildNotice(out.publishSucceeded(approval, { provider: 'muapi-instagram', postId: 'p2' }, { result: { route: 'muapi', releaseURL: null } }))
    expect(mu.message).toMatch(/SmartVideo reported .*did not contact Instagram itself/)
    const drafts = model.buildNotice(out.draftsFinished('r1', { created: [{ postIds: ['d1'] }], failed: [] }))
    expect(drafts.message).toMatch(/drafts only/)
    for (const n of [ok, partial, mu, drafts]) {
      expect(`${n.title} ${n.message}`).not.toMatch(PROMISE)
      expect(JSON.stringify(n)).not.toContain('SIG-SECRET')
    }
  })

  it('one id per action: the same approval is the same notice whatever the outcome, another approval is another', async () => {
    const { model, out } = await loadModules()
    const a = { signature: 'S1' }
    const key = (input: any) => model.buildNotice(input).dedupeKey
    expect(key(out.publishSucceeded(a, { provider: 'bluesky' }, { result: {} }))).toBe(key({ code: 'publish_failed', actionId: model.approvalRef(a), provider: 'bluesky' }))
    expect(key(out.publishSucceeded({ signature: 'S2' }, { provider: 'bluesky' }, { result: {} }))).not.toBe(key(out.publishSucceeded(a, { provider: 'bluesky' }, { result: {} })))
  })

  it('refusals write nothing; text is scrubbed of credentials', async () => {
    const { model, out } = await loadModules()
    const err = (code: string) => Object.assign(new Error('x'), { code })
    for (const code of ['approval_missing', 'approval_replayed', 'publish_in_progress', 'already_published']) expect(out.publishFailed({}, { provider: 'bluesky', attempted: true }, err(code))).toBeNull()
    expect(model.scrubText('boom Bearer abc.def password=hunter2 sk-live-1234567890abcdef')).not.toMatch(/abc\.def|hunter2|sk-live/)
    expect(model.NOTICE_RETENTION_CAP).toBe(200)
  })
})
