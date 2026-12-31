/**
 * PORT-FIX-02 (patch 0070): what each ENABLED native provider can do beyond "publish", and which remote ids it accepts.
 *
 * Pure data and pure functions, NO imports and no environment access, so the very same file is carried verbatim into the Postmill backend
 * (libraries/nestjs-libraries/src/smartvideo/providerActions.ts, created by patch 0070) and lives in the SmartVideo host
 * (services/postmill/muapi/src/providerActions.ts). `muapi/test/nativePublishPatch.test.ts` fails if the two copies drift, and
 * `muapi/test/providerActions.test.ts` reads the vendored upstream adapters and fails if a flag is true where the adapter has no such
 * method (or false where it has one).
 *
 * A flag is TRUE only where the upstream adapter (`libraries/providers/<id>/src/v1/social.adapter.ts`, or the shared family base it
 * extends) really implements the method:
 *   reply         `replyToComment`   answer an inbound comment
 *   like          `likeComment`      like / unlike an inbound comment
 *   delete        `deletePost`       remove the REMOTE copy of a published post
 *   thread        `comment`          publish the follow-up items of a thread (Postmill publishes item 1 with `post`, the rest with `comment`)
 *   firstComment  `comment`          publish the first comment under a published post (the same method, one item)
 * `thread` and `firstComment` are the same upstream method; the table keeps both so a later provider that separates them needs no new shape.
 *
 * This table does NOT open anything. Every outward call of these providers still sits behind the server-verified approval gate; an action
 * becomes usable only when a later change wires it to a host-signed action approval AND the table says the provider has it.
 */

export type NativeActionName = 'reply' | 'like' | 'delete' | 'thread' | 'firstComment'
export const NATIVE_ACTION_NAMES: readonly NativeActionName[] = Object.freeze(['reply', 'like', 'delete', 'thread', 'firstComment'] as const)

export interface ProviderActionCapability {
  readonly reply: boolean
  readonly like: boolean
  readonly delete: boolean
  readonly thread: boolean
  readonly firstComment: boolean
}

const A = (reply: boolean, like: boolean, del: boolean, thread: boolean, firstComment: boolean): ProviderActionCapability =>
  Object.freeze({ reply, like, delete: del, thread, firstComment })

const NONE = A(false, false, false, false, false)

/** Mastodon API family base (`social-families/mastodon-base.ts`): replyToComment, likeComment, deletePost, comment. */
const MASTODON_API = A(true, true, true, true, true)
/** Misskey family base (`social-families/misskey-base.ts`): replyToComment, deletePost, comment; there is no like method. */
const MISSKEY_API = A(true, false, true, true, true)

/**
 * One row per enabled native provider (the 16 `enabled` rows of providerClassification.ts; a spec requires the two key sets to be equal).
 * Evidence: the adapter methods named in each comment, read from the vendored upstream v2.0.0 sources.
 */
export const PROVIDER_ACTION_CAPABILITIES: Readonly<Record<string, ProviderActionCapability>> = Object.freeze({
  // bluesky/social.adapter.ts: deletePost, comment, replyToComment, likeComment.
  bluesky: A(true, true, true, true, true),
  // telegram/social.adapter.ts: deletePost, comment, replyToComment. No likeComment (Bot API has no like on a message).
  telegram: A(true, false, true, true, true),
  mastodon: MASTODON_API,
  gotosocial: MASTODON_API,
  akkoma: MASTODON_API,
  friendica: MASTODON_API,
  misskey: MISSKEY_API,
  sharkey: MISSKEY_API,
  // pixelfed/social.adapter.ts: deletePost, comment. No replyToComment, no likeComment.
  pixelfed: A(false, false, true, true, true),
  // wordpress/social.adapter.ts: replyToComment, deletePost (a post, or a comment when parentReleaseId is set). No comment() method.
  wordpress: A(true, false, true, false, false),
  // matrix/social.adapter.ts: post only.
  matrix: NONE,
  // discourse/social.adapter.ts: comment (a reply inside the topic created by post). No replyToComment, likeComment or deletePost.
  discourse: A(false, false, false, true, true),
  // devto/social.adapter.ts: post and fetchComments only (no write route for comments, likes or deletes).
  devto: NONE,
  // hashnode/social.adapter.ts: replyToComment (addReply mutation) and post. No deletePost, likeComment or comment().
  hashnode: A(true, false, false, false, false),
  // medium/social.adapter.ts: post only.
  medium: NONE,
  // line/social.adapter.ts: post (broadcast) only.
  line: NONE,
})

const NO_ACTIONS = NONE

/** The action flags of one provider id. Unknown ids (and prototype keys) have none. */
export const actionCapabilitiesOf = (providerId: unknown): ProviderActionCapability =>
  typeof providerId === 'string' && Object.prototype.hasOwnProperty.call(PROVIDER_ACTION_CAPABILITIES, providerId) ? PROVIDER_ACTION_CAPABILITIES[providerId] : NO_ACTIONS

export const providerSupportsAction = (providerId: unknown, action: NativeActionName): boolean => actionCapabilitiesOf(providerId)[action] === true

/**
 * Add the `actions` flags to a capability view (describeProviderCapability / describeMuapiChannel output) without editing the table file.
 * `null` stays `null`. A MuAPI planning row has no actions.
 */
export const withActionCapabilities = <T extends { id: string } | null | undefined>(view: T): T extends { id: string } ? T & { actions: ProviderActionCapability } : T =>
  (view ? { ...view, actions: actionCapabilitiesOf(view.id) } : view) as never

/** Ids of the providers that support an action, in table order. */
export const providersSupporting = (action: NativeActionName): readonly string[] =>
  Object.keys(PROVIDER_ACTION_CAPABILITIES).filter((id) => PROVIDER_ACTION_CAPABILITIES[id][action])

// ---- remote target id validators -------------------------------------------------------------------------------------------------
//
// A remote id comes back from a provider (a comment listing, a stored release id) and ends up in a URL path, a GraphQL variable or a
// request body. It is validated per provider and per kind of target BEFORE an approval is signed or verified, so the approval can only name
// an id of the shape that provider really issues. Every pattern is fully anchored, has a length cap and allows no `/`, `?`, `#`, `%`,
// whitespace or `..`, so an id cannot change the request path.
//   comment  the id of an inbound comment (reply, like)
//   post     the id of a PUBLISHED post on the network (remote delete); Telegram may hold several message ids joined by `,` (a media group)

export type NativeTargetKind = 'comment' | 'post'

const AT_URI = /^at:\/\/(did:(?:plc:[a-z2-7]{24}|web:[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?))\/app\.bsky\.feed\.post\/([A-Za-z0-9._~:-]{1,512})$/
const isAtUri = (v: string): boolean => {
  if (v.length > 700) return false
  const m = AT_URI.exec(v)
  return !!m && m[2] !== '.' && m[2] !== '..'
}

const POSITIVE_INT = (max: number) => new RegExp(`^[1-9][0-9]{0,${max - 1}}$`)
const NUMERIC_30 = POSITIVE_INT(30) // Mastodon snowflake (about 18 digits today)
const NUMERIC_20 = POSITIVE_INT(20) // Friendica, Pixelfed
const NUMERIC_15 = POSITIVE_INT(15) // Telegram message id (the previous Telegram-only check allowed 15 digits)
const NUMERIC_12 = POSITIVE_INT(12) // WordPress post / comment id, Discourse post id
const ULID_26 = /^[0-9A-HJKMNP-TV-Z]{26}$/ // GoToSocial
const FLAKE_ID = /^[0-9A-Za-z]{1,64}$/ // Akkoma (Pleroma FlakeId, base 62; older rows are integers)
const MISSKEY_ID = /^[0-9A-Za-z]{8,32}$/ // aid / aidx / meid / objectid / ulid
const OBJECT_ID_24 = /^[0-9a-f]{24}$/ // Hashnode (MongoDB ObjectId)
const TELEGRAM_POST = /^[1-9][0-9]{0,14}(?:,[1-9][0-9]{0,14}){0,9}$/

type Validator = (id: string) => boolean
const re = (r: RegExp): Validator => (id) => r.test(id)

const TARGET_VALIDATORS: Readonly<Record<string, Partial<Record<NativeTargetKind, Validator>>>> = Object.freeze({
  bluesky: { comment: isAtUri, post: isAtUri },
  telegram: { comment: re(NUMERIC_15), post: re(TELEGRAM_POST) },
  mastodon: { comment: re(NUMERIC_30), post: re(NUMERIC_30) },
  gotosocial: { comment: re(ULID_26), post: re(ULID_26) },
  akkoma: { comment: re(FLAKE_ID), post: re(FLAKE_ID) },
  friendica: { comment: re(NUMERIC_20), post: re(NUMERIC_20) },
  misskey: { comment: re(MISSKEY_ID), post: re(MISSKEY_ID) },
  sharkey: { comment: re(MISSKEY_ID), post: re(MISSKEY_ID) },
  pixelfed: { post: re(NUMERIC_20) },
  wordpress: { comment: re(NUMERIC_12), post: re(NUMERIC_12) },
  hashnode: { comment: re(OBJECT_ID_24) },
})

/** Which kind of remote id each approvable action names. A thread names a LOCAL post (validated by the approval content builder). */
export const ACTION_TARGET_KIND: Readonly<Record<'reply' | 'like' | 'delete', NativeTargetKind>> = Object.freeze({ reply: 'comment', like: 'comment', delete: 'post' })

/** True only for a string of the shape this provider issues for this kind of target. Unknown providers and kinds are never valid. */
export const isValidTargetId = (providerId: unknown, kind: NativeTargetKind, id: unknown): id is string => {
  if (typeof providerId !== 'string' || typeof id !== 'string' || id.length === 0 || id.length > 700) return false
  if (!Object.prototype.hasOwnProperty.call(TARGET_VALIDATORS, providerId)) return false
  const v = TARGET_VALIDATORS[providerId][kind]
  return v ? v(id) : false
}
