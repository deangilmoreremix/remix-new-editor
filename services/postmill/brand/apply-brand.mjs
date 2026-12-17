#!/usr/bin/env node
// SmartSocial brand layer, run by apply-patches.sh right after the numbered patches (0007 holds the code changes: logo, wordmark,
// page head). This script does the repetitive part that would make a huge patch and would not survive an upstream update:
//   1. copies the icon files for both SmartVideo apps into the frontend's public/smartsocial/<brand>/ (and the smartvid set as the
//      default /favicon.ico used by the layouts that have no brand cookie);
//   2. renames the product in page titles (metadata) in the frontend's app routes;
//   3. renames the product in a CURATED list of interface strings in every locale file.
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
]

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

export function applyBrand(target) {
  if (!existsSync(join(target, 'apps/frontend/src'))) throw new Error(`not a Postmill copy: ${target}`)
  const assets = copyAssets(target)
  const titles = renameTitles(target)
  const strings = renameStrings(target)
  return { assets, titles, strings }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.argv[2]
  if (!target) { console.error('usage: apply-brand.mjs <copy of vendor/postmill>'); process.exit(2) }
  try {
    const r = applyBrand(target)
    console.log(`brand layer: ${r.assets} icon files, ${r.titles} route files renamed, ${r.strings} interface strings renamed`)
  } catch (e) { console.error(`brand layer failed: ${e.message}`); process.exit(1) }
}
