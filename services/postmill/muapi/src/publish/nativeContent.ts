/**
 * PUB-02: the content a native-provider "Publish Now" approval covers (Bluesky first, Telegram second). Pure, dependency-free except `../hash`, and
 * carried VERBATIM into the Postmill backend by services/postmill/patches/0009-smartvideo-bluesky-native.patch
 * (libraries/nestjs-libraries/src/smartvideo/publish/nativeContent.ts, next to the copy of hash.ts), so the host that shows the person
 * the post, the host endpoint that signs it and the Postmill server that publishes it all compute the SAME content hash.
 * `test/nativePublishPatch.test.ts` fails if the copy in the patch drifts from this file.
 *
 * The hash covers the post as STORED by the Postmill server (text, media list, settings), the destination (organization + connected
 * account row) and the approving person. The server recomputes it from its own database at publish time and never from a client copy,
 * so an edited post invalidates the approval. Nothing here can schedule anything: any schedule / calendar / automation field refuses.
 */
import { hashOf } from '../hash'
import { PROVIDER_CLASSIFICATION } from '../providerClassification'
import { MUAPI_MAX_MEDIA, MUAPI_PLATFORM_IDS, MUAPI_PLATFORM_RULES, muapiChannelIdentifier } from './muapiPublish'

/**
 * Providers that publish through Postmill itself (no MuAPI): every `native` + `enabled` entry of the classification table
 * (providerClassification.ts), the same file the Postmill backend and the host carry. Nothing here names a provider.
 */
const NATIVE_ENABLED = PROVIDER_CLASSIFICATION.filter((e) => e.route === 'native' && e.verdict === 'enabled')
export const NATIVE_PUBLISH_PROVIDERS: Readonly<Record<string, string>> = Object.freeze(Object.fromEntries(NATIVE_ENABLED.map((e) => [e.id, e.label])))
export type NativePublishProvider = string
export const isNativePublishProvider = (v: unknown): v is NativePublishProvider =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(NATIVE_PUBLISH_PROVIDERS, v)

/**
 * PORT-FIX-01 (patch 0060): the eight MuAPI platforms (`muapi-<platform>` channel rows) are approved with the SAME document, signed by the
 * same host code, but the Postmill server never publishes them: it records the outcome the host reports after the host's own MuAPI
 * adapter ran. `NATIVE_PUBLISH_PROVIDERS` (what Postmill itself may publish) is unchanged; this is the set the approval can NAME.
 */
export const MUAPI_PUBLISH_PROVIDERS: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(MUAPI_PLATFORM_IDS.map((p) => [muapiChannelIdentifier(p), MUAPI_PLATFORM_RULES[p].label]))
)
export const APPROVABLE_PUBLISH_PROVIDERS: Readonly<Record<string, string>> = Object.freeze({ ...NATIVE_PUBLISH_PROVIDERS, ...MUAPI_PUBLISH_PROVIDERS })
export const isMuapiPublishProvider = (v: unknown): v is NativePublishProvider =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(MUAPI_PUBLISH_PROVIDERS, v)
export const isApprovablePublishProvider = (v: unknown): v is NativePublishProvider =>
  typeof v === 'string' && Object.prototype.hasOwnProperty.call(APPROVABLE_PUBLISH_PROVIDERS, v)

/** `action` of a native approval. MuAPI's `publish_now` is deliberately a different word, so neither can be redeemed as the other. */
export const NATIVE_APPROVAL_ACTION = 'publish_now_native' as const
export const NATIVE_APPROVAL_DEFAULT_TTL_MS = 10 * 60_000
export const NATIVE_APPROVAL_MAX_TTL_MS = 15 * 60_000

export const MAX_NATIVE_TEXT = 20_000
export const MAX_NATIVE_MEDIA = 4
/** Per-provider media count: the table's `maxMedia` (the upstream capability; the hardened provider enforces its own rules first). */
export const MAX_NATIVE_MEDIA_BY_PROVIDER: Readonly<Record<NativePublishProvider, number>> = Object.freeze(Object.fromEntries(NATIVE_ENABLED.map((e) => [e.id, e.maxMedia])))
/**
 * A reply to an inbound comment (Telegram) is approved with the SAME document, signed by the same host code: its `postId` is
 * `reply:<comment id>`, `content` is the exact reply text and `settings` carries the target message and chat. A real post id never
 * starts with this prefix, so a post approval is never a reply approval and the reverse (the hash covers the postId).
 */
export const NATIVE_REPLY_ID_PREFIX = 'reply:'
const ID = /^[A-Za-z0-9_.:-]{1,120}$/

export interface NativePublishMedia {
  path: string
  alt: string
}

export interface NativePublishContent {
  v: 1
  /** The approving person's host id (Clerk user id). Always the authenticated user, never taken from a client. */
  tenantId: string
  /** The Postmill organization (from the server session). */
  organizationId: string
  provider: NativePublishProvider
  /** The connected account (Postmill Integration.id). */
  integrationId: string
  postId: string
  /** The post body exactly as Postmill stores it (HTML from the composer). */
  content: string
  media: NativePublishMedia[]
  /** The post's settings as canonical JSON text. */
  settings: string
}

/** Shown to the person, never hashed (a rename of the account must not matter). */
export interface NativePublishDisplay {
  accountName?: string
  accountHandle?: string
}

export interface NativePublishApproval {
  postId: string
  provider: NativePublishProvider
  integrationId: string
  organizationId: string
  platforms: NativePublishProvider[]
  contentHash: string
  approvedBy: string
  approvedAt: string
  expiresAt: string
  action: typeof NATIVE_APPROVAL_ACTION
  signature?: string
}

export interface NativePublishSummary {
  postId: string
  provider: NativePublishProvider
  providerLabel: string
  integrationId: string
  accountName?: string
  accountHandle?: string
  /** Plain text of the post, for the dialog. */
  text: string
  media: NativePublishMedia[]
  contentHash: string
}

export type BuildNativeContentResult =
  | { ok: true; content: NativePublishContent; contentHash: string; summary: NativePublishSummary }
  | { ok: false; code: 'scheduled_publish_refused' | 'content_invalid'; message: string; issues: string[] }

const mediaLimitOf = (provider: unknown): number =>
  isNativePublishProvider(provider) ? MAX_NATIVE_MEDIA_BY_PROVIDER[provider] : isMuapiPublishProvider(provider) ? MUAPI_MAX_MEDIA : MAX_NATIVE_MEDIA

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Same rule as isHumanPrincipal in muapi/src/spend.ts (test/nativeContent.test.ts fails if they differ). */
const AUTOMATED_PRINCIPAL = /^(system|agent|mcp|sdk|cron|scheduler|calendar|autopost|auto|bot|service|postmill|webhook|automation|unknown|anonymous)([:/_.-]|$)/i
export const isHumanApprover = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0 && !AUTOMATED_PRINCIPAL.test(v.trim())

const SCHEDULE_KEY = /schedul|publish(at|date|time|on)|post(at|date)|send(at)|run(at)|calendar|autopost|autopublish|recurr|cron|interval/i
/** Paths of any schedule / calendar / automation field that carries a value. */
export function findNativeScheduleMarkers(value: unknown, path = '$', depth = 0): string[] {
  if (depth > 4 || value === null || typeof value !== 'object') return []
  const found: string[] = []
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    const p = `${path}.${k}`
    const set = v !== undefined && v !== null && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0)
    if (SCHEDULE_KEY.test(k.replace(/[^a-zA-Z]/g, '')) && set) found.push(p)
    else if (v && typeof v === 'object') found.push(...findNativeScheduleMarkers(v, p, depth + 1))
  }
  return found
}

const httpsUrl = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length === 0 || v.length > 2000) return false
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

/** The hash both sides compute. */
export const computeNativeContentHash = (content: NativePublishContent): string => hashOf(content)

/** Settings as canonical JSON text: sorted keys, so the same settings hash the same wherever they were serialized. */
export function canonicalSettings(raw: unknown): string | null {
  let value: unknown = raw
  if (typeof raw === 'string') {
    if (raw.trim() === '') value = {}
    else {
      try {
        value = JSON.parse(raw)
      } catch {
        return null
      }
    }
  }
  if (value === null || value === undefined) value = {}
  if (!isObj(value)) return null
  try {
    const text = JSON.stringify(sortKeys(value))
    return text.length <= 4000 ? text : null
  } catch {
    return null
  }
}
const sortKeys = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(sortKeys) : isObj(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v

/** Plain text of the composer's HTML, for the dialog only (what Postmill sends to the provider is computed server side). */
export function plainTextOf(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, '\n')
    .replace(/<\/\s*(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Whitelist-build the content from a raw object. `tenantId` is ALWAYS the authenticated person (the argument), whatever the raw
 * object says. Used by the host dialog (to show and hash), the host approval endpoint (to sign) and the Postmill server (to verify).
 */
export function buildNativePublishContent(raw: unknown, tenantId: string, display: NativePublishDisplay = {}): BuildNativeContentResult {
  const fail = (issues: string[], code: 'scheduled_publish_refused' | 'content_invalid' = 'content_invalid'): BuildNativeContentResult => ({
    ok: false,
    code,
    message:
      code === 'scheduled_publish_refused'
        ? 'Scheduled, calendar or automatic publishing is not allowed. Remove the schedule fields and use Publish Now.'
        : `The post is not valid: ${issues[0]}`,
    issues,
  })
  if (!isObj(raw)) return fail(['The post must be an object.'])
  // `settings` normally arrives as JSON TEXT (that is how Postmill stores it), so look inside it too.
  const parsedSettings = canonicalSettings(raw.settings)
  const markers = [...findNativeScheduleMarkers(raw), ...(parsedSettings ? findNativeScheduleMarkers(JSON.parse(parsedSettings), '$.settings') : [])]
  if (markers.length) return fail(markers, 'scheduled_publish_refused')
  const issues: string[] = []
  if (!isHumanApprover(tenantId)) issues.push('The approving person is not a signed-in user.')

  const provider = raw.provider
  if (!isApprovablePublishProvider(provider)) issues.push('provider must be an enabled native provider or a MuAPI channel.')
  const id = (k: string): string => {
    const v = raw[k]
    if (typeof v !== 'string' || !ID.test(v)) {
      issues.push(`${k} must be 1-120 characters of letters, digits and _ . : -`)
      return ''
    }
    return v
  }
  const organizationId = id('organizationId')
  const integrationId = id('integrationId')
  const postId = id('postId')

  const content = typeof raw.content === 'string' ? raw.content : (issues.push('content must be text.'), '')
  if (content.length > MAX_NATIVE_TEXT) issues.push(`content is longer than ${MAX_NATIVE_TEXT} characters.`)

  const media: NativePublishMedia[] = []
  if (raw.media !== undefined && raw.media !== null) {
    if (!Array.isArray(raw.media)) issues.push('media must be a list.')
    else if (raw.media.length > mediaLimitOf(provider)) {
      issues.push(`media has more than ${mediaLimitOf(provider)} items.`)
    }
    else {
      for (const [i, m] of raw.media.entries()) {
        const path = isObj(m) ? m.path : undefined
        const alt = isObj(m) && m.alt !== undefined && m.alt !== null ? m.alt : ''
        if (!httpsUrl(path)) issues.push(`media[${i}].path must be a public https link.`)
        else if (typeof alt !== 'string' || alt.length > 2000) issues.push(`media[${i}].alt must be text of at most 2000 characters.`)
        else media.push({ path, alt })
      }
    }
  }
  const settings = canonicalSettings(raw.settings)
  if (settings === null) issues.push('settings must be a JSON object of at most 4000 characters.')
  if (!content.trim() && media.length === 0) issues.push('The post has no text and no media.')
  if (issues.length || !isApprovablePublishProvider(provider) || settings === null) return fail(issues.length ? issues : ['The post is not valid.'])

  const built: NativePublishContent = { v: 1, tenantId, organizationId, provider, integrationId, postId, content, media, settings }
  let contentHash: string
  try {
    contentHash = computeNativeContentHash(built)
  } catch (e) {
    return fail([`The post cannot be hashed: ${e instanceof Error ? e.message : 'invalid value'}.`])
  }
  return {
    ok: true,
    content: built,
    contentHash,
    summary: {
      postId,
      provider,
      providerLabel: APPROVABLE_PUBLISH_PROVIDERS[provider],
      integrationId,
      accountName: typeof display.accountName === 'string' ? display.accountName.slice(0, 200) : undefined,
      accountHandle: typeof display.accountHandle === 'string' ? display.accountHandle.slice(0, 200) : undefined,
      text: plainTextOf(content),
      media,
      contentHash,
    },
  }
}
