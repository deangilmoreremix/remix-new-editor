/**
 * PORT-FIX-03 (patch 0080): which ENABLED native providers can list the posts an account already published, and the limits of one request.
 *
 * Pure data and pure functions, NO imports and no environment access, so the very same file is carried verbatim into the Postmill backend
 * (libraries/nestjs-libraries/src/smartvideo/providerImport.ts, created by patch 0080) and lives in the SmartVideo host
 * (services/postmill/muapi/src/providerImport.ts). `muapi/test/providerImport.test.ts` reads the vendored upstream adapters and fails if a
 * flag is true where no adapter has `listPublishedPosts` (or false where one has it), and `muapi/test/nativePublishPatch.test.ts` fails if
 * the two copies drift. It is a sibling of `providerActions.ts` (patch 0070) and uses the same one-row-per-enabled-provider shape; the
 * action table itself is NOT edited (its byte-for-byte carry from the host is asserted by tests).
 *
 * A flag is TRUE only where the upstream adapter, or the shared family base it extends, really implements `listPublishedPosts`:
 *   bluesky                                             bluesky/src/v1/social.adapter.ts
 *   mastodon, gotosocial, akkoma, friendica             kernel/src/domains/social-families/mastodon-base.ts
 * Misskey/Sharkey (misskey-base), Pixelfed, Telegram, WordPress, Matrix, Discourse, DEV, Hashnode, Medium and LINE have no such method.
 * Threads and X do (upstream), but they are not enabled native providers, and a MuAPI platform never gets an import: absent from the table
 * means "no".
 *
 * This table does NOT open anything by itself. The import is a customer-clicked, read-only listing of the customer's own account plus an
 * explicit "Import selected"; nothing here is reachable from a timer, workflow, queue or agent tool.
 */

export const PROVIDER_IMPORT_CAPABILITIES: Readonly<Record<string, boolean>> = Object.freeze({
  bluesky: true,
  mastodon: true,
  gotosocial: true,
  akkoma: true,
  friendica: true,
  telegram: false,
  misskey: false,
  sharkey: false,
  pixelfed: false,
  wordpress: false,
  matrix: false,
  discourse: false,
  devto: false,
  hashnode: false,
  medium: false,
  line: false,
})

/** True only for an enabled native provider whose adapter lists published posts. Unknown ids, prototype keys and MuAPI ids are false. */
export const providerSupportsImport = (providerId: unknown): boolean =>
  typeof providerId === 'string' && Object.prototype.hasOwnProperty.call(PROVIDER_IMPORT_CAPABILITIES, providerId) && PROVIDER_IMPORT_CAPABILITIES[providerId] === true

/** Ids of the providers that support an import, in table order. */
export const providersSupportingImport = (): readonly string[] => Object.keys(PROVIDER_IMPORT_CAPABILITIES).filter((id) => PROVIDER_IMPORT_CAPABILITIES[id])

/**
 * Upstream enqueues `post/import-published` when a channel is connected (integration.service.ts) and imports the last 30 days without being
 * asked. SmartSocial never does: the function stays closed in the publish gate and the enqueue is skipped while this is false. The only
 * import is the customer-clicked preview + "Import selected". A spec fails if this is ever true.
 */
export const IMPORT_ON_CONNECT_ENABLED = false as boolean

// ---- limits of one request ---------------------------------------------------------------------------------------------------------

export const IMPORT_DEFAULT_WINDOW_DAYS = 30
export const IMPORT_MAX_WINDOW_DAYS = 365
export const IMPORT_DEFAULT_LIMIT = 50
/** The adapters take `limit` and a `since` date only (no cursor, no `until`), so one request is the newest `limit` posts since `from`. */
export const IMPORT_MAX_LIMIT = 50
export const IMPORT_MAX_SELECTED = 50

const DAY_MS = 24 * 3600 * 1000

export type ImportWindow = { from: Date; to: Date; limit: number }
export type ImportWindowResult = { ok: true; window: ImportWindow } | { ok: false; code: 'window_invalid' | 'window_too_long' | 'window_future' | 'limit_invalid'; message: string }

/** undefined for "not given", null for "given but not a date", else the date. */
const parseDate = (v: unknown): Date | null | undefined => {
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string' && typeof v !== 'number') return null
  const d = new Date(v)
  return Number.isNaN(d.getTime()) ? null : d
}

/**
 * Validate and complete `{ from, to, limit }`. Defaults: to = now, from = to - 30 days, limit 50. `from` must be before `to`, `to` may not
 * be in the future (a small clock skew is tolerated), the window may not exceed 365 days and the limit is an integer from 1 to 50.
 */
export const resolveImportWindow = (input: { from?: unknown; to?: unknown; limit?: unknown } | null | undefined, now: Date = new Date()): ImportWindowResult => {
  const rawFrom = parseDate(input?.from)
  const rawTo = parseDate(input?.to)
  if (rawFrom === null) return { ok: false, code: 'window_invalid', message: 'from is not a valid date.' }
  if (rawTo === null) return { ok: false, code: 'window_invalid', message: 'to is not a valid date.' }
  const limitRaw = input?.limit
  let limit = IMPORT_DEFAULT_LIMIT
  if (limitRaw !== undefined && limitRaw !== null && limitRaw !== '') {
    if (typeof limitRaw !== 'number' || !Number.isInteger(limitRaw) || limitRaw < 1 || limitRaw > IMPORT_MAX_LIMIT) {
      return { ok: false, code: 'limit_invalid', message: `limit must be a whole number from 1 to ${IMPORT_MAX_LIMIT}.` }
    }
    limit = limitRaw
  }
  const to = rawTo ?? now
  if (to.getTime() > now.getTime() + 5 * 60 * 1000) return { ok: false, code: 'window_future', message: 'to cannot be in the future.' }
  const from = rawFrom ?? new Date(to.getTime() - IMPORT_DEFAULT_WINDOW_DAYS * DAY_MS)
  if (from.getTime() >= to.getTime()) return { ok: false, code: 'window_invalid', message: 'from must be before to.' }
  if (to.getTime() - from.getTime() > IMPORT_MAX_WINDOW_DAYS * DAY_MS) return { ok: false, code: 'window_too_long', message: `The date range cannot be longer than ${IMPORT_MAX_WINDOW_DAYS} days.` }
  return { ok: true, window: { from, to, limit } }
}

/** `#tags` found in a post text, lower-cased once, in order of first appearance, at most 30. */
export const hashtagsOf = (text: unknown): string[] => {
  if (typeof text !== 'string') return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const m of text.matchAll(/(?:^|[^\p{L}\p{N}_&/#])#([\p{L}\p{N}_]{1,100})/gu)) {
    const tag = m[1].toLowerCase()
    if (/^\d+$/.test(tag) || seen.has(tag)) continue
    seen.add(tag)
    out.push(tag)
    if (out.length >= 30) break
  }
  return out
}
