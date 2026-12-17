import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import { BRANDS, ICON_FILES, MIN_TITLE_FILES, RENAMED_KEYS, applyBrand, renameStrings, renameTitles } from '../apply-brand.mjs'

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
test('apply-patches.sh on a fresh copy of the snapshot: every patch applies, then the brand layer renames the product', () => {
  const d = tmp()
  try {
    cpSync(join(root, 'vendor/postmill'), join(d, 'postmill'), { recursive: true })
    const r = spawnSync('bash', [join(here, '../../apply-patches.sh'), join(d, 'postmill')], { encoding: 'utf8' })
    assert.equal(r.status, 0, r.stderr)
    assert.match(r.stdout, /applying 0007-smartvideo-smartsocial-brand\.patch/)
    assert.match(r.stdout, /brand layer: 9 icon files, 16 route files renamed/)
    const fe = join(d, 'postmill/apps/frontend')
    for (const b of BRANDS) for (const f of ICON_FILES) assert.ok(existsSync(join(fe, 'public/smartsocial', b, f)))
    assert.match(readFileSync(join(fe, 'src/app/(app)/layout.tsx'), 'utf8'), /default: 'SmartSocial'/)
    assert.match(readFileSync(join(fe, 'src/app/(app)/auth/login/page.tsx'), 'utf8'), /SmartSocial Login/)
    const en = JSON.parse(readFileSync(join(d, 'postmill/libraries/react-shared-libraries/src/translation/locales/en/translation.json'), 'utf8'))
    assert.equal(en.wordmark_aria_label, 'SmartSocial')
    assert.match(en.logout_from_postmill, /SmartSocial/)
    assert.match(en.faq_postmill_is_proudly_open_source, /Postmill is proudly open-source/) // not ours to claim
    // the code patch: the logo and wordmark are SmartSocial's, and the brand cookie is read by name
    assert.match(readFileSync(join(fe, 'src/components/new-layout/wordmark.tsx'), 'utf8'), /Social/)
    assert.doesNotMatch(readFileSync(join(fe, 'src/components/new-layout/wordmark.tsx'), 'utf8'), /Postmill/)
    assert.match(readFileSync(join(fe, 'src/components/new-layout/smartsocial-brand.ts'), 'utf8'), /BRAND_COOKIE = 'ss_brand'/)
  } finally { rmSync(d, { recursive: true, force: true }) }
  // the snapshot itself is untouched
  assert.ok(!existsSync(join(root, 'vendor/postmill/apps/frontend/public/smartsocial')))
})
