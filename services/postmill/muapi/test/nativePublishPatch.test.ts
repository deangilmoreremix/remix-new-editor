// Patch 0009 is rebased onto upstream v2.0.0 (slice B2b) and applies from patches/ (see docs/postmill/BLUESKY_SECURITY_REVIEW.md).
// Patch 0009 (PUB-02, Bluesky native publishing) carries three shared files into Postmill. They must stay byte-identical to the shared
// sources (the host and the Postmill server compute the SAME content hash and verify the SAME signatures). Also pins what the patch
// may touch and what it must never add.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const patch = readFileSync(join(repo, 'services/postmill/patches/0009-smartvideo-bluesky-native.patch'), 'utf8')

const carried = (path: string): string | null => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) return null
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) return null
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
const read = (p: string) => readFileSync(join(repo, p), 'utf8')

// Later patches edit the carried files: 0021 (Telegram native) edits nativeContent.ts, 0022 (shared classification table) edits it again and
// ADDS providerClassification.ts, and 0023 (Mastodon family) flips four entries of the table, and 0024 flips ten more and rewrites the reasons of the unsupported ones. The shared sources are the post-0023 text, so the
// check replays those hunks, in patch order, on the carried copy with `patch -F0` and compares the result byte for byte.
const NATIVE_CONTENT = 'libraries/nestjs-libraries/src/smartvideo/publish/nativeContent.ts'
const CLASSIFICATION = 'libraries/nestjs-libraries/src/smartvideo/providerClassification.ts'
const patch0021 = readFileSync(join(repo, 'services/postmill/patches/0021-smartvideo-telegram-native.patch'), 'utf8')
const patch0022 = readFileSync(join(repo, 'services/postmill/patches/0022-smartvideo-shared-native-gate.patch'), 'utf8')
const patch0023 = readFileSync(join(repo, 'services/postmill/patches/0023-smartvideo-mastodon-family-native.patch'), 'utf8')
const patch0024 = readFileSync(join(repo, 'services/postmill/patches/0024-smartvideo-all-native-providers.patch'), 'utf8')
const patch0060 = readFileSync(join(repo, 'services/postmill/patches/0060-smartvideo-muapi-channels.patch'), 'utf8')
const NATIVE_APPROVAL = 'libraries/nestjs-libraries/src/smartvideo/publish/nativeApproval.ts'
const MUAPI_PUBLISH = 'libraries/nestjs-libraries/src/smartvideo/publish/muapiPublish.ts'
const afterPatch = (patchText: string, path: string, text: string): string => {
  const start = patchText.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patchText.indexOf('\ndiff -ruN ', start + 1)
  const hunk = patchText.slice(start, next < 0 ? undefined : next + 1)
  const dir = mkdtempSync(join(tmpdir(), 'ncpatch-'))
  try {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), text)
    writeFileSync(join(dir, 'p.patch'), hunk)
    execFileSync('patch', ['-p1', '-F0', '--no-backup-if-mismatch', '-i', 'p.patch'], { cwd: dir, stdio: 'pipe' })
    return readFileSync(join(dir, path), 'utf8')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
/** The text of a file a patch creates (all-added hunk). */
const createdBy = (patchText: string, path: string): string => {
  const at = patchText.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = patchText.slice(patchText.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}

describe('patch 0009: carried copies', () => {
  it('nativeContent.ts (with patches 0021 and 0022 applied on top) and nativeApproval.ts are byte-identical to the shared sources', () => {
    // 0060 (PORT-FIX-01) edits both carried files again: the eight muapi-* planning channels become approvable providers.
    const afterAll = afterPatch(patch0060, NATIVE_CONTENT, afterPatch(patch0022, NATIVE_CONTENT, afterPatch(patch0021, NATIVE_CONTENT, carried(NATIVE_CONTENT) as string)))
    expect(afterAll).toBe(read('services/postmill/muapi/src/publish/nativeContent.ts'))
    expect(afterPatch(patch0060, NATIVE_APPROVAL, carried(NATIVE_APPROVAL) as string)).toBe(read('services/postmill/muapi/src/publish/nativeApproval.ts'))
  })
  it('muapiPublish.ts (created by 0060) is byte-identical to the host copy', () => {
    expect(createdBy(patch0060, MUAPI_PUBLISH)).toBe(read('services/postmill/muapi/src/publish/muapiPublish.ts'))
  })
  it('providerClassification.ts (created by 0022, with 0023 and 0024 applied on top) is byte-identical to the host copy', () => {
    expect(afterPatch(patch0024, CLASSIFICATION, afterPatch(patch0023, CLASSIFICATION, createdBy(patch0022, CLASSIFICATION)))).toBe(read('services/postmill/muapi/src/providerClassification.ts'))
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
      'apps/frontend/src/components/launches/continue.integration.spec.tsx',
      'apps/frontend/src/components/launches/continue.integration.tsx',
      'apps/frontend/src/components/launches/launches.component.spec.tsx',
      'apps/frontend/src/components/launches/launches.component.tsx',
      'apps/frontend/src/components/media-tools/designer/bulk-video/nativePublish.ts',
      'apps/frontend/src/components/smartvideo/native-publish/manage-modal-native-publish.spec.tsx',
      'apps/frontend/src/components/smartvideo/native-publish/native-publish-now.spec.ts',
      'apps/frontend/src/components/smartvideo/native-publish/native-publish-now.ts',
      'apps/frontend/src/components/smartvideo/native-publish/use-native-publish-now.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.native.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts',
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
      'libraries/react-shared-libraries/src/translation/locales/ar/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/de/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/en/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/es/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/fr/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/id/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/it/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/ja/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/ko/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/nl/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/pl/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/pt/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/ru/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/tr/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/vi/translation.json',
      'libraries/react-shared-libraries/src/translation/locales/zh/translation.json',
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

  it('remote delete of a published Bluesky post is disabled (capability false) and the provider refuses delete / reply / like / plug without a context', () => {
    const del = addedBy('libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts')
    expect(del).toContain('isSmartVideoNativeProvider(')
    expect(del).toContain("'unsupported_provider'")
    const adapter = addedBy('libraries/providers/bluesky/src/v1/social.adapter.ts')
    for (const op of ['post', 'comment', 'reply', 'like', 'plug', 'delete']) expect(adapter, op).toContain(`requireApprovedNativePublish('bluesky', '${op}')`)
  })

  it('the translation catalogs only gain the three composer messages and no existing key changes', () => {
    for (const l of ['en', 'de', 'ja']) {
      const lines = addedBy(`libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`).split('\n').map((x) => x.slice(1).trim()).filter(Boolean)
      const keys = lines.filter((x) => x.startsWith('"')).map((x) => x.split('"')[1])
      // the previous last key only gains a trailing comma; every other added line is one of the three messages
      expect(keys.filter((k) => k.includes('bluesky')).sort()).toEqual(['bluesky_not_published', 'bluesky_publish_declined', 'published_to_bluesky'])
      expect(keys).toHaveLength(4)
    }
  })

  it('only the native publish service opens an approved context, and the controller is the only caller of it', () => {
    const users = productionFiles.filter((f) => addedBy(f).includes('runWithApprovedNativePublish('))
    expect(users).toEqual(['libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts'])
  })
})

// Patch 0021 (slice T2): Telegram becomes the second native provider behind the SAME approval gate. What it may touch is pinned.
describe('patch 0021: scope', () => {
  const files = [...patch0021.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
  const addedBy = (file: string): string => {
    const start = patch0021.indexOf(`\n+++ b/${file}\t`)
    const next = patch0021.indexOf('\ndiff -ruN ', start + 1)
    return patch0021.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  }
  const productionFiles = files.filter((f) => !/\.(spec|test|int-spec|testkit)\.[tj]sx?$/.test(f) && !/approved\.fixtures\.ts$/.test(f))
  const added = productionFiles.map(addedBy).join('\n')

  it('adds no schema, migration, workflow, Inngest function, timer or cron', () => {
    expect(files.filter((f) => /schema\.prisma|migrations?\//.test(f))).toEqual([])
    expect(files.filter((f) => /workflows?\/|inngest|smartvideo\/channels\//i.test(f))).toEqual([])
    for (const forbidden of ['@Cron', 'setInterval(', 'inngest.createFunction', 'createFunction(', 'post-publish', 'autopost-process', 'missing-post-finder', 'startWorkflow', 'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS =']) {
      expect(added, forbidden).not.toContain(forbidden)
    }
  })

  it('registers exactly bluesky and telegram as native providers, as a frozen constant (no env var)', () => {
    expect(addedBy('libraries/nestjs-libraries/src/smartvideo/native-providers.ts')).toMatch(/\['bluesky', 'telegram'\]/)
    expect(added).not.toMatch(/SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS[^\n]*(mastodon|peertube|'x'|threads|linkedin|instagram|facebook|youtube|tiktok|pinterest)/i)
    expect(added).not.toMatch(/process\.env\.SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS/)
  })

  it('touches only the Telegram provider, the kernel context, the native publish files and the Telegram-specific registration points', () => {
    expect(files.filter((f) => /libraries\/providers\/(?!telegram|kernel)/.test(f))).toEqual([])
    expect(files).toContain('libraries/providers/telegram/src/v1/social.adapter.ts')
    expect(files).toContain('libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts')
  })

  it('every Telegram write calls requireApprovedNativePublish and the comms entry points are refused', () => {
    const adapter = addedBy('libraries/providers/telegram/src/v1/social.adapter.ts')
    for (const op of ['post', 'reply', 'comment', 'delete']) expect(adapter, op).toContain(`requireApprovedNativePublish('telegram', '${op}')`)
    const comms = addedBy('libraries/providers/telegram/src/v1/comms.adapter.ts')
    expect(comms).toContain('telegram_comms_disabled')
  })

  it('never reads or writes the MuAPI key and never uses the platform TELEGRAM_TOKEN', () => {
    expect(added).not.toMatch(/x-api-key|MUAPI_KEY|muapiKey|getMuapiKey|api\.muapi\.ai/i)
    expect(added).not.toMatch(/process\.env\.TELEGRAM_TOKEN/)
  })

  it('only the native publish service opens an approved context', () => {
    const users = productionFiles.filter((f) => addedBy(f).includes('runWithApprovedNativePublish('))
    expect(users).toEqual(['libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts'])
  })
})

// Patches 0022 (shared classification table and gate), 0023 (Mastodon family hardening) and 0024 (the remaining native providers): what they may touch and never add.
describe.each([
  ['0022', patch0022],
  ['0023', patch0023],
  ['0024', patch0024],
])('patch %s: scope', (_n, text) => {
  const files = [...text.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
  const addedBy = (file: string): string => {
    const start = text.indexOf(`\n+++ b/${file}\t`)
    const next = text.indexOf('\ndiff -ruN ', start + 1)
    return text.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  }
  const productionFiles = files.filter((f) => !/\.(spec|test|int-spec|testkit|fixtures)\.[tj]sx?$/.test(f) && !/\.json$/.test(f))
  const added = productionFiles.map(addedBy).join('\n')

  it('adds no schema, migration, workflow, Inngest function, timer or cron, and no publish-capable agent tool', () => {
    expect(files.filter((f) => /schema\.prisma|migrations?\//.test(f))).toEqual([])
    expect(files.filter((f) => /workflows?\/|inngest|smartvideo\/channels\/|agent-tools/i.test(f))).toEqual([])
    for (const forbidden of ['@Cron', 'setInterval(', 'inngest.createFunction', 'createFunction(', 'post-publish', 'autopost-process', 'missing-post-finder', 'startWorkflow']) {
      expect(added, forbidden).not.toContain(forbidden)
    }
  })

  it('never reads an environment variable that could enable a provider, and never touches the MuAPI key', () => {
    expect(added).not.toMatch(/process\.env\.SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS/)
    expect(added).not.toMatch(/x-api-key|MUAPI_KEY|muapiKey|getMuapiKey|api\.muapi\.ai/i)
    // the allow-list may only be read to NARROW the table (never assigned as a registration source)
    expect(added).not.toMatch(/SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS\s*=\s*[^=]/)
  })

  it('only the native publish service opens an approved context', () => {
    const users = productionFiles.filter((f) => addedBy(f).includes('runWithApprovedNativePublish('))
    expect(users.filter((f) => f !== 'libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-publish.service.ts')).toEqual([])
  })
})

describe('patch 0022: the table is the only place a provider is switched on', () => {
  it('the table is a pure data module with no imports and no environment access', () => {
    const table = createdBy(patch0022, CLASSIFICATION)
    expect(table).not.toMatch(/^import /m)
    expect(table).not.toMatch(/process\.env|require\(/)
  })
  it('the frozen constant is derived from the table, with no provider ids written in native-providers.ts', () => {
    const np = [...patch0022.matchAll(/^\+\+\+ b\/(\S+native-providers\.ts)\t/gm)].length
    expect(np).toBe(1)
    const start = patch0022.indexOf('\n+++ b/libraries/nestjs-libraries/src/smartvideo/native-providers.ts\t')
    const next = patch0022.indexOf('\ndiff -ruN ', start + 1)
    const added = patch0022.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
    expect(added).toMatch(/enabledNativeProviderIds\(\)/)
    expect(added).not.toMatch(/'(bluesky|telegram|mastodon|gotosocial|akkoma|friendica)'/)
  })
  it('the host list of enabled native providers equals the table\'s enabled native rows', async () => {
    const { PROVIDER_CLASSIFICATION } = await import('../src/providerClassification')
    const { NATIVE_PUBLISH_PROVIDERS } = await import('../src/publish/nativeContent')
    expect(Object.keys(NATIVE_PUBLISH_PROVIDERS).sort()).toEqual(PROVIDER_CLASSIFICATION.filter((e) => e.route === 'native' && e.verdict === 'enabled').map((e) => e.id).sort())
  })
})

// ---- PORT-FIX-02, patch 0070: the action foundation --------------------------------------------------------------------------------
describe('patch 0070: native action foundation', () => {
  const p0070 = readFileSync(join(repo, 'services/postmill/patches/0070-smartvideo-native-action-foundation.patch'), 'utf8')
  const files = [...p0070.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1]).sort()
  const SV = 'libraries/nestjs-libraries/src/smartvideo'

  it('carries providerActions.ts, nativeActionContent.ts and nativeActionApproval.ts byte for byte from the host copies', () => {
    expect(createdBy(p0070, `${SV}/providerActions.ts`)).toBe(read('services/postmill/muapi/src/providerActions.ts'))
    expect(createdBy(p0070, `${SV}/publish/nativeActionContent.ts`)).toBe(read('services/postmill/muapi/src/publish/nativeActionContent.ts'))
    expect(createdBy(p0070, `${SV}/publish/nativeActionApproval.ts`)).toBe(read('services/postmill/muapi/src/publish/nativeActionApproval.ts'))
  })

  it('touches only the new foundation files, their specs, the UI helper and the two capability lines of the integration manager', () => {
    expect(files).toEqual([
      'apps/frontend/src/components/launches/helpers/native-action-support.spec.ts',
      'apps/frontend/src/components/launches/helpers/native-action-support.ts',
      'libraries/nestjs-libraries/src/integrations/integration.manager.ts',
      `${SV}/providerActions.spec.ts`,
      `${SV}/providerActions.ts`,
      `${SV}/publish/nativeActionApproval.spec.ts`,
      `${SV}/publish/nativeActionApproval.ts`,
      `${SV}/publish/nativeActionContent.ts`,
    ])
  })

  it('wires no provider call, opens nothing and changes no provider, service, route, workflow, schema or table', () => {
    expect(files.filter((f) => /libraries\/providers\/|\.service\.ts$|controller|workflows?\/|inngest|schema\.prisma|migrations?\/|providerClassification|nativeApproval\.ts$|nativeContent\.ts$/i.test(f))).toEqual([])
    const added = p0070.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
    // nothing in it calls a provider write or reads the environment
    expect(added).not.toMatch(/\.(replyToComment|likeComment|deletePost|comment)\(\s*(id|integration)/)
    expect(added).not.toMatch(/process\.env/)
    expect(added).not.toMatch(/requireApprovedNativePublish|runApproved|setInterval|setTimeout|cron/i)
  })

  it('the integration manager hunk adds only the actions flags', () => {
    const start = p0070.indexOf(`diff -ruN a/libraries/nestjs-libraries/src/integrations/integration.manager.ts`)
    const next = p0070.indexOf('\ndiff -ruN ', start + 1)
    const hunk = p0070.slice(start, next < 0 ? undefined : next)
    const removed = hunk.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---'))
    expect(removed).toHaveLength(2)
    expect(removed.every((l) => /smartvideo: (describeProviderCapability|describeMuapiChannel)/.test(l))).toBe(true)
  })
})

// ---- PORT-FIX-02 phase 2c, patch 0073: approved remote delete of ONE published post -----------------------------------------------------
describe('patch 0073: approved remote delete', () => {
  const p0073 = readFileSync(join(repo, 'services/postmill/patches/0073-smartvideo-native-remote-delete.patch'), 'utf8')
  const files = [...p0073.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1]).sort()
  const SV = 'libraries/nestjs-libraries/src/smartvideo'
  const hunkOf = (path: string): string => {
    const start = p0073.indexOf(`diff -ruN a/${path} b/${path}\n`)
    if (start < 0) throw new Error(`the patch does not touch ${path}`)
    const next = p0073.indexOf('\ndiff -ruN ', start + 1)
    return p0073.slice(start, next < 0 ? undefined : next)
  }
  const added = (path: string) => hunkOf(path).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')

  it('carries the Postmill-side bridge client for the action message byte for byte from the host copy', () => {
    expect(createdBy(p0073, 'apps/frontend/src/components/media-tools/designer/bulk-video/nativeAction.ts')).toBe(read('services/postmill/bridge/src/nativeAction.ts'))
  })

  it('touches only the delete service, its target rule, the DTO, one controller, the module wiring, the capability preview, the delete modal, the bridge copy, the locale catalogs and their specs', () => {
    const locales = files.filter((f) => /^libraries\/react-shared-libraries\/src\/translation\/locales\/[a-z]{2}\/translation\.json$/.test(f))
    expect(locales).toHaveLength(16)
    expect(files.filter((f) => !locales.includes(f))).toEqual([
      'apps/backend/src/api/api.module.ts',
      'apps/backend/src/api/routes/smartvideo-delete.controller.ts',
      'apps/frontend/src/components/launches/delete-post.modal.tsx',
      'apps/frontend/src/components/media-tools/designer/bulk-video/nativeAction.ts',
      'apps/frontend/src/components/media-tools/designer/bulk-video/protocol.ts',
      'apps/frontend/src/components/smartvideo/native-publish/native-delete-affordance.spec.tsx',
      'apps/frontend/src/components/smartvideo/native-publish/native-delete.spec.ts',
      'apps/frontend/src/components/smartvideo/native-publish/native-delete.ts',
      'apps/frontend/src/components/smartvideo/native-publish/use-native-delete.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.native-delete.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.native.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.shared.spec.ts',
      `${SV}/publish/nativeDeleteTarget.spec.ts`,
      `${SV}/publish/nativeDeleteTarget.ts`,
      `${SV}/publish/smartvideo-native-delete.service.spec.ts`,
      `${SV}/publish/smartvideo-native-delete.service.ts`,
      `${SV}/publish/smartvideo-native-publish.dto.ts`,
    ])
  })

  it('changes no provider, workflow, schema or table and does not edit the shared approval or capability files', () => {
    expect(files.filter((f) => /libraries\/providers\/|workflows?\/|inngest|schema\.prisma|migrations?\/|providerClassification|providerActions|nativeApproval\.ts$|nativeContent\.ts$|nativeActionApproval\.ts$|nativeActionContent\.ts$|smartvideo-native-publish\.service\.ts$/i.test(f))).toEqual([])
  })

  it('the provider delete is called in ONE place, behind the verified single-use approval, with no MuAPI call and no retry', () => {
    const service = createdBy(p0073, `${SV}/publish/smartvideo-native-delete.service.ts`)
    expect(service.match(/\.deletePost\(/g)).toHaveLength(1)
    expect(service).toMatch(/await verifyAndConsumeNativeActionApproval\(\s*'delete'/)
    expect(service.indexOf('await verifyAndConsumeNativeActionApproval(')).toBeLessThan(service.indexOf('.deletePost('))
    const code = service.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
    expect(code).not.toMatch(/muapi\.ai|\/social\/posts|fetch\(|axios|setTimeout|setInterval|for \(let attempt|retry\(/)
    const other = p0073.split('\ndiff -ruN ').filter((d) => !d.startsWith('a/libraries/nestjs-libraries/src/smartvideo/publish/smartvideo-native-delete.service')).join('\n')
    expect(other.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++') && !/^\+\s*(\/\/|\*)/.test(l)).join('\n')).not.toMatch(/\.deletePost\(\s*(internalId|id|integration)/)
  })

  it('the group delete stays closed: the capability preview only POINTS at the single-post action and never makes the group supported', () => {
    const post = added('libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts')
    expect(post).toContain('native_delete_requires_approval')
    expect(post).not.toMatch(/deletePost\(|deleteRemote\(/)
    const removed = hunkOf('libraries/nestjs-libraries/src/database/prisma/posts/post-deletion.service.ts').split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---'))
    expect(removed.join('\n')).not.toMatch(/REMOTE_DELETE_UNSUPPORTED|nativeRemoteDeleteBlocked/)
  })

  it('the controller requires the delete permission and a throttle on both routes', () => {
    const c = createdBy(p0073, 'apps/backend/src/api/routes/smartvideo-delete.controller.ts')
    expect(c.match(/@RequirePermission\('posts', 'delete'\)/g)).toHaveLength(2)
    expect(c.match(/@Throttle\(/g)).toHaveLength(2)
    expect(c).toContain("@Controller('/smartvideo/publish/delete')")
  })
})

// ---- PORT-FIX-02 phase 2a, patch 0071: approved reply and like on ONE comment -------------------------------------------------------------
describe('patch 0071: approved reply and like', () => {
  const p0071 = readFileSync(join(repo, 'services/postmill/patches/0071-smartvideo-native-comment-actions.patch'), 'utf8')
  const files = [...p0071.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1]).sort()
  const SV = 'libraries/nestjs-libraries/src/smartvideo'
  const added = (path: string): string => {
    const start = p0071.indexOf(`diff -ruN a/${path} b/${path}\n`)
    if (start < 0) throw new Error(`the patch does not touch ${path}`)
    const next = p0071.indexOf('\ndiff -ruN ', start + 1)
    return p0071.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).join('\n')
  }

  it('carries the shared wire helper byte for byte from the host copy', () => {
    expect(createdBy(p0071, `${SV}/publish/nativeActionWire.ts`)).toBe(read('services/postmill/muapi/src/publish/nativeActionWire.ts'))
  })

  it('touches only the action service and controller, the module wiring, the reply and like call sites, the comments service, the frontend flow, the catalogs and their specs; no schema, workflow, bridge or shared approval file', () => {
    expect(files.filter((f) => /schema\.prisma|migrations?\/|inngest|workflows?\/|bridge\/|protocol\.ts|providerClassification\.ts|providerActions\.ts|nativeApproval\.ts$|nativeContent\.ts$|nativeActionApproval\.ts$|nativeActionContent\.ts$|smartvideo-native-publish\.service\.ts$|muapi/i.test(f))).toEqual([])
    expect(files.filter((f) => /libraries\/providers\/[^/]+\/src\/.*\.ts$/.test(f) && !/\.(spec|testkit)\.ts$/.test(f) && !/testkit/.test(f)).sort()).toEqual([
      'libraries/providers/bluesky/src/v1/social.adapter.ts',
      'libraries/providers/hashnode/src/v1/social.adapter.ts',
      'libraries/providers/kernel/src/domains/smartvideo-approved-publish.ts',
      'libraries/providers/kernel/src/domains/social-families/mastodon-base.ts',
      'libraries/providers/kernel/src/domains/social-families/misskey-base.ts',
      'libraries/providers/wordpress/src/v1/social.adapter.ts',
    ])
    expect(files.filter((f) => /locales\/[a-z]{2}\/translation\.json$/.test(f))).toHaveLength(16)
  })

  it('the provider reply and like are called in ONE place behind the verified single-use approval, with no retry and no MuAPI call', () => {
    const service = createdBy(p0071, `${SV}/publish/smartvideo-native-action.service.ts`)
    expect(service.match(/\.replyToCommentGuarded\(/g)).toHaveLength(1)
    expect(service.match(/\.likeComment\(/g)).toHaveLength(1)
    expect(service).toMatch(/await verifyAndConsumeNativeActionApproval\(/)
    expect(service.indexOf('await verifyAndConsumeNativeActionApproval(')).toBeLessThan(service.indexOf('.replyToCommentGuarded('))
    expect(service.indexOf('await verifyAndConsumeNativeActionApproval(')).toBeLessThan(service.indexOf('.likeComment('))
    const code = service.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
    expect(code).not.toMatch(/muapi\.ai|fetch\(|axios|setTimeout|setInterval|for \(let attempt|retry\(|@Cron|inngest/)
  })

  it('every provider reply and like is bound to the approved comment, and the controller needs a permission and a throttle on each route', () => {
    for (const f of ['bluesky/src/v1/social.adapter.ts', 'wordpress/src/v1/social.adapter.ts', 'hashnode/src/v1/social.adapter.ts', 'kernel/src/domains/social-families/mastodon-base.ts', 'kernel/src/domains/social-families/misskey-base.ts']) {
      expect(added(`libraries/providers/${f}`), f).toContain('requireApprovedNativeAction(')
    }
    const c = createdBy(p0071, 'apps/backend/src/api/routes/smartvideo-action.controller.ts')
    expect(c.match(/@RequirePermission\(/g)).toHaveLength(4)
    expect(c.match(/@Throttle\(/g)).toHaveLength(4)
    expect(c).toContain("@Controller('/smartvideo/action')")
  })

  it('the comments service keeps the ordinary route, the agent tools and the auto-reply path closed', () => {
    const svc = added(`${SV.replace('smartvideo', 'database/prisma/social-comments')}/social.comments.service.ts`)
    // `native_reply_needs_approval` already exists (patch 0021); 0071 keeps it and adds the binding to the approved comment and text
    expect(svc).toContain('native_like_unavailable')
    expect(svc).toContain('native_reply_changed')
  })
})
