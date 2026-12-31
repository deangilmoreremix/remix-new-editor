// netlify/functions/postmill-bridge-token.js
//
// Mints the short-lived, scoped token the SmartVideo <-> Postmill rendering bridge needs (services/postmill/bridge, Bulk Create
// "Personalized video" output). The browser page calls this from `issueToken` when the Postmill dialog says `hello`.
//
//   1. withClerkAuth verifies the caller's Clerk session JWT server side. The user is whoever that token says; a user id,
//      app id or scope sent by the browser is never believed (the body is read for exactly three fields, see below).
//   2. The customer must hold the same entitlement as the Postmill sign-in (postmill-session.js: Clerk Billing feature
//      `smartvideo_full_access`, or `legacy_access` in public metadata). Nothing new is sold or granted here.
//   3. The body is `{ appId, origin, batchId }`, as the bridge's `issueToken` sends it:
//        appId    must be this app ('smartvid'); the other app's endpoint refuses it and its tokens fail verification here.
//        origin   must be one of the configured Postmill origins (exact match, https; loopback http outside production).
//                 The token is bound to it, so a page on any other origin that somehow obtained it cannot use it.
//        batchId  the id Postmill chose for this dialog session (it is in every bridge message, so the token has to carry the
//                 same one). Format-checked only; one token is good for one batch.
//   4. It returns `{ token, expiresAt }`: an Ed25519 compact JWT (services/postmill/bridge/src/token.ts), valid for 10 minutes
//      (the bridge refuses anything over 15), with scope ['render'] ONLY, unless paid generation is switched on (next point).
//   5. Hybrid / Full AI: the body may also carry `spend: { maxJobs, maxSpendUsd }`, the limits the person approved in SmartVideo for
//      ONE batch. It is honoured only when the operator set POSTMILL_BRIDGE_PAID_GENERATION=1 with both ceilings
//      (services/postmill/bridge/src/spendPolicy.ts); then the token gets scope ['render', 'generate'] and a `spend` claim equal to the
//      request clamped to the ceilings (echoed as `spend` in the response). Otherwise it is ignored and the token is render-only.
//      The ceilings bound each batch. The per-ACCOUNT running total is the spend ledger (services/postmill/host-core/src/spendLedger.ts):
//      before a spend claim is signed, its maximum is reserved against the customer's daily and monthly caps
//      (POSTMILL_SPEND_DAILY_CAP_USD / POSTMILL_SPEND_MONTHLY_CAP_USD, table postmill.spend_ledger_*, migration 0005). No ledger configured,
//      a cap passed, or a ledger error = the token is render-only (never an error page: rendering still works) and the response says why in
//      `spendRefused`. Nothing is billed by this function; a reservation is an authorization counted, not money spent.
//      With POSTMILL_AGENT_PAID_GENERATION=1, expired or abandoned AI-agent reservations of this customer are released first (release on read,
//      host-core/src/agentReservations.ts), so an old unused one is not what makes a new batch pass a cap. Best effort: it never blocks a token.
//
//   6. Settling: the body `{ release: { authorizationId, spentUsd } }` (no appId/origin/batchId) closes that reservation when the batch is over and
//      gives back the part that was not spent (host-core/src/bridgeSettle.ts). Same session and entitlement rules; the customer's own reservation only.
//
// Environment (Netlify):
//   CLERK_SECRET_KEY (+ the Clerk settings used by _shared/clerkAuth.js)
//   POSTMILL_BRIDGE_PRIVATE_KEY  Ed25519 private key, PKCS8 PEM (newlines may be written as \n). A DIFFERENT key from
//                                POSTMILL_SSO_PRIVATE_KEY: its public half is shipped to browsers. Unset = 503 (fails closed).
//   POSTMILL_SPEND_DAILY_CAP_USD / POSTMILL_SPEND_MONTHLY_CAP_USD, SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY   the per-account ledger (paid grants need it)
//   POSTMILL_BRIDGE_ORIGINS      comma-separated exact Postmill origins allowed to receive a token. Default: the origin of
//                                POSTMILL_URL. None configured = 503 (fails closed).
// The matching public key goes to the page as VITE_POSTMILL_BRIDGE_PUBLIC_KEY (SPKI PEM) with VITE_POSTMILL_BRIDGE_ORIGINS.

import { randomBytes } from 'node:crypto';
import { withClerkAuth } from './_shared/clerkAuth.js';
import { hasPostmillAccess, postmillOrigin } from './postmill-session.js';
import { MAX_BRIDGE_TOKEN_TTL_SEC, signBridgeToken } from '../../services/postmill/bridge/src/token.ts';
import { BRIDGE_AUDIENCE, normalizeOrigin } from '../../services/postmill/bridge/src/protocol.ts';
import { grantSpend } from '../../services/postmill/bridge/src/spendPolicy.ts';
import { createPostgrestLedgerStore, createSpendLedger, ledgerCapsFromEnv } from '../../services/postmill/host-core/src/spendLedger.ts';
import { postgrestConfigFromEnv } from '../../services/postmill/host-core/src/postgrestStore.ts';
import { createAgentSweeperFromEnv } from '../../services/postmill/host-core/src/config.ts';
import { handleSettleRequest } from '../../services/postmill/host-core/src/bridgeSettle.ts';

/** This host's id in the bridge. The other app ('go') has its own copy of this file with its own value. */
export const BRIDGE_APP_ID = 'smartvid';
export const BRIDGE_TOKEN_TTL_SEC = 600;
/** The scope every token gets. `generate` is added only with a granted spend authorization (see the header, point 5). */
export const ISSUED_SCOPES = Object.freeze(['render']);
const BATCH_ID = /^[A-Za-z0-9_-]{8,64}$/;
const MAX_BODY_BYTES = 2048;
const PAID_ENV_KEYS = ['POSTMILL_BRIDGE_PAID_GENERATION', 'POSTMILL_BRIDGE_MAX_JOBS', 'POSTMILL_BRIDGE_MAX_SPEND_USD'];
const CLERK_API = 'https://api.clerk.com/v1';

if (BRIDGE_TOKEN_TTL_SEC > MAX_BRIDGE_TOKEN_TTL_SEC) throw new Error('bridge token TTL above the bridge maximum');

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });

/** Origins allowed to receive a token: POSTMILL_BRIDGE_ORIGINS, else the Postmill service origin. Invalid entries are dropped, never widened. */
export function bridgeOrigins(env = process.env) {
  const listed = String(env.POSTMILL_BRIDGE_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const raw = listed.length ? listed : [postmillOrigin(env)].filter(Boolean);
  const out = new Set();
  for (const o of raw) {
    const n = normalizeOrigin(o);
    if (!n) continue;
    const loopbackHttp = n.startsWith('http:');
    if (loopbackHttp && env.CONTEXT === 'production') continue;
    out.add(n);
  }
  return [...out];
}

function parseBody(event) {
  let raw = event.body;
  if (typeof raw !== 'string' || !raw) return null;
  if (event.isBase64Encoded) raw = Buffer.from(raw, 'base64').toString('utf8');
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

async function fetchClerkUser(userId, fetchImpl) {
  const res = await fetchImpl(`${CLERK_API}/users/${encodeURIComponent(userId)}`, { headers: { Authorization: `Bearer ${process.env.CLERK_SECRET_KEY}` } });
  if (!res.ok) throw new Error(`Clerk user lookup failed (${res.status})`);
  return res.json();
}

const keyCache = new Map();
function signingKey(pem) {
  const normalized = String(pem).replace(/\\n/g, '\n');
  let cfg = keyCache.get(normalized);
  if (!cfg) { cfg = { alg: 'EdDSA', privateKey: normalized }; keyCache.set(normalized, cfg); }
  return cfg;
}

let cachedLedger;
/** The per-account ledger for this deployment, or null when no cap is configured. Throws when a cap is set but the database settings are not. */
function defaultGetLedger() {
  if (cachedLedger === undefined) {
    const caps = ledgerCapsFromEnv(process.env);
    cachedLedger = caps ? createSpendLedger({ store: createPostgrestLedgerStore(postgrestConfigFromEnv(process.env)), caps }) : null;
  }
  return cachedLedger;
}

let cachedSweeper;
/** The agent reservation sweep for this deployment (null unless agent paid generation is on). Built once per warm instance. */
function defaultGetSweeper(ledger) {
  if (cachedSweeper === undefined) cachedSweeper = createAgentSweeperFromEnv(process.env, ledger);
  return cachedSweeper;
}

export function createHandler({ fetchImpl = fetch, now = () => Date.now(), getLedger = defaultGetLedger, getSweeper = defaultGetSweeper } = {}) {
  return async function postmillBridgeToken(event) {
    if (event.httpMethod && event.httpMethod !== 'POST') return json(405, { error: 'Method not allowed' });

    const { userId, claims } = event.auth || {};
    if (!userId) return json(401, { error: 'not_signed_in' });

    const key = process.env.POSTMILL_BRIDGE_PRIVATE_KEY;
    const origins = bridgeOrigins();
    if (!process.env.CLERK_SECRET_KEY || !key || origins.length === 0) {
      console.error('[postmill-bridge-token] not configured (CLERK_SECRET_KEY, POSTMILL_BRIDGE_PRIVATE_KEY, POSTMILL_BRIDGE_ORIGINS or POSTMILL_URL https)');
      return json(503, { error: 'not_configured' });
    }

    // Same entitlement as the Postmill sign-in. The Clerk user is fetched only when the session token alone does not settle it.
    let entitled = hasPostmillAccess(claims, null);
    if (!entitled) {
      try {
        entitled = hasPostmillAccess(claims, await fetchClerkUser(userId, fetchImpl));
      } catch (err) {
        console.error('[postmill-bridge-token]', err.message);
        return json(502, { error: 'clerk_unavailable' });
      }
    }
    if (!entitled) return json(403, { error: 'not_entitled' });

    const body = parseBody(event);
    if (!body) return json(400, { error: 'bad_request' });
    if (body.release !== undefined) {
      const out = await handleSettleRequest(userId, body.release, () => getLedger());
      return json(out.status, out.body);
    }
    if (body.appId !== BRIDGE_APP_ID) return json(400, { error: 'wrong_app' });
    if (typeof body.origin !== 'string' || !origins.includes(body.origin)) return json(403, { error: 'origin_not_allowed' });
    if (typeof body.batchId !== 'string' || !BATCH_ID.test(body.batchId)) return json(400, { error: 'bad_batch_id' });

    const iat = Math.floor(now() / 1000);
    const exp = iat + BRIDGE_TOKEN_TTL_SEC;
    const jti = randomBytes(16).toString('hex');
    // The authorization id is the token id, so one batch's spend is traceable to one token.
    let spend = grantSpend(Object.fromEntries(PAID_ENV_KEYS.map((k) => [k, process.env[k]])), body.spend, jti);
    let spendRefused;
    let reservedIn = null;
    if (spend) {
      // The running total comes first: a spend claim is signed only after its maximum fits this customer's daily and monthly caps.
      let ledger = null;
      try { ledger = getLedger(); } catch (err) { console.error('[postmill-bridge-token] ledger not available:', err?.message); }
      if (!ledger) {
        spend = null;
        spendRefused = 'ledger_not_configured';
      } else {
        try {
          try { await getSweeper(ledger)?.sweep(userId); } catch (err) { console.error('[postmill-bridge-token] reservation sweep skipped:', err?.message); }
          const r = await ledger.reserve({ userId, ref: `bridge:${jti}`, amountUsd: spend.maxSpendUsd, source: 'bridge' });
          if (!r.ok) { spend = null; spendRefused = r.code; } else reservedIn = ledger;
        } catch (err) {
          console.error('[postmill-bridge-token] ledger error:', err?.message);
          spend = null;
          spendRefused = 'ledger_unavailable';
        }
      }
    }
    let token;
    try {
      token = await signBridgeToken(signingKey(key), {
        iss: BRIDGE_APP_ID, aud: BRIDGE_AUDIENCE, iat, exp, jti,
        batchId: body.batchId, origin: body.origin, scope: spend ? [...ISSUED_SCOPES, 'generate'] : [...ISSUED_SCOPES], sub: userId,
        ...(spend ? { spend } : {}),
      });
    } catch (err) {
      console.error('[postmill-bridge-token] cannot sign (check POSTMILL_BRIDGE_PRIVATE_KEY):', err.message);
      // No token left the server, so nothing can spend against the reservation: give it back whole.
      if (spend && reservedIn) await reservedIn.release(userId, `bridge:${jti}`).catch(() => false);
      return json(503, { error: 'not_configured' });
    }
    return json(200, { token, expiresAt: exp * 1000, ...(spend ? { spend } : {}), ...(spendRefused ? { spendRefused } : {}) });
  };
}

export const handler = withClerkAuth(createHandler());
