// PORT-FIX-03, patch 0080: published-post import. Pins what the patch may touch, that the shared table is carried byte for byte, that the
// upstream automatic import stays closed and that all 16 catalogs carry the new keys.
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const p0080 = read('services/postmill/patches/0080-smartvideo-published-import.patch')
const p0001 = read('services/postmill/patches/0001-smartvideo-publish-gate.patch')
const files = [...p0080.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo'
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh']

const createdBy = (path: string): string => {
  const at = p0080.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = p0080.slice(p0080.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}

describe('patch 0080: published-post import', () => {
  it('sorts after 0073 and is the last patch', () => {
    const names = ['0073-smartvideo-native-remote-delete.patch', '0080-smartvideo-published-import.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('carries providerImport.ts byte for byte from the host copy', () => {
    expect(createdBy(`${SV}/providerImport.ts`)).toBe(read('services/postmill/muapi/src/providerImport.ts'))
  })

  it('touches exactly the reviewed files', () => {
    const catalogs = LOCALES.map((l) => `libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`)
    expect([...files].sort()).toEqual([
      'apps/backend/src/api/api.module.ts',
      'apps/backend/src/api/routes/__tests__/rbac-coverage.spec.ts',
      'apps/backend/src/api/routes/smartvideo-import.controller.spec.ts',
      'apps/backend/src/api/routes/smartvideo-import.controller.ts',
      'apps/backend/src/inngest/functions/smartvideo-import.gate.spec.ts',
      'apps/backend/src/smartvideo-native-gate.spec.ts', // PORT-FIX-10: allow-list of the source-scan gate spec now names the import service (a spec, not the gate)
      'apps/frontend/src/components/launches/menu/menu.tsx',
      'apps/frontend/src/components/smartvideo/import-published/import-published.dialog.spec.tsx',
      'apps/frontend/src/components/smartvideo/import-published/import-published.dialog.tsx',
      'apps/frontend/src/components/smartvideo/import-published/import-published.menu-item.tsx',
      'apps/frontend/src/components/smartvideo/import-published/import-published.spec.ts',
      'apps/frontend/src/components/smartvideo/import-published/import-published.ts',
      'libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/integrations/integration.service.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/posts.repository.ts',
      'libraries/nestjs-libraries/src/inngest/activities/post.activity.ts',
      `${SV}/import/listPublishedForImport.ts`,
      `${SV}/import/smartvideo-import.dto.ts`,
      `${SV}/import/smartvideo-import.service.spec.ts`,
      `${SV}/import/smartvideo-import.service.ts`,
      `${SV}/providerImport.spec.ts`,
      `${SV}/providerImport.ts`,
      ...catalogs,
    ].sort())
  })

  it('does not touch providers, schema, migrations, the publish gate or any MuAPI / approval / action file', () => {
    expect(files.filter((f) => f !== 'apps/backend/src/smartvideo-native-gate.spec.ts' && /libraries\/providers\/|schema\.prisma|migrations?\/|smartvideo-function-gate|functions\/index|workflows?\/|providerActions|providerClassification|nativeApproval|nativeContent|nativeAction|nativeDelete|nativeThread|muapi|smartvideo-native-|bridge\/|protocol\.ts/i.test(f))).toEqual([])
    // the only edit under inngest/ is the activity's listing body moving into the shared helper
    expect(files.filter((f) => /inngest/i.test(f))).toEqual(['apps/backend/src/inngest/functions/smartvideo-import.gate.spec.ts', 'libraries/nestjs-libraries/src/inngest/activities/post.activity.ts'])
  })

  it('adds no migration, column, route other than preview and now, timer or Inngest function', () => {
    // production files only: the specs legitimately name these words in their negative assertions
    const added = p0080.split(/^(?=diff -ruN )/m).filter((c) => !/\.spec\.tsx?\t/.test(c.split('\n')[2] ?? '') && !/translation\.json/.test(c.split('\n')[0]))
      .flatMap((c) => c.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++'))).join('\n')
    expect(added).not.toMatch(/createFunction|@Cron|setInterval|CREATE TABLE|ALTER TABLE|migration\.sql/)
    expect([...added.matchAll(/@Post\('([^']+)'\)/g)].map((m) => m[1]).sort()).toEqual(['/now', '/preview'])
    expect(added).not.toMatch(/@Get\(|@Put\(|@Delete\(|@Patch\(/)
  })

  it('never calls a provider write: the only provider method the new service uses is the listing', () => {
    const svc = createdBy(`${SV}/import/smartvideo-import.service.ts`) + createdBy(`${SV}/import/listPublishedForImport.ts`)
    const code = svc.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    expect(code).toContain('listPublishedPosts')
    expect(code).not.toMatch(/\.(post|comment|deletePost|replyToComment|likeComment|changeState|claimForPublish|startWorkflow)\s*\(/)
    expect(code).not.toMatch(/runWithApprovedNativePublish|requireApprovedNativePublish/)
  })

  it('post-import-published stays out of the allow-list of patch 0001, and 0080 does not edit the gate', () => {
    expect(p0001).toMatch(/post-import-published/)
    expect(p0080).toMatch(/IMPORT_ON_CONNECT_ENABLED && type === 'social'/)
  })

  it('the 27 import_published_* keys are in all 16 catalogs (English text everywhere, as earlier patches)', () => {
    const keysOf = (l: string) => {
      const added = p0080.slice(p0080.indexOf(`diff -ruN a/libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`))
      const block = added.slice(0, added.indexOf('\ndiff -ruN ') < 0 ? undefined : added.indexOf('\ndiff -ruN '))
      return [...block.matchAll(/^\+  "(import_published_[a-z_]+)": "(.*)"/gm)].map((m) => [m[1], m[2]] as const)
    }
    const en = keysOf('en')
    expect(en).toHaveLength(27)
    for (const l of LOCALES) expect(keysOf(l)).toEqual(en)
    // the keys the dialog uses are exactly these (plus the existing `imported` and `close`)
    const dialog = createdBy('apps/frontend/src/components/smartvideo/import-published/import-published.dialog.tsx') + createdBy('apps/frontend/src/components/smartvideo/import-published/import-published.menu-item.tsx')
    const used = new Set([...dialog.matchAll(/\bt\(\s*'(import_published_[a-z_]+)'/g)].map((m) => m[1]))
    expect([...used].sort()).toEqual(en.map(([k]) => k).sort())
  })
})
