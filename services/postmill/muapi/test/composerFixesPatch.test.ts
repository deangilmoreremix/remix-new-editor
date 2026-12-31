// PORT-FIX-09 part B, patch 0131: upstream composer and data-integrity bug fixes taken without moving the v2.0.0 snapshot.
// Pins the exact file list, that every ported fix names its upstream sha in the patch header and in the PUBLISHING_ARCHITECTURE section 22
// table, that the pristine vendored tree still holds the pre-fix code (so "applicable" stays true until someone upgrades), that the patch adds
// no migration, cron, queue, publishing path or dependency change, and that the key it adds is in all 16 catalogs. The patched-tree specs it
// carries run in a patched copy (see section 22.4), not here.
import { readFileSync } from 'node:fs'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0131-smartvideo-upstream-composer-data-fixes.patch')
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1]).sort()
const section = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next)
}
const added = (path: string) => section(path).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
const removed = (path: string) => section(path).split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).map((l) => l.slice(1)).join('\n')
const FE = 'apps/frontend/src/components'
const LOCALES = ['ar', 'de', 'en', 'es', 'fr', 'id', 'it', 'ja', 'ko', 'nl', 'pl', 'pt', 'ru', 'tr', 'vi', 'zh']
const catalog = (l: string) => `libraries/react-shared-libraries/src/translation/locales/${l}/translation.json`

// The ported upstream commits, each of which must be named in the patch header and in the docs table.
const PORTED = ['6b4398ce2', 'f5e48b442', '25469dd18', 'e32462991', 'c4897d824', 'c64a28cec', '4626cdedb', '09e93c8a6', 'f41fc6425', '5c1ce7740', '0470a3547', '610d6338e']

describe('patch 0131: what it touches', () => {
  it('sorts after 0130 and touches exactly these files', () => {
    const names = ['0121-smartvideo-webhooks-and-chat-channels.patch', '0130-smartvideo-upstream-security-fixes.patch', '0131-smartvideo-upstream-composer-data-fixes.patch']
    expect([...names].sort()).toEqual(names)
    expect(files).toEqual([
      `${FE}/composer/composer.spec.tsx`,
      `${FE}/composer/composer.tsx`,
      `${FE}/launches/calendar/day.view.posting-slots.spec.tsx`,
      `${FE}/launches/calendar/day.view.tsx`,
      `${FE}/launches/post-detail/post.detail.modal.spec.tsx`,
      `${FE}/launches/post-detail/post.detail.modal.tsx`,
      `${FE}/layout/modal-focus.ts`,
      `${FE}/layout/new-modal.spec.tsx`,
      `${FE}/post-url-selector/post.url.selector.catalog.spec.ts`,
      `${FE}/post-url-selector/post.url.selector.spec.tsx`,
      `${FE}/post-url-selector/post.url.selector.tsx`,
      'apps/frontend/vitest.config.ts',
      'libraries/react-shared-libraries/src/form/canonical.tsx',
      ...LOCALES.map(catalog),
    ].sort())
  })

  it('adds no migration, schema, dependency, workflow, cron, queue, Inngest function or publishing path', () => {
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|package\.json|pnpm-lock|pnpm-workspace|^vendor\/|node_modules|inngest|\.github|^services\/|^netlify\/|^src\//)
    }
    const code = files.filter((f) => !/\.(spec|test)\.tsx?$/.test(f) && !f.endsWith('translation.json')).map(added).join('\n')
    expect(code).not.toMatch(/inngest|createFunction|new Queue\(|bullmq|node-cron|setInterval|startWorkflow|media-queue-artifact-purge|autopost|publishNow|schedule\(/i)
    expect(patch).not.toMatch(/media-queue-artifact-purge|queueArtifactExpiresAt/)
  })

  it('stays out of the security patch area (0130: lockfile, workspace overrides, avatar files)', () => {
    expect(files).not.toContain('apps/frontend/src/components/settings/teams.component.tsx')
    expect(files.filter((f) => /user-avatar|data-table|pnpm/.test(f))).toEqual([])
  })

  it('names the upstream sha of every ported fix in its header and in the section 22 table', () => {
    const header = patch.slice(0, patch.indexOf('diff -ruN'))
    const docs = read('docs/postmill/PUBLISHING_ARCHITECTURE.md')
    const table = docs.slice(docs.indexOf('## 22. Upstream composer and data-integrity fixes'))
    expect(table.length).toBeGreaterThan(1000)
    for (const sha of PORTED) {
      expect(header, sha).toContain(sha)
      expect(table, sha).toContain(sha)
    }
  })
})

describe('patch 0131: the vendored tree still holds the pre-fix code (applicable stays true)', () => {
  const v = (p: string) => read(`vendor/postmill/${p}`)
  it('day view builds the slot straight from the stored UTC minute', () => {
    const src = v(`${FE}/launches/calendar/day.view.tsx`)
    expect(src).toContain("dayjs.utc(startDate).startOf('day').add(slot.time, 'minute')")
    expect(src).not.toContain('slotOnShownDay')
  })
  it('the dialog focus trap has no container or empty-dialog branch', () => {
    const src = v(`${FE}/layout/modal-focus.ts`)
    expect(src).not.toContain('document.activeElement === container')
  })
  it('the earlier-posts picker has the precedence slip, the wiping close, the date-less cache key and the svg trigger', () => {
    const src = v(`${FE}/post-url-selector/post.url.selector.tsx`)
    expect(src).toMatch(/\{!noModal \|\|\s*\(data\?\.length > 0/)
    expect(src).toContain("onSelect('')")
    expect(src).toContain("useSWR('old-posts', fetchOldPosts)")
    expect(v('libraries/react-shared-libraries/src/form/canonical.tsx')).toMatch(/<svg\s+onClick=\{onPostSelector\}/)
  })
  it('a group edit seeds every channel with the opened channel settings as the fallback', () => {
    expect(v(`${FE}/composer/composer.tsx`)).toContain('parsePostSettings(root.settings, existingData.settings)')
  })
  it('the not-found post state has no Close button', () => {
    const src = v(`${FE}/launches/post-detail/post.detail.modal.tsx`)
    expect(src).toContain('<div className="text-center py-[60px] text-newTableText">')
  })
  it('does not contain the dirty-state machinery of the unported upstream chain', () => {
    for (const name of ['seededGroup', 'composerInstanceId', 'contentInitialized']) {
      expect(v(`${FE}/composer/store.ts`)).not.toContain(name)
    }
  })
})

describe('patch 0131: the ported code', () => {
  it('day view keeps the stored instant on the shown day and resolves a neighbouring-day slot to the same wall time', () => {
    const code = added(`${FE}/launches/calendar/day.view.tsx`)
    expect(code).toContain('export const slotOnShownDay')
    expect(code).toContain('slotOnShownDay(startDate, slot.time, currentDay, timezone)')
    expect(code).toContain("instant.format('YYYY-MM-DD') === dayKey")
    expect(added(`${FE}/launches/calendar/day.view.posting-slots.spec.tsx`)).toContain('repeated fall-back hour')
  })

  it('the focus trap wraps from the focused container and keeps focus in a dialog without controls', () => {
    const code = added(`${FE}/layout/modal-focus.ts`)
    expect(code).toContain('document.activeElement === container')
    expect(code).toContain('(e.shiftKey ? last : first).focus()')
    expect(added(`${FE}/layout/new-modal.spec.tsx`)).toContain('wraps Tab from the focused dialog container in both directions')
  })

  it('the picker renders, keeps the saved value on cancel, scopes the cache by date and rejects a non-list response', () => {
    const code = added(`${FE}/post-url-selector/post.url.selector.tsx`)
    expect(code).toContain('(!noModal || data?.length > 0) && (')
    expect(code).toContain('onSelect(null)')
    expect(code).toContain("useSWR(['old-posts', requestDate], fetchOldPosts)")
    expect(code).toContain("throw new Error('Unexpected earlier-posts response')")
    expect(code).toContain("role={noModal ? undefined : 'dialog'}")
    expect(code).toContain("event.key !== 'Escape'")
    expect(removed(`${FE}/post-url-selector/post.url.selector.tsx`)).toContain("onSelect('')")
    const canonical = added('libraries/react-shared-libraries/src/form/canonical.tsx')
    expect(canonical).toContain("aria-label={t('select_post', 'Select post')}")
    expect(canonical).toContain('if (id === null) {')
    expect(canonical).toContain('{ shouldDirty: true }')
    expect(added('apps/frontend/vitest.config.ts')).toContain('src/components/post-url-selector/*.spec.{ts,tsx}')
  })

  it('a sibling channel with no settings does not inherit the opened channel settings', () => {
    const code = added(`${FE}/composer/composer.tsx`)
    expect(code).toContain('integrationId === settingsSourceIntegrationId')
    expect(code).toContain(': {}')
    expect(added(`${FE}/composer/composer.spec.tsx`)).toContain('does not copy the opened channel settings to a null-settings sibling')
  })

  it('the not-found post state offers Close', () => {
    expect(added(`${FE}/launches/post-detail/post.detail.modal.tsx`)).toContain('modal.closeCurrent()')
    expect(added(`${FE}/launches/post-detail/post.detail.modal.spec.tsx`)).toContain('offers a way out of the not-found state')
  })
})

describe('patch 0131: translations', () => {
  it('adds select_post, and only that, to all 16 catalogs with English text', () => {
    for (const l of LOCALES) {
      const a = added(catalog(l)).split('\n').map((x) => x.trim()).filter(Boolean)
      expect(a, l).toHaveLength(2)
      expect(a[0], l).toMatch(/^"webhooks_best_effort_note": ".*",$/)
      expect(a[1], l).toBe('"select_post": "Select post"')
      expect(removed(catalog(l)).trim(), l).toMatch(/^"webhooks_best_effort_note": ".*"$/)
    }
  })
})
