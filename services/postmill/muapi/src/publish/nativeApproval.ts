/**
 * PUB-02: server-side check of a host-signed native Publish Now approval. Node only (node:crypto). Carried VERBATIM into the Postmill
 * backend by services/postmill/patches/0009-smartvideo-bluesky-native.patch
 * (libraries/nestjs-libraries/src/smartvideo/publish/nativeApproval.ts), next to the copies of hash.ts and nativeContent.ts.
 * `test/nativePublishPatch.test.ts` fails if the copy drifts, and test/nativeApproval.test.ts signs with the HOST signer
 * (host-core/src/signing.ts) and verifies with this file, so the two can never silently diverge.
 *
 * What it proves, in this order (first failure wins, and every failure has a stable `code`):
 *   shape -> action -> human approver -> the approver IS the signed-in person -> window (not future, not expired, short) ->
 *   organization / provider / post / account match THIS post -> the content hash equals the one the SERVER recomputed ->
 *   the Ed25519 signature is valid for the host app the person signed in through.
 * Single use is NOT decided here (it needs shared state): the caller consumes `approvalId` atomically after this passes.
 */
import { createHash, createPublicKey, verify, type KeyObject } from 'node:crypto'
import { stableStringify } from '../hash'
import { NATIVE_APPROVAL_ACTION, NATIVE_APPROVAL_MAX_TTL_MS, isApprovablePublishProvider, isHumanApprover, type NativePublishApproval } from './nativeContent'

const DOMAIN = 'postmill-approval/v1'
const CLOCK_SKEW_MS = 60_000
const pem = (raw: string) => raw.replace(/\\n/g, '\n').trim()

/** The exact bytes the host signed (same construction as host-core/src/signing.ts, kind `publish`). */
export function nativeSigningMessage(doc: Record<string, unknown>): Buffer {
  const { signature: _omit, ...rest } = doc
  return Buffer.from(`${DOMAIN}\npublish\n${stableStringify(rest)}`, 'utf8')
}

/**
 * Stable identity of one approval: the SHA-256 of the exact bytes that were signed (domain, kind, document without the signature).
 * It is the single-use key, so it must not depend on how the signature happens to be written down: an Ed25519 signature is
 * deterministic, and base64url has spare trailing bits, so several different strings decode to the same signature bytes. Keying on
 * the signature STRING would let one approval be redeemed again under a re-encoded signature (found in the v2.0.0 re-review).
 */
export function nativeApprovalId(doc: Record<string, unknown>): string {
  return createHash('sha256').update(nativeSigningMessage(doc)).digest('hex')
}

export class NativeApprovalConfigError extends Error {
  readonly code = 'not_configured'
}

/** Verification keys per host app: more than one while a signing key is being rotated (old and new are both accepted, nothing else). */
export const MAX_KEYS_PER_APP = 4

/**
 * Per host app verification keys from `SMARTVIDEO_APPROVAL_PUBLIC_KEYS='{"smartvid":"<SPKI PEM>","go":["<SPKI PEM>","<next SPKI PEM>"]}'`
 * (Ed25519 public keys only; these are the public halves of each host's POSTMILL_APPROVAL_SIGNING_KEY). An app maps to one PEM or to a
 * list of at most MAX_KEYS_PER_APP PEMs (rotation window: add the new public key, switch the host's signing key, remove the old one).
 * A malformed value throws; an unset one yields no keys.
 */
export function loadNativeApprovalKeyLists(env: Record<string, string | undefined> = process.env): Map<string, KeyObject[]> {
  const keys = new Map<string, KeyObject[]>()
  const raw = (env.SMARTVIDEO_APPROVAL_PUBLIC_KEYS || '').trim()
  if (!raw) return keys
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    throw new NativeApprovalConfigError('SMARTVIDEO_APPROVAL_PUBLIC_KEYS is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new NativeApprovalConfigError('SMARTVIDEO_APPROVAL_PUBLIC_KEYS must be a JSON object.')
  for (const [app, value] of Object.entries(parsed as Record<string, unknown>)) {
    const list = Array.isArray(value) ? value : [value]
    if (list.length === 0 || list.length > MAX_KEYS_PER_APP || list.some((v) => typeof v !== 'string')) {
      throw new NativeApprovalConfigError(`The approval key for "${app}" must be a PEM string or a list of at most ${MAX_KEYS_PER_APP} PEM strings.`)
    }
    keys.set(
      app,
      list.map((v) => {
        try {
          const key = createPublicKey(pem(v as string))
          // Algorithm pinning: only Ed25519 keys can be loaded, so no other algorithm (RSA, ECDSA, HMAC with a public key) can ever verify.
          if (key.asymmetricKeyType !== 'ed25519') throw new Error('not ed25519')
          return key
        } catch {
          throw new NativeApprovalConfigError(`The approval key for "${app}" is not a valid Ed25519 SPKI PEM public key.`)
        }
      }),
    )
  }
  return keys
}

/** The first key per app (single-key view kept for callers that do not rotate). */
export function loadNativeApprovalKeys(env: Record<string, string | undefined> = process.env): Map<string, KeyObject> {
  return new Map([...loadNativeApprovalKeyLists(env)].map(([app, list]) => [app, list[0]]))
}

/** One canonical spelling per signature: 86 unpadded base64url characters (64 bytes) that re-encode to themselves. */
export function isCanonicalEd25519Signature(signature: unknown): signature is string {
  if (typeof signature !== 'string' || signature.length !== 86 || !/^[A-Za-z0-9_-]+$/.test(signature)) return false
  const bytes = Buffer.from(signature, 'base64url')
  return bytes.length === 64 && bytes.toString('base64url') === signature
}

export function verifyNativeSignature(doc: Record<string, unknown>, signature: unknown, publicKey: KeyObject | readonly KeyObject[]): boolean {
  if (!isCanonicalEd25519Signature(signature)) return false
  const message = nativeSigningMessage(doc)
  const bytes = Buffer.from(signature, 'base64url')
  for (const key of Array.isArray(publicKey) ? publicKey : [publicKey as KeyObject]) {
    try {
      // Ed25519 only (the key type is pinned at load); OpenSSL rejects a non-canonical S (S >= L), so a signature cannot be malleated.
      if (key.asymmetricKeyType === 'ed25519' && verify(null, message, key, bytes)) return true
    } catch {
      // try the next key of the rotation list
    }
  }
  return false
}

export type NativeApprovalRefusalCode =
  | 'approval_missing'
  | 'approval_malformed'
  | 'approval_wrong_action'
  | 'approval_not_human'
  | 'approval_wrong_user'
  | 'approval_invalid_window'
  | 'approval_expired'
  | 'approval_wrong_organization'
  | 'approval_wrong_provider'
  | 'approval_wrong_post'
  | 'approval_wrong_account'
  | 'approval_content_mismatch'
  | 'approval_signature_invalid'
  | 'approval_key_missing'

export type NativeApprovalVerdict =
  | { ok: true; approvalId: string; expiresAtMs: number }
  | { ok: false; code: NativeApprovalRefusalCode; message: string }

export interface NativeApprovalExpectation {
  /** From the server session: the Clerk user id derived from the signed-in Postmill user. */
  signedInUser: string
  organizationId: string
  provider: string
  postId: string
  integrationId: string
  /** Recomputed on the server from the stored post (never read from the request). */
  contentHash: string
  nowMs: number
  /** The verification key(s) of the host app this user signed in through (a list while a key rotates), or undefined when none is configured. */
  publicKey: KeyObject | readonly KeyObject[] | undefined
}

const NATIVE_APPROVAL_FIELDS = ['postId', 'provider', 'integrationId', 'organizationId', 'platforms', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'action', 'signature']
const REFUSAL_TEXT: Record<NativeApprovalRefusalCode, string> = {
  approval_missing: 'Publishing needs an explicit Publish Now approval. None was given.',
  approval_malformed: 'The approval is not a valid approval document.',
  approval_wrong_action: 'The approval is not a native Publish Now approval.',
  approval_not_human: 'The approval must name the person who approved it.',
  approval_wrong_user: 'The approval was granted to a different person than the one signed in.',
  approval_invalid_window: 'The approval dates are not valid or the window is longer than allowed.',
  approval_expired: 'The approval has expired. Confirm Publish Now again.',
  approval_wrong_organization: 'The approval is for a different organization.',
  approval_wrong_provider: 'The approval is for a different channel type.',
  approval_wrong_post: 'The approval is for a different post.',
  approval_wrong_account: 'The approval is for a different connected account.',
  approval_content_mismatch: 'The post changed after it was approved. Review it and confirm Publish Now again.',
  approval_signature_invalid: 'The approval signature is not valid.',
  approval_key_missing: 'This deployment has no approval verification key for this sign-in.',
}
const refuse = (code: NativeApprovalRefusalCode): NativeApprovalVerdict => ({ ok: false, code, message: REFUSAL_TEXT[code] })
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/** Validate an approval against what the server itself computed. Pure and synchronous. */
export function verifyNativeApproval(approval: unknown, expected: NativeApprovalExpectation): NativeApprovalVerdict {
  if (approval === undefined || approval === null) return refuse('approval_missing')
  if (!isObj(approval)) return refuse('approval_malformed')
  const a = approval as Partial<NativePublishApproval> & Record<string, unknown>
  for (const k of ['postId', 'provider', 'integrationId', 'organizationId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'action', 'signature'] as const) {
    if (typeof a[k] !== 'string' || !(a[k] as string)) return refuse('approval_malformed')
  }
  // Nothing but the fields the host signs: an extra field would be covered by the signature but ignored by every other check.
  for (const k of Object.keys(a)) {
    if (!NATIVE_APPROVAL_FIELDS.includes(k)) return refuse('approval_malformed')
  }
  if (!Array.isArray(a.platforms) || a.platforms.length !== 1 || a.platforms[0] !== a.provider) return refuse('approval_malformed')
  if (a.action !== NATIVE_APPROVAL_ACTION) return refuse('approval_wrong_action')
  if (!isHumanApprover(a.approvedBy)) return refuse('approval_not_human')
  if (a.approvedBy !== expected.signedInUser) return refuse('approval_wrong_user')
  const approvedAt = Date.parse(a.approvedAt as string)
  const expiresAt = Date.parse(a.expiresAt as string)
  if (!Number.isFinite(approvedAt) || !Number.isFinite(expiresAt) || approvedAt > expected.nowMs + CLOCK_SKEW_MS || expiresAt <= approvedAt || expiresAt - approvedAt > NATIVE_APPROVAL_MAX_TTL_MS) {
    return refuse('approval_invalid_window')
  }
  if (expiresAt <= expected.nowMs) return refuse('approval_expired')
  if (a.organizationId !== expected.organizationId) return refuse('approval_wrong_organization')
  if (!isApprovablePublishProvider(a.provider) || a.provider !== expected.provider) return refuse('approval_wrong_provider')
  if (a.postId !== expected.postId) return refuse('approval_wrong_post')
  if (a.integrationId !== expected.integrationId) return refuse('approval_wrong_account')
  if (a.contentHash !== expected.contentHash) return refuse('approval_content_mismatch')
  if (!expected.publicKey || (Array.isArray(expected.publicKey) && expected.publicKey.length === 0)) return refuse('approval_key_missing')
  if (!verifyNativeSignature(a, a.signature, expected.publicKey)) return refuse('approval_signature_invalid')
  return { ok: true, approvalId: nativeApprovalId(a), expiresAtMs: expiresAt }
}
