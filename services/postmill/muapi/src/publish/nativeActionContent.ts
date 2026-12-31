/**
 * PORT-FIX-02 (patch 0070): the content an ACTION approval covers, for the four actions that are not "publish": `reply`, `like`, `delete`
 * and `thread`. Pure and dependency-free except for the shared helpers; carried VERBATIM into the Postmill backend by patch 0070
 * (libraries/nestjs-libraries/src/smartvideo/publish/nativeActionContent.ts) next to nativeContent.ts, so the host that shows the person the
 * action, the host endpoint that signs it and the Postmill server that performs it all compute the SAME content hash.
 * `test/nativePublishPatch.test.ts` fails if the copy drifts from this file.
 *
 * Every action is bound to: the approving person (tenantId), the organization, the provider, the connected account (integrationId), the
 * local post, the REMOTE target id (comment id for reply / like, remote post id for delete, the head post for a thread) and the exact
 * content (reply text, like or unlike, every item of a thread in order). Any of them changing changes the hash.
 *
 * Nothing here can publish, schedule or call a provider; a schedule / calendar / automation field refuses, as for publish.
 */
import { hashOf } from '../hash'
import { ACTION_TARGET_KIND, isValidTargetId, providerSupportsAction } from '../providerActions'
import { PROVIDER_CLASSIFICATION } from '../providerClassification'
import { MAX_NATIVE_MEDIA_BY_PROVIDER, MAX_NATIVE_TEXT, NATIVE_APPROVAL_DEFAULT_TTL_MS, NATIVE_APPROVAL_MAX_TTL_MS, canonicalSettings, findNativeScheduleMarkers, isHumanApprover, isNativePublishProvider, NATIVE_PUBLISH_PROVIDERS, plainTextOf } from './nativeContent'

/** The four approvable actions besides publish. */
export const NATIVE_ACTION_KINDS = ['reply', 'like', 'delete', 'thread'] as const
export type NativeActionKind = (typeof NATIVE_ACTION_KINDS)[number]
export const isNativeActionKind = (v: unknown): v is NativeActionKind => typeof v === 'string' && (NATIVE_ACTION_KINDS as readonly string[]).includes(v)

/**
 * `action` of each approval document. None of them equals `publish_now` (MuAPI) or `publish_now_native` (native publish), so no approval
 * of one kind can be read as another, and the signing domain differs as well (see the action approval verifier).
 */
export const NATIVE_ACTION_APPROVAL_ACTIONS: Readonly<Record<NativeActionKind, string>> = Object.freeze({
  reply: 'reply_native',
  like: 'like_native',
  delete: 'delete_native',
  thread: 'thread_native',
})
/**
 * The signing "kind" (domain label) of an action approval: a publish approval signs under `publish`, each action under its own label, so a
 * signature made for one can never verify for another. Defined here (no Node imports) so the host signer can name it without importing the
 * Node-only verifier.
 */
export const nativeActionSigningKind = (kind: NativeActionKind): `native-action:${NativeActionKind}` => `native-action:${kind}`

export const NATIVE_ACTION_DEFAULT_TTL_MS = NATIVE_APPROVAL_DEFAULT_TTL_MS
export const NATIVE_ACTION_MAX_TTL_MS = NATIVE_APPROVAL_MAX_TTL_MS

/** Items of one thread (head post included). A thread of one item is a plain publish. */
export const MIN_THREAD_ITEMS = 2
export const MAX_THREAD_ITEMS = 25
export const MAX_THREAD_TOTAL_CHARS = 100_000
export const MAX_REPLY_TEXT = 20_000

const ID = /^[A-Za-z0-9_.:-]{1,120}$/
// Text sent to a network: no NUL or other control characters except tab, line feed and carriage return.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/

export interface NativeThreadItemMedia {
  path: string
  alt: string
}

export interface NativeThreadItem {
  /** The Postmill post row id of this item. */
  id: string
  /** The item's body exactly as Postmill stores it. */
  content: string
  media: NativeThreadItemMedia[]
  /** The item's settings as canonical JSON text. */
  settings: string
}

interface ContentBase {
  v: 1
  /** The approving person's host id (Clerk user id). Always the authenticated user, never taken from a client. */
  tenantId: string
  organizationId: string
  provider: string
  /** The connected account (Postmill Integration.id). */
  integrationId: string
  /** The local Postmill post this action belongs to (for a thread: the head post). */
  postId: string
}
export interface NativeReplyContent extends ContentBase {
  kind: 'reply'
  /** The inbound comment being answered (remote id, validated per provider). */
  targetId: string
  /** The exact reply text. */
  text: string
  settings: string
}
export interface NativeLikeContent extends ContentBase {
  kind: 'like'
  targetId: string
  /** true = like, false = remove the like. */
  like: boolean
  settings: string
}
export interface NativeDeleteContent extends ContentBase {
  kind: 'delete'
  /** The published post on the network (remote id, validated per provider). */
  targetId: string
  settings: string
}
export interface NativeThreadContent extends ContentBase {
  kind: 'thread'
  /** Equal to `postId`: the head post of the thread. */
  targetId: string
  /** Every item in publishing order, head first. The hash covers all of them, in this order. */
  items: NativeThreadItem[]
}
export type NativeActionContent = NativeReplyContent | NativeLikeContent | NativeDeleteContent | NativeThreadContent

export interface NativeActionApproval {
  action: string
  provider: string
  integrationId: string
  organizationId: string
  postId: string
  targetId: string
  contentHash: string
  approvedBy: string
  approvedAt: string
  expiresAt: string
  /** Thread only: how many items the approval covers (the server's own count must equal it). */
  itemCount?: number
  signature?: string
}

export interface NativeActionDisplay {
  accountName?: string
  accountHandle?: string
}

export interface NativeActionSummary {
  kind: NativeActionKind
  provider: string
  providerLabel: string
  integrationId: string
  accountName?: string
  accountHandle?: string
  postId: string
  targetId: string
  /** Reply text, or the plain text of every thread item joined for the dialog. */
  text: string
  like?: boolean
  itemCount?: number
  items?: Array<{ id: string; text: string; media: NativeThreadItemMedia[] }>
  contentHash: string
}

export type BuildNativeActionResult =
  | { ok: true; content: NativeActionContent; contentHash: string; summary: NativeActionSummary }
  | { ok: false; code: 'scheduled_publish_refused' | 'content_invalid' | 'action_unsupported'; message: string; issues: string[] }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

const httpsUrl = (v: unknown): v is string => {
  if (typeof v !== 'string' || v.length === 0 || v.length > 2000) return false
  try {
    const u = new URL(v)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}
const codePoints = (s: string): number => Array.from(s).length

/** The hash both sides compute. */
export const computeNativeActionContentHash = (content: NativeActionContent): string => hashOf(content)

const LABEL = (provider: string): string => NATIVE_PUBLISH_PROVIDERS[provider] ?? provider
const textLimitOf = (provider: string): number => {
  const entry = PROVIDER_CLASSIFICATION.find((e) => e.id === provider)
  return Math.min(MAX_REPLY_TEXT, entry?.maxLength ?? MAX_REPLY_TEXT)
}

/**
 * Whitelist-build the content of one action from a raw object. `tenantId` is ALWAYS the authenticated person (the argument), whatever the
 * raw object says. The provider must be an enabled native provider that HAS this action in providerActions.ts (an unsupported action is
 * `action_unsupported`, never a signed approval), and every id must have the shape that provider issues.
 */
export function buildNativeActionContent(kind: NativeActionKind, raw: unknown, tenantId: string, display: NativeActionDisplay = {}): BuildNativeActionResult {
  const fail = (issues: string[], code: 'scheduled_publish_refused' | 'content_invalid' | 'action_unsupported' = 'content_invalid'): BuildNativeActionResult => ({
    ok: false,
    code,
    message:
      code === 'scheduled_publish_refused'
        ? 'Scheduled, calendar or automatic actions are not allowed. Remove the schedule fields and confirm the action now.'
        : code === 'action_unsupported'
          ? issues[0]
          : `The ${kind} is not valid: ${issues[0]}`,
    issues,
  })
  if (!isNativeActionKind(kind)) return fail(['Unknown action.'])
  if (!isObj(raw)) return fail(['The request must be an object.'])

  const rawSettings = canonicalSettings(raw.settings)
  const markers = [
    ...findNativeScheduleMarkers(raw),
    ...(rawSettings ? findNativeScheduleMarkers(JSON.parse(rawSettings), '$.settings') : []),
    ...(kind === 'thread' && Array.isArray(raw.items)
      ? raw.items.flatMap((it, i) => (isObj(it) ? [...findNativeScheduleMarkers(it, `$.items[${i}]`), ...(canonicalSettings(it.settings) ? findNativeScheduleMarkers(JSON.parse(canonicalSettings(it.settings) as string), `$.items[${i}].settings`) : [])] : []))
      : []),
  ]
  if (markers.length) return fail(markers, 'scheduled_publish_refused')

  const issues: string[] = []
  if (!isHumanApprover(tenantId)) issues.push('The approving person is not a signed-in user.')

  const provider = raw.provider
  if (!isNativePublishProvider(provider)) {
    return fail(['provider must be an enabled native provider.', ...issues])
  }
  if (!providerSupportsAction(provider, kind)) {
    return fail([`${LABEL(provider)} does not support ${kind === 'thread' ? 'threads' : kind === 'reply' ? 'replies' : kind === 'like' ? 'likes' : 'remote delete'} here.`], 'action_unsupported')
  }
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
  const settings = rawSettings
  if (settings === null) issues.push('settings must be a JSON object of at most 4000 characters.')

  const base = { v: 1 as const, tenantId, organizationId, provider, integrationId, postId }
  let content: NativeActionContent | null = null
  let summaryText = ''
  let summaryExtra: Partial<NativeActionSummary> = {}

  if (kind === 'thread') {
    // A thread has no remote target yet: its target is the head post, and the items are what is hashed.
    if (typeof raw.targetId === 'string' && raw.targetId !== postId) issues.push('targetId of a thread must be the head post id.')
    if (!Array.isArray(raw.items)) issues.push('items must be a list.')
    else if (raw.items.length < MIN_THREAD_ITEMS || raw.items.length > MAX_THREAD_ITEMS) {
      issues.push(`A thread has ${MIN_THREAD_ITEMS} to ${MAX_THREAD_ITEMS} items (got ${raw.items.length}).`)
    } else {
      const items: NativeThreadItem[] = []
      const seen = new Set<string>()
      let total = 0
      const mediaLimit = MAX_NATIVE_MEDIA_BY_PROVIDER[provider] ?? 0
      for (const [i, it] of raw.items.entries()) {
        if (!isObj(it)) {
          issues.push(`items[${i}] must be an object.`)
          continue
        }
        const itemId = it.id
        if (typeof itemId !== 'string' || !ID.test(itemId)) issues.push(`items[${i}].id must be 1-120 characters of letters, digits and _ . : -`)
        else if (seen.has(itemId)) issues.push(`items[${i}].id repeats an earlier item.`)
        else seen.add(itemId)
        const body = typeof it.content === 'string' ? it.content : (issues.push(`items[${i}].content must be text.`), '')
        if (body.length > MAX_NATIVE_TEXT) issues.push(`items[${i}].content is longer than ${MAX_NATIVE_TEXT} characters.`)
        total += body.length
        const media: NativeThreadItemMedia[] = []
        if (it.media !== undefined && it.media !== null) {
          if (!Array.isArray(it.media)) issues.push(`items[${i}].media must be a list.`)
          else if (it.media.length > mediaLimit) issues.push(`items[${i}].media has more than ${mediaLimit} items.`)
          else {
            for (const [j, m] of it.media.entries()) {
              const path = isObj(m) ? m.path : undefined
              const alt = isObj(m) && m.alt !== undefined && m.alt !== null ? m.alt : ''
              if (!httpsUrl(path)) issues.push(`items[${i}].media[${j}].path must be a public https link.`)
              else if (typeof alt !== 'string' || alt.length > 2000) issues.push(`items[${i}].media[${j}].alt must be text of at most 2000 characters.`)
              else media.push({ path, alt })
            }
          }
        }
        const itemSettings = canonicalSettings(it.settings)
        if (itemSettings === null) issues.push(`items[${i}].settings must be a JSON object of at most 4000 characters.`)
        if (!body.trim() && media.length === 0) issues.push(`items[${i}] has no text and no media.`)
        items.push({ id: typeof itemId === 'string' ? itemId : '', content: body, media, settings: itemSettings ?? '' })
      }
      if (total > MAX_THREAD_TOTAL_CHARS) issues.push(`The thread is longer than ${MAX_THREAD_TOTAL_CHARS} characters in total.`)
      if (!issues.length && items[0]?.id !== postId) issues.push('items[0].id must be the head post id (postId).')
      if (!issues.length) {
        content = { ...base, kind: 'thread', targetId: postId, items }
        summaryText = items.map((i) => plainTextOf(i.content)).join('\n\n')
        summaryExtra = { itemCount: items.length, items: items.map((i) => ({ id: i.id, text: plainTextOf(i.content), media: i.media })) }
      }
    }
  } else {
    const targetKind = ACTION_TARGET_KIND[kind]
    const targetId = raw.targetId
    if (!isValidTargetId(provider, targetKind, targetId)) {
      issues.push(`targetId is not a valid ${LABEL(provider)} ${targetKind === 'comment' ? 'comment' : 'post'} id.`)
    }
    if (kind === 'reply') {
      const text = typeof raw.text === 'string' ? raw.text : (issues.push('text must be text.'), '')
      if (!text.trim()) issues.push('The reply is empty.')
      if (CONTROL.test(text)) issues.push('The reply contains control characters.')
      const limit = textLimitOf(provider)
      if (codePoints(text) > limit) issues.push(`The reply is longer than ${limit} characters.`)
      if (!issues.length) {
        content = { ...base, kind: 'reply', targetId: targetId as string, text, settings: settings as string }
        summaryText = text
      }
    } else if (kind === 'like') {
      if (typeof raw.like !== 'boolean') issues.push('like must be true (like) or false (remove the like).')
      if (!issues.length) {
        content = { ...base, kind: 'like', targetId: targetId as string, like: raw.like as boolean, settings: settings as string }
        summaryExtra = { like: raw.like as boolean }
      }
    } else if (!issues.length) {
      content = { ...base, kind: 'delete', targetId: targetId as string, settings: settings as string }
    }
  }

  if (issues.length || !content) return fail(issues.length ? issues : ['The request is not valid.'])
  let contentHash: string
  try {
    contentHash = computeNativeActionContentHash(content)
  } catch (e) {
    return fail([`The request cannot be hashed: ${e instanceof Error ? e.message : 'invalid value'}.`])
  }
  return {
    ok: true,
    content,
    contentHash,
    summary: {
      kind,
      provider,
      providerLabel: LABEL(provider),
      integrationId,
      accountName: typeof display.accountName === 'string' ? display.accountName.slice(0, 200) : undefined,
      accountHandle: typeof display.accountHandle === 'string' ? display.accountHandle.slice(0, 200) : undefined,
      postId,
      targetId: content.targetId,
      text: summaryText,
      ...summaryExtra,
      contentHash,
    },
  }
}
