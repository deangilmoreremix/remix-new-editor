// PENDING v2 (slice B2): patch 0009 is not yet rebased onto upstream v2.0.0. It lives in patches/pending-v2/ (verbatim, unapplied); these checks pin its carried copies until it returns to patches/.
// Patch 0009 (PUB-02, Bluesky native publishing) carries three shared files into Postmill. They must stay byte-identical to the shared
// sources (the host and the Postmill server compute the SAME content hash and verify the SAME signatures). Also pins what the patch
// may touch and what it must never add.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const patch = readFileSync(join(repo, 'services/postmill/patches/pending-v2/0009-smartvideo-bluesky-native.patch'), 'utf8')

const carried = (path: string): string | null => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) return null
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) return null
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
const read = (p: string) => readFileSync(join(repo, p), 'utf8')

describe('patch 0009: carried copies', () => {
  it('nativeContent.ts and nativeApproval.ts are byte-identical to the shared sources', () => {
    expect(carried('libraries/nestjs-libraries/src/smartvideo/publish/nativeContent.ts')).toBe(read('services/postmill/muapi/src/publish/nativeContent.ts'))
    expect(carried('libraries/nestjs-libraries/src/smartvideo/publish/nativeApproval.ts')).toBe(read('services/postmill/muapi/src/publish/nativeApproval.ts'))
  })
  it('the frontend nativePublish.ts is byte-identical to the bridge source', () => {
    expect(carried('apps/frontend/src/components/media-tools/designer/bulk-video/nativePublish.ts')).toBe(read('services/postmill/bridge/src/nativePublish.ts'))
  })
})

describe('patch 0009: scope', () => {
  const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
  const addedBy = (file: string): string => {
    const start = patch.indexOf(`\n+++ b/${file}\t`)
    const next = patch.indexOf('\ndiff -ruN ', start + 1)
    return patch.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  }
  const productionFiles = files.filter((f) => !/\.(spec|test|int-spec)\.[tj]sx?$/.test(f) && !/README\.md$/.test(f))
  const added = productionFiles.map(addedBy).join('\n')

  it('touches only the Bluesky provider, the native publish files and the registration/composer points', () => {
    expect(files.sort()).toEqual([
      'apps/backend/src/api/api.module.ts',
      'apps/backend/src/api/routes/__tests__/rbac-coverage.spec.ts',
      'apps/backend/src/api/routes/smartvideo-publish.controller.ts',
      'apps/backend/src/providers.bootstrap.ts',
      'apps/backend/src/smartvideo-native-gate.spec.ts',
      'apps/frontend/src/components/composer/manage.modal.tsx',
      'apps/frontend/src/components/launches/add.provider.component.tsx',
      'apps/frontend/src/components/launches/continue.integration.spec.tsx',
      'apps/frontend/src/components/launches/continue.integration.tsx',
      'apps/frontend/src/components/launches/launches.component.spec.tsx',
      'apps/frontend/src/components/launches/launches.component.tsx',
      'apps/frontend/src/components/media-tools/designer/bulk-video/nativePublish.ts',
      'apps/frontend/src/components/smartvideo/native-publish/connect-handoff.spec.ts',
      'apps/frontend/src/components/smartvideo/native-publish/connect-handoff.ts',
      'apps/frontend/src/components/smartvideo/native-publish/manage-modal-native-publish.spec.tsx',
      'apps/frontend/src/components/smartvideo/native-publish/native-publish-now.spec.ts',
      'apps/frontend/src/components/smartvideo/native-publish/native-publish-now.ts',
      'apps/frontend/src/components/smartvideo/native-publish/use-native-publish-now.ts',
      'libraries/nestjs-libraries/src/dtos/webhooks/safe.fetch.ts',
      'libraries/nestjs-libraries/src/integrations/integration.manager.spec.ts',
      'libraries/nestjs-libraries/src/integrations/integration.manager.ts',
      'libraries/nestjs-libraries/src/integrations/social/bluesky.provider.spec.ts',
      'libraries/nestjs-libraries/src/integrations/social/providers.deep3.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/native-providers.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/nativeApproval.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/nativeContent.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.bluesky.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.dto.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.realdb.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts',
      'libraries/providers/bluesky/README.md',
      'libraries/providers/bluesky/src/v1/bluesky.post.int-spec.ts',
      'libraries/providers/bluesky/src/v1/security.spec.ts',
      'libraries/providers/bluesky/src/v1/security.ts',
      'libraries/providers/bluesky/src/v1/social.adapter.security.spec.ts',
      'libraries/providers/bluesky/src/v1/social.adapter.spec.ts',
      'libraries/providers/bluesky/src/v1/social.adapter.ts',
      'libraries/providers/kernel/src/domains/smartvideo-approved-publish.ts',
      'libraries/providers/kernel/src/index.ts',
    ].sort())
  })

  it('adds no schema or migration', () => {
    expect(files.filter((f) => /schema\.prisma|migrations?\//.test(f))).toEqual([])
  })

  it('does not touch the other providers, the workflows or the MuAPI/AG-01 channel sync', () => {
    expect(files.filter((f) => /libraries\/providers\/(?!bluesky|kernel)/.test(f))).toEqual([])
    expect(files.filter((f) => /workflows?\/|inngest|smartvideo\/channels\//i.test(f))).toEqual([])
  })

  it('adds no timer, cron, queue or workflow that could publish, and re-adds no removed publish function', () => {
    for (const forbidden of ['@Cron', 'setInterval(', 'inngest.createFunction', 'createFunction(', 'post-publish', 'autopost-process', 'missing-post-finder', 'startWorkflow', 'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS ='] ) {
      expect(added, forbidden).not.toContain(forbidden)
    }
  })

  it('registers exactly bluesky as the native provider and nothing else', () => {
    expect(addedBy('libraries/nestjs-libraries/src/smartvideo/native-providers.ts')).toMatch(/\['bluesky'\]/)
    expect(added).not.toMatch(/SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS[^\n]*(mastodon|telegram|peertube|'x'|threads|linkedin|instagram|facebook|youtube|tiktok|pinterest)/i)
  })

  it('never reads or writes the MuAPI key', () => {
    expect(added).not.toMatch(/x-api-key|MUAPI_KEY|muapiKey|getMuapiKey|api\.muapi\.ai/i)
  })

  it('only the native publish service opens an approved context, and the controller is the only caller of it', () => {
    const users = productionFiles.filter((f) => addedBy(f).includes('runWithApprovedNativePublish('))
    expect(users).toEqual(['libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts'])
  })
})
