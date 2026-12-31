// PORT-FIX-04 part A, patch 0090: autopost on demand. Pins what the patch may touch, that it adds no migration and no Inngest event, that
// the upstream hourly function stays closed and that all 16 catalogs carry the new keys.
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0090-smartvideo-autopost-on-demand.patch')
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo'
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh']
const KEYS = [
  'label_autopost_ai_text', 'autopost_on_demand_form_note', 'autopost_generate_failed', 'autopost_test_failed', 'autopost_nothing_new',
  'autopost_generate_partial', 'autopost_generate_done', 'autopost_ai_missing', 'autopost_test_result', 'autopost_on_demand_banner',
  'autopost_on_demand_empty_hint', 'autopost_mode', 'autopost_last_draft', 'autopost_generate_on_demand', 'autopost_drafted',
  'autopost_generating', 'autopost_generate_drafts_now', 'autopost_test', 'ai_draft_badge', 'ai_draft_tooltip', 'creation_method_ai_draft',
  'autopost_on_demand_description',
]
/** The added lines of one file's hunks. */
const added = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
}
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('patch 0090: autopost on demand', () => {
  it('sorts after 0080 and before 0091', () => {
    const names = ['0080-smartvideo-published-import.patch', '0090-smartvideo-autopost-on-demand.patch', '0091-smartvideo-agent-draft-only.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('touches exactly the reviewed files and adds no migration', () => {
    const catalogs = LOCALES.map((l) => `libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`)
    expect([...files].sort()).toEqual([
      'apps/backend/src/api/routes/autopost.controller.ts',
      'apps/backend/src/inngest/functions/smartvideo-autopost.gate.spec.ts',
      'apps/frontend/src/components/autopost/autopost.mutations.spec.tsx',
      'apps/frontend/src/components/autopost/autopost.on-demand.spec.tsx',
      'apps/frontend/src/components/autopost/autopost.tsx',
      'apps/frontend/src/components/launches/creation.method.badge.tsx',
      'apps/frontend/src/components/launches/filters.tsx',
      'apps/frontend/src/components/launches/post-detail/post.detail.modal.tsx',
      'apps/frontend/src/components/settings/settings-nav.config.tsx',
      'libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.ts',
      'libraries/nestjs-libraries/src/dtos/autopost/autopost.dto.ts',
      `${SV}/autopost/autopost-feed.spec.ts`,
      `${SV}/autopost/autopost-feed.ts`,
      ...catalogs,
    ].sort())
    expect(files.some((f) => /migration|schema\.prisma/.test(f))).toBe(false)
  })

  it('leaves the Inngest gate and the upstream function untouched', () => {
    expect(files.some((f) => /inngest\/functions\/(index|autopost-process|smartvideo-function-gate)\.ts$/.test(f))).toBe(false)
    expect(read('services/postmill/patches/0001-smartvideo-publish-gate.patch')).toContain("/^autopost-process$/")
  })

  it('sends no Inngest event, has no timer and generates no picture in the service and the feed reader', () => {
    const svc = code(added('libraries/nestjs-libraries/src/database/prisma/autopost/autopost.service.ts'))
    const feed = code(added(`${SV}/autopost/autopost-feed.ts`))
    for (const src of [svc, feed]) {
      expect(src).not.toMatch(/inngest|setInterval|setTimeout|@Cron|step\.sleep|processCron|generateImage|generatePicture/i)
    }
    expect(svc).toMatch(/type: 'draft'/)
    expect(svc).not.toMatch(/type: '(schedule|now|update)'/)
    expect(svc).toMatch(/'AUTOPOST'/)
    expect(svc).toMatch(/langchainModel\('utility', orgId\)/)
    expect(svc).toMatch(/active: false/)
  })

  it('removes the activate route and keeps both clicked routes behind posts:create with a throttle', () => {
    const ctl = added('apps/backend/src/api/routes/autopost.controller.ts')
    expect(patch).toMatch(/^-\s+@Post\('\/:id\/active'\)/m)
    expect(ctl).toMatch(/@Post\('\/:id\/generate-drafts'\)/)
    expect(ctl).toMatch(/@Post\('\/:id\/test'\)/)
    expect(ctl.match(/@RequirePermission\('posts', 'create'\)/g)?.length).toBe(2)
    expect(ctl.match(/@Throttle\(/g)?.length).toBe(3)
  })

  it('carries every new key in all 16 catalogs', () => {
    for (const l of LOCALES) {
      const add = added(`libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`)
      for (const k of KEYS) expect(add, `${l}:${k}`).toContain(`"${k}":`)
    }
  })

  it('is listed in the patch README and the apply script header', () => {
    expect(read('services/postmill/patches/README.md')).toContain('0090-smartvideo-autopost-on-demand.patch')
    expect(read('services/postmill/apply-patches.sh')).toContain('0090 (autopost sources generate drafts only')
    expect(readdirSync(join(repo, 'services/postmill/patches'))).toContain('0090-smartvideo-autopost-on-demand.patch')
  })
})
