#!/usr/bin/env node
// SmartSocial brand layer, run by apply-patches.sh right after the numbered patches (0007 holds the code changes: logo, wordmark,
// page head). This script does the repetitive part that would make a huge patch and would not survive an upstream update:
//   1. copies the icon files for both SmartVideo apps into the frontend's public/smartsocial/<brand>/ (and the smartvid set as the
//      default /favicon.ico used by the layouts that have no brand cookie);
//   2. renames the product in page titles (metadata) in the frontend's app routes;
//   3. renames the product in a CURATED list of interface strings in every locale file;
//   4. renames the product in the English default text written next to those same keys in the source (t('key', 'Default text')), so
//      the fallback and the catalog never disagree (upstream has a spec that checks exactly this for the settings menu).
// It never touches vendor/postmill itself (apply-patches.sh refuses that), keeps every translation KEY, and fails loudly when upstream
// has moved something, instead of silently doing nothing.
//
// Left as "Postmill" on purpose: billing and marketing text (FAQ, "proudly open-source", customer counts), "Postmill Templates" and
// "Postmill ID" (separate Postmill services), the liability disclaimer, the CLI package name, and anything that names the upstream
// project. Renaming those would put claims in SmartSocial's mouth that are not true of it.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BRANDS = ['smartvid', 'go']
export const ICON_FILES = ['favicon.ico', 'favicon-32.png', 'icon-192.png', 'apple-touch-icon.png']
export const NAME = 'SmartSocial'

/** Interface strings that name the product the customer is using. Keys stay as they are; only the value changes. */
export const RENAMED_KEYS = [
  'wordmark_aria_label',
  'welcome_to_postmill',
  'logout_from_postmill',
  'agent_welcome_message',
  'setup_intro',
  'setup_intro_2',
  'setup_llm_subtitle',
  'oauth_requesting_access',
  'channels_settings_description',
  'storage_page_description',
  'webhooks_description',
  'developers_description',
  'comms_settings_description',
  'apps_you_have_authorized',
  'webhooks_are_a_way_to_get_notified_when_something_happens_in_postmill_via_an_http_request',
  'use_postmill_api_to_integrate_with_your_tools',
  'connect_your_mcp_client_to_postmill_to_schedule_your_posts_faster',
  'agent_name_placeholder',
  'sell_error_packaging',
  'sell_unknown_description',
]

/**
 * Keys that name the product but only exist as the English text written in the source (t('key', 'Default text')): the catalog has no
 * entry for them, so there is nothing to look up in the locale files, only the inline default to rename.
 */
export const INLINE_ONLY_KEYS = [
  'postmill_storage',
  'api_keys_description',
  'uses_postmill_app_no_setup',
  'comms_use_postmill_app',
  'vs_postmill_default',
  'postmill_default',
  'vector_store_description_v2',
]

/** Fewer than this many inline defaults renamed means upstream moved the code that uses the curated keys: stop the build. */
export const MIN_DEFAULTS = 10

/** Fewer than this many route files with a Postmill title means upstream moved them: stop the build. */
export const MIN_TITLE_FILES = 15

const here = dirname(fileURLToPath(import.meta.url))
const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) { if (name !== 'node_modules' && name !== '.next') walk(p, out) } else out.push(p)
  }
  return out
}

export function copyAssets(target, assetsDir = join(here, 'assets')) {
  const pub = join(target, 'apps/frontend/public')
  for (const brand of BRANDS) {
    const to = join(pub, 'smartsocial', brand)
    mkdirSync(to, { recursive: true })
    for (const f of ICON_FILES) {
      const from = join(assetsDir, brand, f)
      if (!existsSync(from)) throw new Error(`brand asset missing: ${from}`)
      copyFileSync(from, join(to, f))
    }
  }
  // Layouts without a brand cookie (share pages, provider popups, the extension) still say /favicon.ico.
  copyFileSync(join(assetsDir, 'smartvid', 'favicon.ico'), join(pub, 'favicon.ico'))
  return BRANDS.length * ICON_FILES.length + 1
}

export function renameTitles(target) {
  const appDir = join(target, 'apps/frontend/src/app')
  const files = walk(appDir).filter((f) => /\/(page|layout)\.tsx$/.test(f))
  let changed = 0
  for (const f of files) {
    const before = readFileSync(f, 'utf8')
    const after = before
      .replace(/(\btitle:\s*[`'"])Postmill\b/g, `$1${NAME}`)
      .replace(/(\bdefault:\s*['"`])Postmill(['"`])/g, `$1${NAME}$2`)
      .replace(/(\bdescription:\s*['"`])Postmill Dashboard(['"`])/g, `$1${NAME} Dashboard$2`)
    if (after !== before) { writeFileSync(f, after); changed += 1 }
  }
  if (changed < MIN_TITLE_FILES) throw new Error(`expected at least ${MIN_TITLE_FILES} route files with a Postmill title, renamed ${changed}: upstream changed, review apps/frontend/src/app`)
  return changed
}

export function renameStrings(target) {
  const root = join(target, 'libraries/react-shared-libraries/src/translation/locales')
  const en = readFileSync(join(root, 'en/translation.json'), 'utf8')
  const missing = RENAMED_KEYS.filter((k) => !en.includes(`"${k}":`))
  if (missing.length) throw new Error(`these translation keys are not in the English file any more, review brand/apply-brand.mjs: ${missing.join(', ')}`)
  const keys = new Set(RENAMED_KEYS)
  let lines = 0
  for (const loc of readdirSync(root)) {
    const file = join(root, loc, 'translation.json')
    if (!existsSync(file)) continue
    const out = readFileSync(file, 'utf8').split('\n').map((line) => {
      const m = /^\s*"([^"]+)":/.exec(line)
      if (!m || !keys.has(m[1])) return line
      const i = line.indexOf(':') + 1 // the key (lowercase snake case) is before this, so only the value is renamed
      const next = line.slice(0, i) + line.slice(i).replace(/Postmill/g, NAME)
      if (next !== line) lines += 1
      return next
    })
    writeFileSync(file, out.join('\n'))
  }
  return lines
}

// One string literal: 'single', "double" or `template`, with backslash escapes.
const STRING_LITERAL = String.raw`'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|` + '`(?:\\\\.|[^`\\\\])*`'

/**
 * The English fallback text written next to a curated key in the source: t('key', 'Default'), t('key', `Default`) and the settings
 * menu's `descKey: 'key', descDefault: 'Default'`. Only the one string literal that follows each curated key is touched.
 */
export function renameDefaults(target) {
  const all = [...RENAMED_KEYS, ...INLINE_ONLY_KEYS]
  const re = new RegExp('([\'"`])(' + all.join('|') + String.raw`)\1(\s*,\s*(?:descDefault:\s*)?)(` + STRING_LITERAL + ')', 'g')
  let changed = 0
  const files = walk(join(target, 'apps/frontend/src')).filter((f) => /\.tsx?$/.test(f) && !/\.spec\.tsx?$/.test(f))
  for (const f of files) {
    const before = readFileSync(f, 'utf8')
    if (!all.some((k) => before.includes(k))) continue
    const after = before.replace(re, (_m, q, key, sep, text) => {
      const next = text.replace(/Postmill/g, NAME)
      if (next !== text) changed += 1
      return `${q}${key}${q}${sep}${next}`
    })
    if (after !== before) writeFileSync(f, after)
  }
  if (changed < MIN_DEFAULTS) throw new Error(`expected at least ${MIN_DEFAULTS} inline default texts with the product name next to a curated key, renamed ${changed}: upstream changed, review apps/frontend/src`)
  return changed
}

/**
 * Texts that are replaced whole, in every language, because renaming the product is not enough: the upstream sentence promises something
 * this deployment does not do. The agent greeting said it can "schedule posts to your channels", but publishing is only ever done by
 * an explicit, approved action through MuAPI and scheduled posts are calendar entries (patch 0001), so the greeting now says that.
 * Other languages show this English text until someone translates it; a wrong promise in a translation is worse than English.
 */
export const OVERRIDES = {
  agent_welcome_message: 'Hello, I am your SmartSocial agent 🙌🏻.\n\nI can plan posts on your content calendar, generate images and videos, analyze your performance, manage campaigns, and reply to comments. Nothing is published until you approve it.\n\nPick the channels to work with from the channel selector in the top toolbar. Your previous conversations live in the menu on the left (open it with the toolbar button).\n\nYou can also use me as an MCP Server — see Settings >> Public API.',
}

export function overrideTexts(target) {
  const root = join(target, 'libraries/react-shared-libraries/src/translation/locales')
  let changed = 0
  for (const [key, text] of Object.entries(OVERRIDES)) {
    const json = JSON.stringify(text)
    let found = 0
    for (const loc of readdirSync(root)) {
      const file = join(root, loc, 'translation.json')
      if (!existsSync(file)) continue
      const out = readFileSync(file, 'utf8').split('\n').map((line) => {
        const m = /^(\s*"([^"]+)":\s*)"(?:\\.|[^"\\])*"(,?)\s*$/.exec(line)
        if (!m || m[2] !== key) return line
        found += 1
        return `${m[1]}${json}${m[3]}`
      })
      writeFileSync(file, out.join('\n'))
    }
    if (!found) throw new Error(`override key ${key} is not in any locale file any more, review brand/apply-brand.mjs`)
    const literal = '`' + text.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${') + '`'
    const re = new RegExp('([\'"`])' + key + String.raw`\1(\s*,\s*)(` + STRING_LITERAL + ')', 'g')
    let inline = 0
    for (const f of walk(join(target, 'apps/frontend/src')).filter((x) => /\.tsx?$/.test(x) && !/\.spec\.tsx?$/.test(x))) {
      const before = readFileSync(f, 'utf8')
      if (!before.includes(key)) continue
      const after = before.replace(re, (_m, q, sep) => { inline += 1; return `${q}${key}${q}${sep}${literal}` })
      if (after !== before) writeFileSync(f, after)
    }
    if (!inline) throw new Error(`override key ${key} has no inline default in the frontend any more, review brand/apply-brand.mjs`)
    changed += found + inline
  }
  return changed
}

/** The Meta data-deletion callback page is a bare HTML string, outside the translation catalog. */
export function renameDataDeletionPage(target) {
  const f = join(target, 'apps/frontend/src/app/(app)/integrations/social/meta/data-deletion/route.ts')
  if (!existsSync(f)) throw new Error('Meta data-deletion route not found: upstream moved it, review brand/apply-brand.mjs')
  const before = readFileSync(f, 'utf8')
  const after = before.replace(/<title>Postmill — /g, `<title>${NAME} — `).replace(/<h1>Postmill — /g, `<h1>${NAME} — `)
  if (after === before) throw new Error('Meta data-deletion page no longer says Postmill: review brand/apply-brand.mjs')
  writeFileSync(f, after)
  return 1
}

export function applyBrand(target) {
  if (!existsSync(join(target, 'apps/frontend/src'))) throw new Error(`not a Postmill copy: ${target}`)
  const assets = copyAssets(target)
  const titles = renameTitles(target)
  const strings = renameStrings(target)
  const defaults = renameDefaults(target)
  renameDataDeletionPage(target)
  overrideTexts(target)
  return { assets, titles, strings, defaults }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.argv[2]
  if (!target) { console.error('usage: apply-brand.mjs <copy of vendor/postmill>'); process.exit(2) }
  try {
    const r = applyBrand(target)
    console.log(`brand layer: ${r.assets} icon files, ${r.titles} route files renamed, ${r.strings} interface strings renamed, ${r.defaults} inline default texts renamed`)
  } catch (e) { console.error(`brand layer failed: ${e.message}`); process.exit(1) }
}
