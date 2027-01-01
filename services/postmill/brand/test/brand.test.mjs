import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { BRANDS, ICON_FILES, INLINE_ONLY_KEYS, LEFT_AS_POSTMILL, MIN_DEFAULTS, OVERRIDES, MIN_TITLE_FILES, RENAMED_KEYS, applyBrand, assertNoUnlistedPostmill, renameContentPackIcon, renameReelFarmDescriptor, renameDataDeletionPage, renameDefaults, overrideTexts, renameStrings, renameTitles } from '../apply-brand.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '../../../..')
const tmp = () => mkdtempSync(join(tmpdir(), 'brand-'))

// ---- on a small fixture --------------------------------------------------------------------------------------------------------
function fixture() {
  const d = tmp()
  mkdirSync(join(d, 'apps/frontend/src/app/(app)/posts'), { recursive: true })
  mkdirSync(join(d, 'libraries/react-shared-libraries/src/translation/locales/en'), { recursive: true })
  mkdirSync(join(d, 'libraries/react-shared-libraries/src/translation/locales/de'), { recursive: true })
  for (let i = 0; i < MIN_TITLE_FILES; i++) {
    mkdirSync(join(d, `apps/frontend/src/app/(app)/p${i}`), { recursive: true })
    writeFileSync(join(d, `apps/frontend/src/app/(app)/p${i}/page.tsx`), `export const metadata = {\n  title: \`Postmill Page ${i}\`,\n  description: 'Postmill Dashboard',\n};\n`)
  }
  writeFileSync(join(d, 'apps/frontend/src/app/(app)/posts/layout.tsx'), "export const metadata = { title: { default: 'Postmill', template: '%s' } };\n// Postmill in a comment stays\n")
  const lines = RENAMED_KEYS.map((k) => `  "${k}": "About Postmill and Postmill’s ${k}",`)
  lines.push('  "faq_can_i_trust_postmill": "Can I trust Postmill?",', '  "last": "x"')
  const json = `{\n${lines.join('\n')}\n}\n`
  writeFileSync(join(d, 'libraries/react-shared-libraries/src/translation/locales/en/translation.json'), json)
  writeFileSync(join(d, 'libraries/react-shared-libraries/src/translation/locales/de/translation.json'), json)
  // source files that carry the English default next to a curated key, in the three shapes upstream uses
  mkdirSync(join(d, 'apps/frontend/src/components/x'), { recursive: true })
  const calls = RENAMED_KEYS.map((k, i) => (i % 3 === 0 ? `t('${k}', 'Use Postmill ${i} here')` : i % 3 === 1 ? `t(\n  "${k}",\n  \`Postmill ${i} agent \\\`quoted\\\`\`\n)` : `{ descKey: '${k}', descDefault:\n  'Postmill\\'s ${i}' }`))
  writeFileSync(join(d, 'apps/frontend/src/components/x/uses.tsx'), `${calls.join(';\n')};\nt('faq_postmill_is_proudly_open_source', 'Postmill is proudly open-source');\n// t('welcome_to_postmill', 'Postmill comment-only') is code too, and is renamed with the rest\n`)
  writeFileSync(join(d, 'apps/frontend/src/components/x/uses.spec.tsx'), `t('welcome_to_postmill', 'Welcome to Postmill')\n`)
  return d
}

test('titles: renamed in route files, comments and non-title text untouched, and too few matches stops the build', () => {
  const d = fixture()
  try {
    assert.equal(renameTitles(d), MIN_TITLE_FILES + 1)
    assert.match(readFileSync(join(d, 'apps/frontend/src/app/(app)/p3/page.tsx'), 'utf8'), /title: `SmartSocial Page 3`/)
    assert.match(readFileSync(join(d, 'apps/frontend/src/app/(app)/p3/page.tsx'), 'utf8'), /description: 'SmartSocial Dashboard'/)
    const layout = readFileSync(join(d, 'apps/frontend/src/app/(app)/posts/layout.tsx'), 'utf8')
    assert.match(layout, /default: 'SmartSocial'/)
    assert.match(layout, /\/\/ Postmill in a comment stays/)
    assert.throws(() => renameTitles(d), /expected at least/) // nothing left to rename the second time: upstream drift looks like this
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('strings: only the curated keys change, in every locale, and keys themselves never change', () => {
  const d = fixture()
  try {
    assert.ok(renameStrings(d) >= RENAMED_KEYS.length * 2)
    for (const loc of ['en', 'de']) {
      const text = readFileSync(join(d, `libraries/react-shared-libraries/src/translation/locales/${loc}/translation.json`), 'utf8')
      const json = JSON.parse(text)
      for (const k of RENAMED_KEYS) assert.match(json[k], /^About SmartSocial and SmartSocial’s /, k)
      assert.equal(json.faq_can_i_trust_postmill, 'Can I trust Postmill?') // marketing text stays
      assert.ok(text.includes('"welcome_to_postmill"')) // the key keeps its name
    }
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('defaults: the English fallback next to a curated key is renamed in all three shapes, nothing else and no spec file', () => {
  const d = fixture()
  try {
    const n = renameDefaults(d)
    assert.ok(n >= MIN_DEFAULTS)
    const code = readFileSync(join(d, 'apps/frontend/src/components/x/uses.tsx'), 'utf8')
    assert.match(code, /t\('wordmark_aria_label', 'Use SmartSocial 0 here'\)/)
    assert.match(code, /"welcome_to_postmill",\n {2}`SmartSocial 1 agent \\`quoted\\``/) // escaped quote inside the literal does not end it
    assert.match(code, /descKey: 'logout_from_postmill', descDefault:\n {2}'SmartSocial\\'s 2'/)
    assert.match(code, /'faq_postmill_is_proudly_open_source', 'Postmill is proudly open-source'/) // not a curated key: untouched
    assert.match(readFileSync(join(d, 'apps/frontend/src/components/x/uses.spec.tsx'), 'utf8'), /Welcome to Postmill/) // specs are never edited
    assert.throws(() => renameDefaults(d), /expected at least/) // nothing left to rename the second time: upstream drift looks like this
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('strings: a curated key that upstream removed stops the build with its name', () => {
  const d = fixture()
  try {
    const p = join(d, 'libraries/react-shared-libraries/src/translation/locales/en/translation.json')
    writeFileSync(p, readFileSync(p, 'utf8').replace('"welcome_to_postmill"', '"welcome_gone"'))
    assert.throws(() => renameStrings(d), /welcome_to_postmill/)
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('the icon files for both SmartVideo apps exist, are real PNG/ICO files, and differ between the apps', () => {
  for (const b of BRANDS) for (const f of ICON_FILES) assert.ok(existsSync(join(here, '../assets', b, f)), `${b}/${f}`)
  const png = (b) => readFileSync(join(here, '../assets', b, 'icon-192.png'))
  assert.equal(png('smartvid').subarray(1, 4).toString(), 'PNG')
  assert.notDeepEqual(png('smartvid'), png('go'))
  assert.equal(readFileSync(join(here, '../assets/go/favicon.ico')).readUInt16LE(2), 1)
})

// ---- on the real snapshot ------------------------------------------------------------------------------------------------------
// Upstream v2.0.0 move: 0006 (seamless login) is still parked in patches/pending-v2/ (slice B3a); everything else, including 0007 (brand
// code), 0011 (planning labels) and this brand script, applies to pristine v2.0.0 with no reject and no fuzz.
const PATCHES = ['0001-smartvideo-publish-gate', '0002-postmill-pgvector-qualified', '0002-smartvideo-bulk-create-video-i18n', '0002-smartvideo-bulk-create-video-output', '0003-smartvideo-agent-tools-hook', '0004-smartvideo-frame-ancestors', '0005-smartvideo-scale-to-zero-schedules', '0007-smartvideo-smartsocial-brand', '0008-smartvideo-channel-sync', '0009-smartvideo-bluesky-native', '0010-smartvideo-calendar-share-switch', '0011-smartvideo-planning-labels']

test('SMARTVIDEO_SKIP_BRAND=1: every top-level patch (0007 and 0011 included) applies with zero offset, fuzz and rejects, and only the brand script is skipped', () => {
  const d = tmp()
  try {
    cpSync(join(root, 'vendor/postmill'), join(d, 'postmill'), { recursive: true })
    const r = spawnSync('bash', [join(here, '../../apply-patches.sh'), join(d, 'postmill')], { encoding: 'utf8', env: { ...process.env, SMARTVIDEO_SKIP_BRAND: '1' } })
    assert.equal(r.status, 0, r.stderr)
    for (const p of PATCHES) assert.match(r.stdout, new RegExp(`applying ${p}\\.patch`))
    assert.doesNotMatch(r.stdout, /offset|fuzz|FAILED|rej/i)
    assert.match(r.stderr, /SMARTVIDEO_SKIP_BRAND=1: brand script skipped/)
    assert.ok(!existsSync(join(d, 'postmill/apps/frontend/public/smartsocial')), 'the brand script did not run')
    assert.ok(existsSync(join(d, 'postmill/apps/frontend/src/components/new-layout/smartsocial-brand.ts')), 'patch 0007 applied')
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('apply-patches.sh on a fresh copy of the snapshot: every patch applies, then the brand layer renames the product', () => {
  const d = tmp()
  try {
    cpSync(join(root, 'vendor/postmill'), join(d, 'postmill'), { recursive: true })
    const env = { ...process.env }; delete env.SMARTVIDEO_SKIP_BRAND
    const r = spawnSync('bash', [join(here, '../../apply-patches.sh'), join(d, 'postmill')], { encoding: 'utf8', env })
    assert.equal(r.status, 0, r.stderr)
    for (const p of PATCHES) assert.match(r.stdout, new RegExp(`applying ${p}\\.patch`))
    assert.doesNotMatch(r.stdout, /offset|fuzz|FAILED|rej/i)
    assert.match(r.stdout, new RegExp(`brand layer: 9 icon files, 18 route files renamed, \\d+ interface strings renamed, \\d+ inline default texts renamed, ${Object.keys(LEFT_AS_POSTMILL).length} catalog entries left as Postmill on purpose`))
    const fe = join(d, 'postmill/apps/frontend')
    for (const b of BRANDS) for (const f of ICON_FILES) assert.ok(existsSync(join(fe, 'public/smartsocial', b, f)))
    assert.match(readFileSync(join(fe, 'src/app/(app)/layout.tsx'), 'utf8'), /default: 'SmartSocial'/)
    assert.match(readFileSync(join(fe, 'src/app/(app)/auth/login/page.tsx'), 'utf8'), /SmartSocial Login/)
    assert.match(readFileSync(join(fe, 'src/app/global-not-found.tsx'), 'utf8'), /title: 'SmartSocial'/)
    const en = JSON.parse(readFileSync(join(d, 'postmill/libraries/react-shared-libraries/src/translation/locales/en/translation.json'), 'utf8'))
    assert.equal(en.wordmark_aria_label, 'SmartSocial')
    assert.match(en.logout_from_postmill, /SmartSocial/)
    assert.doesNotMatch(readFileSync(join(fe, 'src/components/media-tools/reelfarm/descriptor.ts'), 'utf8'), /Postmill/)
    assert.equal(en.postmill_storage, 'SmartSocial Storage') // was inline-only on v1.6.0, a catalog key on v2.0.0
    // exactly the listed entries still say Postmill: a new upstream string cannot slip through unreviewed
    assert.deepEqual(Object.keys(en).filter((k) => /Postmill/.test(en[k])).sort(), Object.keys(LEFT_AS_POSTMILL).sort())
    for (const loc of ['ar', 'de', 'ja', 'ru']) { // the same holds in the other languages (these four stand for the 15)
      const other = JSON.parse(readFileSync(join(d, `postmill/libraries/react-shared-libraries/src/translation/locales/${loc}/translation.json`), 'utf8'))
      assert.deepEqual(Object.keys(other).filter((k) => /Postmill/.test(other[k])).sort(), Object.keys(LEFT_AS_POSTMILL).sort(), loc)
    }
    // the English fallback text in the source agrees with the catalog (upstream's settings-nav.config.spec.tsx checks the same thing)
    assert.match(readFileSync(join(fe, 'src/components/settings/settings-nav.config.tsx'), 'utf8'), /plan posts in SmartSocial and publish them through your connected account/)
    assert.doesNotMatch(readFileSync(join(fe, 'src/components/layout/logout.component.tsx'), 'utf8'), /Postmill/)
    assert.match(en.faq_postmill_is_proudly_open_source, /Postmill is proudly open-source/) // not ours to claim
    // the planning labels (patch 0011): the controls are named for what they do, in the catalog and in every other language
    assert.equal(en.schedule_post, 'Add to calendar')
    assert.match(en.repeat, /planning only/)
    assert.doesNotMatch(en.autopost_description, /will publish|Automatically create/)
    const de = JSON.parse(readFileSync(join(d, 'postmill/libraries/react-shared-libraries/src/translation/locales/de/translation.json'), 'utf8'))
    assert.equal(de.schedule_post, 'Zum Kalender hinzufügen') // patch 0137: translated, no longer the English fallback
    assert.match(de.agent_welcome_message, /Nothing is published until you approve it/)
    // the code patch: the logo and wordmark are SmartSocial's, and the brand cookie is read by name
    assert.match(readFileSync(join(fe, 'src/components/new-layout/wordmark.tsx'), 'utf8'), /Social/)
    assert.doesNotMatch(readFileSync(join(fe, 'src/components/new-layout/wordmark.tsx'), 'utf8'), /Postmill/)
    assert.match(readFileSync(join(fe, 'src/components/new-layout/smartsocial-brand.ts'), 'utf8'), /BRAND_COOKIE = 'ss_brand'/)
  } finally { rmSync(d, { recursive: true, force: true }) }
  // the snapshot itself is untouched
  assert.ok(!existsSync(join(root, 'vendor/postmill/apps/frontend/public/smartsocial')))
})

test('the explicit list of strings left as Postmill: a new unreviewed one, or a stale entry, stops the build', () => {
  const d = tmp()
  try {
    const dir = join(d, 'libraries/react-shared-libraries/src/translation/locales/en')
    mkdirSync(dir, { recursive: true })
    const left = Object.fromEntries(Object.keys(LEFT_AS_POSTMILL).map((k) => [k, `About Postmill (${k})`]))
    writeFileSync(join(dir, 'translation.json'), JSON.stringify({ ...left, renamed: 'About SmartSocial' }))
    assert.equal(assertNoUnlistedPostmill(d), Object.keys(LEFT_AS_POSTMILL).length)
    writeFileSync(join(dir, 'translation.json'), JSON.stringify({ ...left, brand_new_upstream_key: 'Postmill does something new' }))
    assert.throws(() => assertNoUnlistedPostmill(d), /brand_new_upstream_key/)
    const { faq_can_i_trust_postmill: _gone, ...fewer } = left
    writeFileSync(join(dir, 'translation.json'), JSON.stringify(fewer))
    assert.throws(() => assertNoUnlistedPostmill(d), /faq_can_i_trust_postmill/)
    for (const k of Object.keys(LEFT_AS_POSTMILL)) assert.ok(!RENAMED_KEYS.includes(k), `${k} is both renamed and left`)
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('Reel.Farm descriptor: every Postmill in the descriptor is renamed, and a moved or changed file stops the build', () => {
  const d = tmp()
  try {
    assert.throws(() => renameReelFarmDescriptor(d), /not found/)
    const dir = join(d, 'apps/frontend/src/components/media-tools/reelfarm')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'descriptor.ts'), "x: 'Postmill converts slides', y: 'Postmill’s MP4'")
    assert.equal(renameReelFarmDescriptor(d), 1)
    assert.equal(readFileSync(join(dir, 'descriptor.ts'), 'utf8'), "x: 'SmartSocial converts slides', y: 'SmartSocial’s MP4'")
    assert.throws(() => renameReelFarmDescriptor(d), /no longer says Postmill/)
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('content packs icon: the initials follow the renamed pack name, and a moved file stops the build', () => {
  const d = tmp()
  try {
    assert.throws(() => renameContentPackIcon(d), /not found/)
    const dir = join(d, 'apps/frontend/src/components/settings/content-packs')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'content-packs.tab.tsx'), '<ProviderIcon identifier="postmill" name="Postmill" size={32} />')
    assert.equal(renameContentPackIcon(d), 1)
    assert.match(readFileSync(join(dir, 'content-packs.tab.tsx'), 'utf8'), /identifier="postmill" name="SmartSocial"/)
    assert.throws(() => renameContentPackIcon(d), /no longer says Postmill/)
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('inline-only keys: the English default is renamed even though the catalog has no entry', () => {
  const d = tmp()
  try {
    mkdirSync(join(d, 'apps/frontend/src/components/y'), { recursive: true })
    const own = RENAMED_KEYS.slice(0, MIN_DEFAULTS).map((k) => `t('${k}', 'Postmill ${k}')`)
    const inline = INLINE_ONLY_KEYS.map((k) => `t('${k}', "Uses the Postmill app (${k})")`)
    writeFileSync(join(d, 'apps/frontend/src/components/y/z.tsx'), `${[...own, ...inline].join(';\n')};\nt('postmill_templates_x', 'Postmill Templates');\n`)
    assert.equal(renameDefaults(d), MIN_DEFAULTS + INLINE_ONLY_KEYS.length)
    const out = readFileSync(join(d, 'apps/frontend/src/components/y/z.tsx'), 'utf8')
    for (const k of INLINE_ONLY_KEYS) assert.match(out, new RegExp(`'${k}', "Uses the SmartSocial app`))
    assert.match(out, /'Postmill Templates'/) // not curated: stays
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('data-deletion page: title and heading renamed, and a moved or changed page stops the build', () => {
  const d = tmp()
  try {
    assert.throws(() => renameDataDeletionPage(d), /not found/)
    const dir = join(d, 'apps/frontend/src/app/(app)/integrations/social/meta/data-deletion')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'route.ts'), 'const h = `<title>Postmill — ${t}</title><h1>Postmill — ${t}</h1><p>all data Postmill obtained from Meta</p>`')
    assert.equal(renameDataDeletionPage(d), 1)
    assert.equal(readFileSync(join(dir, 'route.ts'), 'utf8'), 'const h = `<title>SmartSocial — ${t}</title><h1>SmartSocial — ${t}</h1><p>all data SmartSocial obtained from Meta</p>`')
    assert.throws(() => renameDataDeletionPage(d), /no longer says Postmill/)
  } finally { rmSync(d, { recursive: true, force: true }) }
})

test('overrides: the agent greeting is replaced whole in every language and in the source default, and upstream drift stops the build', () => {
  const d = tmp()
  try {
    const key = Object.keys(OVERRIDES)[0]
    for (const loc of ['en', 'de']) {
      mkdirSync(join(d, `libraries/react-shared-libraries/src/translation/locales/${loc}`), { recursive: true })
      writeFileSync(join(d, `libraries/react-shared-libraries/src/translation/locales/${loc}/translation.json`), `{\n  "a": "x",\n  "${key}": "I can schedule posts to your channels",\n  "z": "y"\n}\n`)
    }
    mkdirSync(join(d, 'apps/frontend/src/components/agents'), { recursive: true })
    const src = join(d, 'apps/frontend/src/components/agents/chat.tsx')
    writeFileSync(src, `x(t('${key}', \`Hello, I can schedule posts to your channels.\n\`))`)
    assert.equal(overrideTexts(d), 3)
    for (const loc of ['en', 'de']) {
      const json = JSON.parse(readFileSync(join(d, `libraries/react-shared-libraries/src/translation/locales/${loc}/translation.json`), 'utf8'))
      assert.equal(json[key], OVERRIDES[key])
      assert.equal(json.z, 'y')
    }
    const text = readFileSync(src, 'utf8')
    assert.ok(text.includes('plan posts on your content calendar') && !text.includes('schedule posts'))
    assert.ok(OVERRIDES[key].includes('Nothing is published until you approve it'))
    rmSync(src)
    assert.throws(() => overrideTexts(d), /no inline default/)
  } finally { rmSync(d, { recursive: true, force: true }) }
})
