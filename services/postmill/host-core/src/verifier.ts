/**
 * `verifyApproval` hooks for the MuAPI layer (`PublishServiceOptions.verifyApproval`, `createMuapiServices({ publish: { verifyApproval } })`).
 * The hook type is `(approval: PublishApproval) => boolean | Promise<boolean>`; MuAPI calls it AFTER its own checks (human, window,
 * exact content hash, platforms) have passed, and it never calls it for an approval it already refused.
 */
import type { KeyObject } from 'node:crypto'
import type { PublishApproval } from '../../muapi/src/publish/types'
import { verifyApprovalSignature } from './signing'
import type { HostApprovalStore } from './store'

export interface LocalVerifierOptions {
  publicKey: KeyObject
  /** When given, the approval must also be one this host recorded (a signed-looking copy of anything else is refused). */
  store?: HostApprovalStore
  now?: () => number
}

/**
 * Server-side verifier: Ed25519 signature + not expired (+ issued by this host when a store is given). It does NOT consume:
 * the agent-tools guard consumes the approval (single use) before calling the publish port, so a consuming verifier here would
 * refuse the very approval that was just redeemed. A caller that does not go through agent-tools redeems with
 * `store.consume('publish', approval)` itself first.
 */
export function createLocalApprovalVerifier(opts: LocalVerifierOptions): (approval: PublishApproval) => Promise<boolean> {
  const now = opts.now ?? Date.now
  return async (approval) => {
    if (!approval || typeof approval !== 'object' || approval.action !== 'publish_now') return false
    if (!verifyApprovalSignature('publish', approval as unknown as Record<string, unknown>, approval.signature, opts.publicKey)) return false
    if (!(Date.parse(approval.expiresAt) > now())) return false
    return opts.store ? opts.store.wasIssued('publish', approval) : true
  }
}
