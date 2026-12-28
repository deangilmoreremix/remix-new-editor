/**
 * Ed25519 signing of approval documents (Node only: used by the host's server endpoints and server-side verifiers).
 *
 * Environment (names only; NO key material is stored in either repository):
 *   POSTMILL_APPROVAL_SIGNING_KEY   Ed25519 private key, PKCS8 PEM (newlines may be written as \n). Server only. Without it the
 *                                   approval endpoints answer 503 `not_configured` and sign nothing (fail closed).
 *   POSTMILL_APPROVAL_PUBLIC_KEY    Ed25519 public key, SPKI PEM. Optional: derived from the private key when absent. Set it on
 *                                   deployments that only VERIFY (they never need the private key).
 * Generate a pair with:  node -e "const c=require('crypto');const k=c.generateKeyPairSync('ed25519');console.log(k.privateKey.export({type:'pkcs8',format:'pem'}));console.log(k.publicKey.export({type:'spki',format:'pem'}))"
 */
import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from 'node:crypto'
import { stableStringify } from '../../muapi/src/hash'
import { ApprovalConfigError, type ApprovalKind } from './types'

const DOMAIN = 'postmill-approval/v1'
const pem = (raw: string) => raw.replace(/\\n/g, '\n').trim()

/** The exact bytes that are signed: domain, kind, and the canonical document WITHOUT its `signature` field. */
export function signingMessage(kind: ApprovalKind, doc: Record<string, unknown>): Buffer {
  const { signature: _omit, ...rest } = doc as Record<string, unknown>
  return Buffer.from(`${DOMAIN}\n${kind}\n${stableStringify(rest)}`, 'utf8')
}

export interface ApprovalSigner {
  sign(kind: ApprovalKind, doc: Record<string, unknown>): string
  publicKey: KeyObject
}

function asEd25519(key: KeyObject, what: string): KeyObject {
  if (key.asymmetricKeyType !== 'ed25519') throw new ApprovalConfigError(`${what} must be an Ed25519 key.`)
  return key
}

/** Throws ApprovalConfigError when the key is missing or not a valid Ed25519 private key. Never echoes key material. */
export function loadApprovalSigner(env: Record<string, string | undefined> = process.env): ApprovalSigner {
  const raw = (env.POSTMILL_APPROVAL_SIGNING_KEY || '').trim()
  if (!raw) throw new ApprovalConfigError('POSTMILL_APPROVAL_SIGNING_KEY is not set.')
  let priv: KeyObject
  try {
    priv = asEd25519(createPrivateKey(pem(raw)), 'POSTMILL_APPROVAL_SIGNING_KEY')
  } catch (e) {
    if (e instanceof ApprovalConfigError) throw e
    throw new ApprovalConfigError('POSTMILL_APPROVAL_SIGNING_KEY is not a valid PKCS8 PEM private key.')
  }
  return {
    publicKey: createPublicKey(priv),
    sign: (kind, doc) => sign(null, signingMessage(kind, doc), priv).toString('base64url'),
  }
}

/** The verification key: POSTMILL_APPROVAL_PUBLIC_KEY, else derived from the signing key. Throws ApprovalConfigError if neither is usable. */
export function loadApprovalPublicKey(env: Record<string, string | undefined> = process.env): KeyObject {
  const rawPub = (env.POSTMILL_APPROVAL_PUBLIC_KEY || '').trim()
  if (rawPub) {
    try {
      return asEd25519(createPublicKey(pem(rawPub)), 'POSTMILL_APPROVAL_PUBLIC_KEY')
    } catch (e) {
      if (e instanceof ApprovalConfigError) throw e
      throw new ApprovalConfigError('POSTMILL_APPROVAL_PUBLIC_KEY is not a valid SPKI PEM public key.')
    }
  }
  return loadApprovalSigner(env).publicKey
}

export function verifyApprovalSignature(kind: ApprovalKind, doc: Record<string, unknown>, signature: unknown, publicKey: KeyObject): boolean {
  if (typeof signature !== 'string' || signature.length < 16 || signature.length > 200 || !/^[A-Za-z0-9_-]+$/.test(signature)) return false
  try {
    return verify(null, signingMessage(kind, doc), publicKey, Buffer.from(signature, 'base64url'))
  } catch {
    return false
  }
}
