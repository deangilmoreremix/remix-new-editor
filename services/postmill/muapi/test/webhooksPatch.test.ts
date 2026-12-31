// PORT-FIX-07 part B, patch 0121: webhooks, chat-app channels and the (not built) host notification bridge.
// Pins what the patch may touch, that it adds no migration, no workflow, no queue and no host file, that every inline event has a call site,
// that Telegram and LINE chat are not offered, and runs the carried pure modules (so a drift in the carried text fails here even though the
// Nest and React specs inside the patch need the patched tree's dependencies).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0121-smartvideo-webhooks-and-chat-channels.patch')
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
const isSpec = (f: string) => /\.(spec|test)\.tsx?$/.test(f)

describe('patch 0121: what it touches', () => {
  it('sorts after 0111', () => {
    const names = ['0111-smartvideo-calendar-share-and-org-settings.patch', '0121-smartvideo-webhooks-and-chat-channels.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('adds no migration, no schema change, no vendor path and no host file', () => {
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\/|node_modules|\.vite|^services\/|^netlify\/|^src\//)
    }
    expect(files.length).toBeGreaterThan(40)
  })

  it('adds no workflow, queue, cron, Inngest function or timer-based retry', () => {
    const code = files.filter((f) => !isSpec(f) && !f.endsWith('translation.json')).map(added).join('\n')
    expect(code).not.toMatch(/inngest\.createFunction|new Queue\(|bullmq|node-cron|setInterval|startWorkflow|startRepeatWorkflow/i)
    expect(code).not.toMatch(/axios|muapi\.ai|api\.openai/i)
  })

  it('touches the translation catalogs of all 16 languages', () => {
    const catalogs = files.filter((f) => f.endsWith('translation.json')).map((f) => /locales\/([a-z]+)\//.exec(f)![1]).sort()
    expect(catalogs).toEqual(['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh'])
  })
})

describe('patch 0121: webhooks fire inline at the point of completion', () => {
  it('every inline event has a call site that does not await the delivery', () => {
    expect(added(`${SV}/publish/smartvideo-native-publish.service.ts`)).toMatch(/emitWebhook\(orgId, 'post\.published'[\s\S]*emitWebhook\(orgId, 'post\.failed'/)
    expect(added(`${SV}/publish/smartvideo-native-delete.service.ts`)).toMatch(/emitWebhook\(orgId, 'post\.deleted'/)
    expect(added(`${SV}/publish/smartvideo-native-action.service.ts`)).toMatch(/emitWebhook\(orgId, 'comment\.like'/)
    expect(added(`${SV}/import/smartvideo-import.service.ts`)).toMatch(/emitWebhook\(orgId, 'posts\.imported'/)
    expect(added('libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts')).toMatch(/isAgentCreationMethod\(creationMethod\) && body\.type === 'draft'/)
    const calls = ['publish/smartvideo-native-publish.service.ts', 'publish/smartvideo-native-delete.service.ts', 'publish/smartvideo-native-action.service.ts', 'import/smartvideo-import.service.ts'].map((f) => added(`${SV}/${f}`)).join('\n')
    expect(calls).not.toMatch(/await\s+emitWebhook|return\s+emitWebhook/)
  })

  it('delivery is signed, refuses redirects, is bounded, capped, and sends no secret', () => {
    const svc = added('libraries/nestjs-libraries/src/database/prisma/webhooks/webhooks.service.ts')
    expect(svc).toMatch(/sign: webhookSignature/)
    expect(svc).toMatch(/inlineWebhookTimeoutMs\(webhookTimeoutMs\(\)\)/)
    expect(svc).toMatch(/this\._rate\.take\(orgId, webhooks\.length\)/)
    expect(svc).toMatch(/webhookCapPerOrg\(\)/)
    expect(createdBy(`${SV}/webhooks/webhook-delivery.ts`)).toMatch(/refuseRedirects: true/)
    expect(added('libraries/nestjs-libraries/src/dtos/webhooks/safe.fetch.ts')).toMatch(/Redirects are not followed/)
    expect(createdBy(`${SV}/webhooks/webhook-sink.ts`)).toMatch(/token\|secret\|password/)
  })

  it('the Settings list adds exactly the four SmartSocial events and drops nothing', () => {
    const tsx = added('apps/frontend/src/components/webhooks/webhooks.tsx')
    for (const e of ['post.deleted', 'comment.like', 'posts.imported', 'draft.created']) expect(tsx).toContain(`value: '${e}'`)
    expect(added('libraries/nestjs-libraries/src/dtos/webhooks/webhooks.events.ts')).toMatch(/'post\.deleted'[\s\S]*'comment\.like'[\s\S]*'posts\.imported'[\s\S]*'draft\.created'/)
  })
})

describe('patch 0121: chat apps that cannot work are not offered', () => {
  it('Telegram and LINE are filtered from the list, the links, and every save or resolve path', () => {
    const table = createdBy(`${SV}/comms/chat-channels.ts`)
    expect(table).toMatch(/telegram: 'Telegram chat is not available in SmartSocial/)
    expect(table).toMatch(/line: 'LINE chat is not available in SmartSocial/)
    expect(table).toMatch(/!ssoEnabled\(\)/)
    const svc = added('libraries/nestjs-libraries/src/comms/comms-config.service.ts')
    expect(svc).toMatch(/isCommsChannelAvailable\(identifier\)/)
    expect(svc).toMatch(/isCommsChannelAvailable\(manifest\.providerId\)/)
    expect(added('apps/backend/src/api/routes/comms-settings.controller.ts')).toMatch(/isCommsChannelAvailable\(l\.identifier\)/)
  })

  it('Matrix "Sync now" (patch 0025) is not touched', () => {
    expect(files.some((f) => /comms\.tab\.tsx$|comms-matrix-sync/.test(f))).toBe(false)
  })
})

describe('the carried pure modules (extracted from the patch and run)', () => {
  const load = async (path: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'webhooks-'))
    try {
      const file = join(dir, 'module.mjs.ts')
      writeFileSync(file, createdBy(path))
      return await import(/* @vite-ignore */ pathToFileURL(file).href)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }

  it('webhook-delivery: signed body, no redirect, timeout, and a classified (never raw) error', async () => {
    const m = await load(`${SV}/webhooks/webhook-delivery.ts`)
    const calls: any[] = []
    const ok = await m.deliverWebhook('https://h.example/x', 'post.published', '{"a":1}', { fetch: async (u: string, i: any) => (calls.push([u, i]), { status: 204 }), sign: (b: string) => `sig(${b})`, timeoutMs: 1000 })
    expect(ok).toEqual({ ok: true, status: 204, code: 'delivered' })
    expect(calls[0][1].headers['X-Postmill-Signature']).toBe('sig({"a":1})')
    expect(calls[0][1].refuseRedirects).toBe(true)
    const bad = await m.deliverWebhook('https://h.example/x', 'post.failed', '{}', { fetch: async () => { throw new Error('connect ECONNREFUSED https://h.example/x?token=SECRET') }, sign: () => 's', timeoutMs: 1000 })
    expect(bad).toEqual({ ok: false, status: 0, code: 'network_error' })
    expect(m.inlineWebhookTimeoutMs(60000)).toBe(5000)
    expect(m.webhookCapPerOrg({})).toBe(10)
    expect(m.webhookRatePerMinute({})).toBe(60)
    const rl = m.createOrgRateLimiter(() => 2, () => 0)
    expect([rl.take('o'), rl.take('o'), rl.take('o')]).toEqual([true, true, false])
  })

  it('webhook-sink: never throws, drops credential-shaped keys', async () => {
    const m = await load(`${SV}/webhooks/webhook-sink.ts`)
    expect(() => m.emitWebhook('org', 'post.published', {})).not.toThrow()
    m.setWebhookSink(() => { throw new Error('boom') })
    expect(() => m.emitWebhook('org', 'post.published', { postId: 'p' })).not.toThrow()
    const seen: any[] = []
    m.setWebhookSink(async (...a: any[]) => { seen.push(a) })
    m.emitWebhook('org', 'post.published', { postId: 'p', accessToken: 'AAA', approvalId: 'B', releaseURL: 'https://x.test/p' }, { integrationId: 'i1' })
    expect(seen[0]).toEqual(['org', 'post.published', { postId: 'p', releaseURL: 'https://x.test/p' }, { integrationId: 'i1' }])
    m.setWebhookSink(null)
  })
})

describe('patch 0121: the host notification bridge is not built', () => {
  it('adds no bridge message type and touches no host file', () => {
    expect(files.some((f) => /bridge|^services|^src\/|^app\/|^netlify\//.test(f))).toBe(false)
    const protocol = read('services/postmill/bridge/src/protocol.ts')
    expect(protocol).not.toMatch(/notify|notification|toast/i)
  })
})
