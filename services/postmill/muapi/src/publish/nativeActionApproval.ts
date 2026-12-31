/**
 * PORT-FIX-02 (patch 0070): server-side check of a host-signed native ACTION approval (reply, like, delete, thread). Node only
 * (node:crypto). Carried VERBATIM into the Postmill backend by patch 0070
 * (libraries/nestjs-libraries/src/smartvideo/publish/nativeActionApproval.ts) next to nativeApproval.ts and nativeActionContent.ts.
 * `test/nativePublishPatch.test.ts` fails if the copy drifts, and test/nativeActionApproval.test.ts signs with the HOST signer
 * (host-core/src/signing.ts) and verifies with this file, so the two can never silently diverge.
 *
 * Same trust model as nativeApproval.ts (Ed25519, per host app keys from SMARTVIDEO_APPROVAL_PUBLIC_KEYS, a 15 minute maximum window,
 * single use through the caller's atomic store), with these differences:
 *   - SIGNING DOMAIN PER ACTION. The signed bytes are `postmill-approval/v1\nnative-action:<kind>\n<document without signature>`, whereas a
 *     publish approval signs `postmill-approval/v1\npublish\n...`. A signature made for one kind of action can never verify for another,
 *     even if every other field were equal, and the single-use id (a hash of the signed bytes) is different for every kind.
 *   - The document `action` names the action (`reply_native`, `like_native`, `delete_native`, `thread_native`), and the caller states which
 *     action it is performing; a mismatch is `approval_wrong_action` before anything else is looked at.
 *   - It is bound to the remote TARGET id as well as to user, organization, provider, account and post.
 *   - A thread approval carries `itemCount`; the server's own count must equal it (and the content hash covers every item in order).
 *
 * Order (first failure wins, every failure has a stable `code`):
 *   shape -> action -> human approver -> the approver IS the signed-in person -> window -> organization -> provider (and that it has the action)
 *   -> account -> post -> target -> thread item count -> content hash -> key present -> signature.
 * Single use is NOT decided by the pure verifier (it needs shared state): `verifyAndConsumeNativeActionApproval` does both, in that order.
 */
import { createHash, verify, type KeyObject } from 'node:crypto'
import { stableStringify } from '../hash'
import { providerSupportsAction } from '../providerActions'
import { isCanonicalEd25519Signature } from './nativeApproval'
import { NATIVE_ACTION_APPROVAL_ACTIONS, NATIVE_ACTION_MAX_TTL_MS, isNativeActionKind, nativeActionSigningKind, type NativeActionKind } from './nativeActionContent'
import { isHumanApprover, isNativePublishProvider } from './nativeContent'

const DOMAIN = 'postmill-approval/v1'
const CLOCK_SKEW_MS = 60_000

export { nativeActionSigningKind }

/** The exact bytes the host signed (same construction as host-core/src/signing.ts with kind `native-action:<kind>`). */
export function nativeActionSigningMessage(kind: NativeActionKind, doc: Record<string, unknown>): Buffer {
  const { signature: _omit, ...rest } = doc
  return Buffer.from(`${DOMAIN}\n${nativeActionSigningKind(kind)}\n${stableStringify(rest)}`, 'utf8')
}

/** Stable identity of one approval (the single-use key): SHA-256 of the signed bytes, so a re-encoded signature cannot be redeemed twice. */
export function nativeActionApprovalId(kind: NativeActionKind, doc: Record<string, unknown>): string {
  return createHash('sha256').update(nativeActionSigningMessage(kind, doc)).digest('hex')
}

export function verifyNativeActionSignature(kind: NativeActionKind, doc: Record<string, unknown>, signature: unknown, publicKey: KeyObject | readonly KeyObject[]): boolean {
  if (!isCanonicalEd25519Signature(signature)) return false
  const message = nativeActionSigningMessage(kind, doc)
  const bytes = Buffer.from(signature, 'base64url')
  for (const key of Array.isArray(publicKey) ? publicKey : [publicKey as KeyObject]) {
    try {
      if (key.asymmetricKeyType === 'ed25519' && verify(null, message, key, bytes)) return true
    } catch {
      // try the next key of the rotation list
    }
  }
  return false
}

export type NativeActionRefusalCode =
  | 'approval_missing'
  | 'approval_malformed'
  | 'approval_wrong_action'
  | 'approval_not_human'
  | 'approval_wrong_user'
  | 'approval_invalid_window'
  | 'approval_expired'
  | 'approval_wrong_organization'
  | 'approval_wrong_provider'
  | 'approval_action_unsupported'
  | 'approval_wrong_account'
  | 'approval_wrong_post'
  | 'approval_wrong_target'
  | 'approval_wrong_items'
  | 'approval_content_mismatch'
  | 'approval_signature_invalid'
  | 'approval_key_missing'
  | 'approval_replayed'

export type NativeActionVerdict =
  | { ok: true; approvalId: string; expiresAtMs: number }
  | { ok: false; code: NativeActionRefusalCode; message: string }

export interface NativeActionExpectation {
  /** From the server session: the Clerk user id derived from the signed-in Postmill user. */
  signedInUser: string
  organizationId: string
  provider: string
  integrationId: string
  /** The local post the server found for this request. */
  postId: string
  /** The remote id the server is about to act on (comment id, remote post id) or, for a thread, the head post id. */
  targetId: string
  /** Recomputed on the server from its own data (never read from the request): see buildNativeActionContent. */
  contentHash: string
  /** Thread only: the number of items the server will publish. */
  itemCount?: number
  nowMs: number
  /** The verification key(s) of the host app this user signed in through, or undefined when none is configured. */
  publicKey: KeyObject | readonly KeyObject[] | undefined
}

const FIELDS = ['action', 'provider', 'integrationId', 'organizationId', 'postId', 'targetId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'signature']
const REFUSAL_TEXT: Record<NativeActionRefusalCode, string> = {
  approval_missing: 'This action needs an explicit approval. None was given.',
  approval_malformed: 'The approval is not a valid approval document.',
  approval_wrong_action: 'The approval is for a different kind of action.',
  approval_not_human: 'The approval must name the person who approved it.',
  approval_wrong_user: 'The approval was granted to a different person than the one signed in.',
  approval_invalid_window: 'The approval dates are not valid or the window is longer than allowed.',
  approval_expired: 'The approval has expired. Confirm the action again.',
  approval_wrong_organization: 'The approval is for a different organization.',
  approval_wrong_provider: 'The approval is for a different channel type.',
  approval_action_unsupported: 'This channel type does not support this action.',
  approval_wrong_account: 'The approval is for a different connected account.',
  approval_wrong_post: 'The approval is for a different post.',
  approval_wrong_target: 'The approval is for a different comment or published post.',
  approval_wrong_items: 'The thread does not have the number of items that was approved.',
  approval_content_mismatch: 'What would be sent changed after it was approved. Review it and confirm again.',
  approval_signature_invalid: 'The approval signature is not valid.',
  approval_key_missing: 'This deployment has no approval verification key for this sign-in.',
  approval_replayed: 'This approval was already used. Confirm the action again.',
}
const refuse = (code: NativeActionRefusalCode): NativeActionVerdict => ({ ok: false, code, message: REFUSAL_TEXT[code] })
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Validate an action approval against what the server itself computed. Pure and synchronous. `kind` is the action the SERVER is about to perform. */
export function verifyNativeActionApproval(kind: NativeActionKind, approval: unknown, expected: NativeActionExpectation): NativeActionVerdict {
  if (!isNativeActionKind(kind)) return refuse('approval_wrong_action')
  if (approval === undefined || approval === null) return refuse('approval_missing')
  if (!isObj(approval)) return refuse('approval_malformed')
  const a = approval
  for (const k of FIELDS) {
    if (typeof a[k] !== 'string' || !(a[k] as string)) return refuse('approval_malformed')
  }
  // Nothing but the fields the host signs: an extra field would be covered by the signature but ignored by every other check.
  const allowed = kind === 'thread' ? [...FIELDS, 'itemCount'] : FIELDS
  for (const k of Object.keys(a)) {
    if (!allowed.includes(k)) return refuse('approval_malformed')
  }
  if (kind === 'thread' && (typeof a.itemCount !== 'number' || !Number.isInteger(a.itemCount) || a.itemCount < 1)) return refuse('approval_malformed')
  if (a.action !== NATIVE_ACTION_APPROVAL_ACTIONS[kind]) return refuse('approval_wrong_action')
  if (!isHumanApprover(a.approvedBy)) return refuse('approval_not_human')
  if (a.approvedBy !== expected.signedInUser) return refuse('approval_wrong_user')
  const approvedAt = Date.parse(a.approvedAt as string)
  const expiresAt = Date.parse(a.expiresAt as string)
  if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt) || approvedAt > expected.nowMs + CLOCK_SKEW_MS || expiresAt <= approvedAt || expiresAt - approvedAt > NATIVE_ACTION_MAX_TTL_MS) {
    return refuse('approval_invalid_window')
  }
  if (expiresAt <= expected.nowMs) return refuse('approval_expired')
  if (a.organizationId !== expected.organizationId) return refuse('approval_wrong_organization')
  if (!isNativePublishProvider(a.provider) || a.provider !== expected.provider) return refuse('approval_wrong_provider')
  if (!providerSupportsAction(a.provider, kind)) return refuse('approval_action_unsupported')
  if (a.integrationId !== expected.integrationId) return refuse('approval_wrong_account')
  if (a.postId !== expected.postId) return refuse('approval_wrong_post')
  if (a.targetId !== expected.targetId) return refuse('approval_wrong_target')
  if (kind === 'thread' && (typeof expected.itemCount !== 'number' || a.itemCount !== expected.itemCount)) return refuse('approval_wrong_items')
  if (a.contentHash !== expected.contentHash) return refuse('approval_content_mismatch')
  if (!expected.publicKey || (Array.isArray(expected.publicKey) && expected.publicKey.length === 0)) return refuse('approval_key_missing')
  if (!verifyNativeActionSignature(kind, a, a.signature, expected.publicKey)) return refuse('approval_signature_invalid')
  return { ok: true, approvalId: nativeActionApprovalId(kind, a), expiresAtMs: expiresAt }
}

/** What the replay check needs from the shared store: Redis `SET key value EX ttl NX` (the same contract as NativePublishStore.setIfAbsent). */
export interface NativeActionUseStore {
  setIfAbsent(key: string, value: string, ttlSeconds: number): Promise<boolean>
}
export const NATIVE_ACTION_APPROVAL_KEY = (approvalId: string): string => `smartvideo:native-action-approval:${approvalId}`

/**
 * Verify, then consume the approval atomically (SET NX): the second use of the same approval is `approval_replayed`. A store error
 * propagates (the caller answers "paused, nothing was sent"), it is never treated as "not used". The key outlives the approval by an hour.
 */
export async function verifyAndConsumeNativeActionApproval(
  kind: NativeActionKind,
  approval: unknown,
  expected: NativeActionExpectation,
  store: NativeActionUseStore,
): Promise<NativeActionVerdict> {
  const verdict = verifyNativeActionApproval(kind, approval, expected)
  if (!verdict.ok) return verdict
  const ttl = Math.max(3600, Math.ceil((verdict.expiresAtMs - expected.nowMs) / 1000) + 3600)
  if (!(await store.setIfAbsent(NATIVE_ACTION_APPROVAL_KEY(verdict.approvalId), String(expected.nowMs), ttl))) return refuse('approval_replayed')
  return verdict
}
