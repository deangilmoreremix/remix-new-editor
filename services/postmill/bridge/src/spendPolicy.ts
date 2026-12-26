/**
 * Server-side decision: may this bridge token carry a spend authorization (the `generate` scope plus a `spend` claim)?
 * Used by both token endpoints (remix-new-editor: netlify/functions/postmill-bridge-token.js, OpenHiggsBolt:
 * src/lib/postmill/bridgeToken.ts), so the rule exists once. Identical in both repos.
 *
 * Off unless the operator turns it on AND sets both ceilings (fails closed on anything missing, zero, negative or not a number):
 *   POSTMILL_BRIDGE_PAID_GENERATION=1
 *   POSTMILL_BRIDGE_MAX_JOBS=<whole number>        most generation jobs ONE batch may be authorized for
 *   POSTMILL_BRIDGE_MAX_SPEND_USD=<number>         most USD ONE batch may be authorized for
 * The browser only REQUESTS limits (what the person approved in SmartVideo); the grant is the request clamped to the ceilings, so a
 * request can never raise them. The grant is per token (one batch, one dialog session, 10 minutes) and carries the token's own id.
 *
 * What this is NOT: a spend ledger. This function adds nothing up, so by itself the ceilings bound each batch, not a day or a month. The
 * per-account running total is services/postmill/host-core/src/spendLedger.ts: the token endpoints reserve the granted maximum there (daily and
 * monthly caps per customer, migration 0005) BEFORE they sign a spend claim, and sign a render-only token when it refuses or is not configured.
 */
import { isRecord, type SpendAuthorization } from './protocol';

export interface SpendPolicyEnv {
  POSTMILL_BRIDGE_PAID_GENERATION?: string;
  POSTMILL_BRIDGE_MAX_JOBS?: string;
  POSTMILL_BRIDGE_MAX_SPEND_USD?: string;
}

export interface SpendCeilings { maxJobs: number; maxSpendUsd: number }

/** The operator's ceilings, or null when paid generation is not enabled (or not configured completely). */
export function spendCeilings(env: SpendPolicyEnv): SpendCeilings | null {
  if (String(env.POSTMILL_BRIDGE_PAID_GENERATION ?? '').trim() !== '1') return null;
  const jobs = Number(String(env.POSTMILL_BRIDGE_MAX_JOBS ?? '').trim());
  const usd = Number(String(env.POSTMILL_BRIDGE_MAX_SPEND_USD ?? '').trim());
  if (!Number.isInteger(jobs) || jobs < 1 || !Number.isFinite(usd) || usd <= 0) return null;
  return { maxJobs: jobs, maxSpendUsd: usd };
}

/** `requested` is the untrusted `spend` field of the request body. Returns the authorization to sign, or null (a render-only token). */
export function grantSpend(env: SpendPolicyEnv, requested: unknown, authorizationId: string): SpendAuthorization | null {
  const ceilings = spendCeilings(env);
  if (!ceilings || !isRecord(requested)) return null;
  const { maxJobs, maxSpendUsd } = requested;
  if (typeof maxJobs !== 'number' || !Number.isInteger(maxJobs) || maxJobs < 1) return null;
  if (typeof maxSpendUsd !== 'number' || !Number.isFinite(maxSpendUsd) || maxSpendUsd <= 0) return null;
  // Whole cents: a limit like 0.1 + 0.2 never drifts across the wire. Less than a cent is no authorization at all.
  const cents = Math.round(Math.min(maxSpendUsd, ceilings.maxSpendUsd) * 100);
  if (cents < 1) return null;
  return { approved: true, maxJobs: Math.min(maxJobs, ceilings.maxJobs), maxSpendUsd: cents / 100, authorizationId };
}
