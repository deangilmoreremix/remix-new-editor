// Patch 0008 carries the pure row logic into the Postmill backend (libraries/nestjs-libraries/src/smartvideo): the backend and the host
// must compute the SAME row ids and platform list. Fails on drift. Also pins what the patch is allowed to touch.
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const patch = readFileSync(join(repo, 'services/postmill/patches/0008-smartvideo-channel-sync.patch'), 'utf8')

const carried = (path: string): string | null => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) return null
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) return null
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}

describe('patch 0008: carried copies', () => {
  it('hash.ts and channelRows.ts are byte-identical to the muapi package sources', () => {
    expect(carried('libraries/nestjs-libraries/src/smartvideo/hash.ts')).toBe(readFileSync(join(repo, 'services/postmill/muapi/src/hash.ts'), 'utf8'))
    expect(carried('libraries/nestjs-libraries/src/smartvideo/channels/channelRows.ts')).toBe(readFileSync(join(repo, 'services/postmill/muapi/src/publish/channelRows.ts'), 'utf8'))
  })
})

describe('patch 0008: scope', () => {
  const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
  const added = patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')

  it('touches only the channel sync files and the registration points', () => {
    expect(files.sort()).toEqual([
      'apps/backend/src/api/api.module.ts',
      'apps/backend/src/api/routes/__tests__/rbac-coverage.spec.ts',
      'apps/backend/src/api/routes/smartvideo-channels.controller.spec.ts',
      'apps/backend/src/api/routes/smartvideo-channels.controller.ts',
      'apps/frontend/src/app/(app)/(site)/layout.tsx',
      'apps/frontend/src/components/media-tools/designer/bulk-video/channelSync.ts',
      'apps/frontend/src/components/smartvideo/channel-sync/smartvideo-channel-sync.spec.tsx',
      'apps/frontend/src/components/smartvideo/channel-sync/smartvideo-channel-sync.tsx',
      'apps/frontend/vitest.config.ts',
      'libraries/nestjs-libraries/src/database/prisma/database.module.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/channelRows.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/fake-integration-db.test.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/smartvideo-channels.dto.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/smartvideo-channels.realdb.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/smartvideo-channels.repository.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/smartvideo-channels.service.ts',
      'libraries/nestjs-libraries/src/smartvideo/channels/smartvideo-channels.service.spec.ts',
      'libraries/nestjs-libraries/src/smartvideo/hash.ts',
    ].sort())
  })

  it('adds no schema or migration (the live database schema is not changed)', () => {
    expect(files.filter((f) => /schema\.prisma|migrations?\//.test(f))).toEqual([])
  })

  it('opens no publishing path: no provider registration, no publish workflow, no gate variable', () => {
    for (const forbidden of ['SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS', 'post-publish', 'autopost-process', 'registerSocial', 'ProvidersBootstrap', 'createPost(', 'publishNow', 'schedulePost']) {
      expect(added, forbidden).not.toContain(forbidden)
    }
  })

  it('never reads or writes the MuAPI key', () => {
    expect(added).not.toMatch(/x-api-key|MUAPI_KEY|muapiKey|getMuapiKey|api\.muapi\.ai/i)
  })
})
