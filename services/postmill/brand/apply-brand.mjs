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
// Left as "Postmill" on purpose (LEFT_AS_POSTMILL, enforced): billing and marketing text (FAQ, "proudly open-source", customer counts),
// "Postmill Templates" and "Postmill ID" (separate Postmill services), the liability disclaimer, upstream package/extension names and
// anything that names the upstream project. Renaming those would put claims in SmartSocial's mouth that are not true of it.
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const BRANDS = ['smartvid', 'go']
export const ICON_FILES = ['favicon.ico', 'favicon-32.png', 'icon-192.png', 'apple-touch-icon.png']
export const NAME = 'SmartSocial'

/**
 * Interface strings that name the product the customer is using. Keys stay as they are; only the value changes (in every locale).
 * Upstream v2.0.0 made every statically used t() key part of the English catalog (i18n-guard.spec.ts), so what used to be "inline only"
 * (see INLINE_ONLY_KEYS) is now an ordinary catalog key and is listed here.
 */
export const RENAMED_KEYS = [
  // v1.6.0 set (setup_intro and setup_intro_2 no longer name the product in v2.0.0)
  'wordmark_aria_label',
  'welcome_to_postmill',
  'logout_from_postmill',
  'agent_welcome_message',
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
  // the seven that were inline-only on v1.6.0 and are catalog keys on v2.0.0
  'postmill_storage',
  'api_keys_description',
  'uses_postmill_app_no_setup',
  'comms_use_postmill_app',
  'vs_postmill_default',
  'postmill_default',
  'vector_store_description_v2',
  // new on v2.0.0 (slice B3b audit, docs/postmill/BRAND_AUDIT_V2.md): the app talking about itself
  'clear_channels_from_post_description_one',
  'clear_channels_from_post_description_other',
  'remove_platform_from_post_description',
  'remove_from_postmill_only',
  'remove_published_group_scope',
  'remove_published_post_only',
  'removed_from_postmill',
  'still_editable_in_postmill',
  'post_removed_from_postmill',
  'remote_delete_success',
  'remote_delete_unavailable_explanation',
  'remote_delete_partial_explanation',
  'remote_delete_confirmation_one',
  'remote_delete_confirmation_other',
  'comments_not_posted_to_platforms',
  'analytics_overview_channel_activity_note',
  'no_postmill_posts_period',
  'agent_media_different_company',
  'postmill_design',
  'default_agent_description',
  'studio_reelfarm_reel_farm_slideshow_desc',
  'studio_reelfarm_reel_farm_slideshow_aspect_ratio_help',
  'studio_reelfarm_reel_farm_slideshow_duration_help',
  'studio_reelfarm_reel_farm_landing_desc',
  'studio_reelfarm_reel_farm_landing_hl1',
  'setup_ai_google_step_4',
  'setup_channels_subtitle',
  'setup_guide_channels_description',
  'setup_guide_channels_step_2',
  'setup_guide_channels_step_3',
  'setup_guide_brand_description',
  'setup_guide_llm_description',
  'setup_guide_llm_step_3',
  'setup_guide_cost_body',
  'access_description',
  'api_auth_note_line2',
  'apps_description',
  'content_packs_description',
  'create_an_oauth_application',
  'oauth_app_note_line1',
  'platform_app_not_available',
  'provider_error_headline',
  'confirm_your_email_address',
  'overview_counts_elsewhere', // the English text has no product name; the 15 translations do
]

/**
 * Keys that name the product but have no catalog entry of their own: the English text is written in the source (t('key', 'Default text'))
 * and the catalog only has the plural forms (key_one / key_other, which are in RENAMED_KEYS). Only the inline default is renamed.
 * (v2.0.0's i18n-guard.spec.ts requires every other used key to be in the English catalog.)
 */
export const INLINE_ONLY_KEYS = [
  'clear_channels_from_post_description',
  'remote_delete_confirmation',
]

/**
 * English catalog entries that STILL say "Postmill" after the brand layer, each with the reason it is not renamed. This list is
 * enforced: assertNoUnlistedPostmill() fails the build when a catalog entry says Postmill and is neither renamed nor listed here, so an
 * upstream update that adds a string cannot slip through unreviewed. Full table with file:line: docs/postmill/BRAND_AUDIT_V2.md.
 */
export const LEFT_AS_POSTMILL = {
  // Billing and marketing copy of the upstream service (billing is off in this deployment; renaming would claim things about SmartSocial that are not true)
  cancellation_email_data: 'billing',
  cancellation_email_card: 'billing',
  precondition_connected_previously: 'billing',
  join_10000_entrepreneurs_who_use_postmill: 'marketing',
  billing_postmill_grow_social: 'marketing',
  billing_grow_fast_with_postmill_play_video: 'marketing',
  billing_postmill_tutorial: 'marketing',
  billing_see_the_power_of_postmill: 'marketing',
  faq_am_i_going_to_be_charged_by_postmill: 'billing FAQ',
  faq_to_confirm_credit_card_information_postmill_will_hold: 'billing FAQ',
  faq_can_i_trust_postmill: 'billing FAQ',
  faq_postmill_is_proudly_open_source: 'upstream attribution (open-source claim is upstream\'s)',
  faq_postmill_allows_you_to_schedule_posts: 'billing FAQ',
  watch_tutorial_title: 'upstream tutorial video shows the upstream product',
  watch_tutorial_description: 'upstream tutorial video shows the upstream product',
  // Legal
  chrome_extension_warning_liability: 'liability disclaimer names the upstream project',
  // Names of upstream artefacts that exist under that name (package, command, extension, hashtag literal that is actually posted)
  check_n8n: 'upstream n8n node',
  cli_step_install_skill: 'upstream CLI skill package',
  cli_description: 'upstream CLI package',
  extension_not_available: 'upstream browser extension name',
  extension_not_installed: 'upstream browser extension name',
  tiktok_restriction_upload_video: 'the literal hashtag the TikTok upload sends',
  // Separate Postmill services (templates store, Postmill ID)
  postmill_id_signins: 'Postmill ID',
  template_store_disconnect_title: 'Postmill Templates',
  template_store_wrong_org_description: 'Postmill Templates and Postmill ID',
  template_store_connect: 'Postmill Templates',
  template_store_callback_loading_description: 'Postmill Templates flow',
  template_store_callback_wrong_org: 'Postmill Templates and Postmill ID',
  sell_live_description: 'Postmill Templates',
  sell_connect_description: 'Postmill Templates',
  sell_error_destination_mismatch: 'Postmill Templates',
  sell_resume_pairing_error: 'Postmill Templates',
  sell_legacy_destination_notice: 'Postmill Templates',
  sell_error_destination_unbound: 'Postmill Templates',
  // About other Postmill workspaces and about what upstream used to do
  setup_import_modal_title: 'imports an export made by another Postmill',
  setup_import_link: 'imports an export made by another Postmill',
  setup_import_subtitle: 'imports an export made by another Postmill',
  remote_delete_error_manual_cleanup_required: 'history of upstream releases',
  remote_delete_error_manual_cleanup_required_telegram: 'history of upstream releases',
}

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
  const files = walk(appDir).filter((f) => /\/(page|layout|global-not-found|not-found)\.tsx$/.test(f))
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
  // plural forms: a language with more categories than English (ar, pl, ru...) has _zero/_two/_few/_many next to the _one/_other the English file has
  const keys = new Set(RENAMED_KEYS.flatMap((k) => (/_one$|_other$/.test(k) ? [k, ...['zero', 'two', 'few', 'many'].map((c) => k.replace(/_(one|other)$/, `_${c}`))] : [k])))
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
  const after = before
    .replace(/<title>Postmill — /g, `<title>${NAME} — `)
    .replace(/<h1>Postmill — /g, `<h1>${NAME} — `)
    .replace(/\bdata Postmill obtained\b/g, `data ${NAME} obtained`)
  if (after === before) throw new Error('Meta data-deletion page no longer says Postmill: review brand/apply-brand.mjs')
  writeFileSync(f, after)
  return 1
}

/**
 * The Content Packs card draws an initials icon from the provider name ("PO"); the pack's visible name is renamed through the catalog
 * (postmill_default), so the icon name follows it, like "Postmill Storage" -> "SmartSocial Storage" -> "SM" did on v1.6.0.
 */
export function renameContentPackIcon(target) {
  const f = join(target, 'apps/frontend/src/components/settings/content-packs/content-packs.tab.tsx')
  if (!existsSync(f)) throw new Error('content packs tab not found: upstream moved it, review brand/apply-brand.mjs')
  const before = readFileSync(f, 'utf8')
  const after = before.replace(/(<ProviderIcon\s+identifier="postmill"\s+name=")Postmill(")/, `$1${NAME}$2`)
  if (after === before) throw new Error('content packs icon no longer says Postmill: review brand/apply-brand.mjs')
  writeFileSync(f, after)
  return 1
}

/**
 * The Reel.Farm studio keeps its English texts in a descriptor object (the catalog keys studio_reelfarm_* are derived from them), so the
 * descriptor is renamed together with the catalog entries; every "Postmill" in that file is user-visible product text.
 */
export function renameReelFarmDescriptor(target) {
  const f = join(target, 'apps/frontend/src/components/media-tools/reelfarm/descriptor.ts')
  if (!existsSync(f)) throw new Error('Reel.Farm descriptor not found: upstream moved it, review brand/apply-brand.mjs')
  const before = readFileSync(f, 'utf8')
  const after = before.replace(/Postmill/g, NAME)
  if (after === before) throw new Error('Reel.Farm descriptor no longer says Postmill: review brand/apply-brand.mjs')
  writeFileSync(f, after)
  return 1
}

/**
 * The catalogs after the rename. English: every entry that still says Postmill must be in LEFT_AS_POSTMILL, and every listed key must still
 * exist and say it. Every other language: an entry that says Postmill must be a listed key as well (a translation can name the product where
 * the English text does not).
 */
export function assertNoUnlistedPostmill(target) {
  const root = join(target, 'libraries/react-shared-libraries/src/translation/locales')
  const en = JSON.parse(readFileSync(join(root, 'en/translation.json'), 'utf8'))
  const unlisted = Object.keys(en).filter((k) => /Postmill/.test(String(en[k])) && !(k in LEFT_AS_POSTMILL))
  if (unlisted.length) throw new Error(`English catalog entries still say Postmill and are not renamed or listed in LEFT_AS_POSTMILL (decide each, then update brand/apply-brand.mjs and docs/postmill/BRAND_AUDIT_V2.md): ${unlisted.join(', ')}`)
  const stale = Object.keys(LEFT_AS_POSTMILL).filter((k) => !(k in en) || !/Postmill/.test(String(en[k])))
  if (stale.length) throw new Error(`LEFT_AS_POSTMILL lists keys that are gone or no longer say Postmill, review brand/apply-brand.mjs: ${stale.join(', ')}`)
  for (const loc of readdirSync(root)) {
    const file = join(root, loc, 'translation.json')
    if (loc === 'en' || !existsSync(file)) continue
    const other = JSON.parse(readFileSync(file, 'utf8'))
    const bad = Object.keys(other).filter((k) => /Postmill/.test(String(other[k])) && !(k in LEFT_AS_POSTMILL))
    if (bad.length) throw new Error(`${loc} catalog entries still say Postmill and are not renamed or listed in LEFT_AS_POSTMILL (add the key to RENAMED_KEYS or LEFT_AS_POSTMILL): ${bad.join(', ')}`)
  }
  return Object.keys(LEFT_AS_POSTMILL).length
}

export function applyBrand(target) {
  if (!existsSync(join(target, 'apps/frontend/src'))) throw new Error(`not a Postmill copy: ${target}`)
  const assets = copyAssets(target)
  const titles = renameTitles(target)
  const strings = renameStrings(target)
  const defaults = renameDefaults(target)
  renameDataDeletionPage(target)
  renameContentPackIcon(target)
  renameReelFarmDescriptor(target)
  overrideTexts(target)
  const left = assertNoUnlistedPostmill(target)
  return { assets, titles, strings, defaults, left }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const target = process.argv[2]
  if (!target) { console.error('usage: apply-brand.mjs <copy of vendor/postmill>'); process.exit(2) }
  try {
    const r = applyBrand(target)
    console.log(`brand layer: ${r.assets} icon files, ${r.titles} route files renamed, ${r.strings} interface strings renamed, ${r.defaults} inline default texts renamed, ${r.left} catalog entries left as Postmill on purpose`)
  } catch (e) { console.error(`brand layer failed: ${e.message}`); process.exit(1) }
}
