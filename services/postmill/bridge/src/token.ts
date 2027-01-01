/**
 * Short-lived, scoped bridge tokens (host side verification + minting).
 *
 * Same approach as services/postmill/broker/src/tokens.mjs `verifyHandoffJwt`: a compact JWT, one key per host app (so one
 * app can never mint another app's tokens), `aud`/`iss`/`exp`/`iat` checked, and a hard cap on lifetime. Differences: the
 * bridge runs in a browser, so it uses WebCrypto (`crypto.subtle`) instead of node:crypto, and the token is additionally
 * bound to ONE batch, ONE Postmill origin and a list of scopes.
 *
 *  - EdDSA (Ed25519): the host page holds only the PUBLIC key. The private key lives on the host backend, which mints the
 *    token in `issueToken`. This is the algorithm to use in a browser.
 *  - HS256 (HMAC-SHA256): for hosts that verify on a server or in tests. A shared secret must never be shipped to a browser.
 *
 * The header's `alg` is never trusted: the algorithm comes from the configured key, so `alg: none` or an HS/EdDSA swap fails.
 */
import { BRIDGE_AUDIENCE, type BridgeAppId, type BridgeErrorCode, type SpendAuthorization, isRecord, isSpendAuthorization } from './protocol';

/** A token is for one dialog session; it is never valid for longer than this, whatever the issuer wrote. */
export const MAX_BRIDGE_TOKEN_TTL_SEC = 900;
const CLOCK_SKEW_SEC = 30;

/** `agent` is for the actor token the Postmill BACKEND mints for the agent tools (host-core/src/actorToken.ts); a browser bridge never asks for it. */
export type BridgeScope = 'render' | 'generate' | 'agent';
export interface BridgeTokenClaims {
  iss: BridgeAppId;
  aud: typeof BRIDGE_AUDIENCE;
  iat: number;
  exp: number;
  jti: string;
  batchId: string;
  /** The Postmill origin this token was issued to. A different origin presenting it is refused. */
  origin: string;
  scope: BridgeScope[];
  sub?: string;
  /** Present only when the person approved paid generation; required by `generate` scope. */
  spend?: SpendAuthorization;
}

export type VerifyKeyConfig =
  | { alg: 'EdDSA'; publicKey: CryptoKey | JsonWebKey | string /* PEM (SPKI), like the broker's hostApps[].publicKeyPem */ }
  | { alg: 'HS256'; secret: string | Uint8Array };
export type SignKeyConfig =
  | { alg: 'EdDSA'; privateKey: CryptoKey | JsonWebKey | string /* PEM (PKCS8) */ }
  | { alg: 'HS256'; secret: string | Uint8Array };

const enc = new TextEncoder();
const subtle = () => globalThis.crypto.subtle;
const asBuf = (u: Uint8Array) => u as unknown as BufferSource;

export function b64uEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function b64uDecode(s: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '='));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch { return null; }
}
const json = (o: unknown) => b64uEncode(enc.encode(JSON.stringify(o)));

function pemToDer(pem: string): Uint8Array {
  const body = pem.replace(/-----(BEGIN|END)[A-Z ]+-----/g, '').replace(/\s+/g, '');
  const raw = atob(body);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

const keyCache = new WeakMap<object, Promise<CryptoKey>>();
async function importEd(key: CryptoKey | JsonWebKey | string, usage: 'verify' | 'sign'): Promise<CryptoKey> {
  if (typeof key === 'string') {
    return subtle().importKey(usage === 'verify' ? 'spki' : 'pkcs8', asBuf(pemToDer(key)), { name: 'Ed25519' }, false, [usage]);
  }
  if (typeof (key as CryptoKey).type === 'string' && 'algorithm' in key) return key as CryptoKey;
  return subtle().importKey('jwk', key as JsonWebKey, { name: 'Ed25519' }, false, [usage]);
}
async function importHmac(secret: string | Uint8Array, usage: 'verify' | 'sign'): Promise<CryptoKey> {
  const raw = typeof secret === 'string' ? enc.encode(secret) : secret;
  return subtle().importKey('raw', asBuf(raw), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}
function cachedKey(cfg: VerifyKeyConfig | SignKeyConfig, usage: 'verify' | 'sign'): Promise<CryptoKey> {
  const hit = keyCache.get(cfg);
  if (hit) return hit;
  const p = cfg.alg === 'EdDSA'
    ? importEd('publicKey' in cfg ? cfg.publicKey : cfg.privateKey, usage)
    : importHmac(cfg.secret, usage);
  keyCache.set(cfg, p);
  return p;
}

/** Mint a token. Runs on the host BACKEND (EdDSA private key) or in tests; never ship a private key or HMAC secret to a browser. */
export async function signBridgeToken(key: SignKeyConfig, claims: BridgeTokenClaims): Promise<string> {
  const head = json({ alg: key.alg, typ: 'JWT' });
  const body = json(claims);
  const input = enc.encode(`${head}.${body}`);
  const k = await cachedKey(key, 'sign');
  const sig = key.alg === 'EdDSA'
    ? await subtle().sign({ name: 'Ed25519' }, k, asBuf(input))
    : await subtle().sign('HMAC', k, asBuf(input));
  return `${head}.${body}.${b64uEncode(new Uint8Array(sig))}`;
}

export interface VerifyExpectation {
  appId: BridgeAppId;
  /** event.origin of the message that carried the token. */
  origin: string;
  batchId: string;
  scope: BridgeScope;
  /** seconds since epoch */
  now: number;
}
export type TokenVerdict = { ok: true; claims: BridgeTokenClaims } | { ok: false; code: BridgeErrorCode; detail: string };

const SCOPES = ['render', 'generate', 'agent'];

export async function verifyBridgeToken(token: unknown, key: VerifyKeyConfig, want: VerifyExpectation): Promise<TokenVerdict> {
  const bad = (code: BridgeErrorCode, detail: string): TokenVerdict => ({ ok: false, code, detail });
  if (typeof token !== 'string' || token.length > 4096) return bad('missing-token', 'no token');
  const parts = token.split('.');
  if (parts.length !== 3) return bad('bad-token', 'malformed');
  const headBytes = b64uDecode(parts[0]);
  const bodyBytes = b64uDecode(parts[1]);
  const sigBytes = b64uDecode(parts[2]);
  if (!headBytes || !bodyBytes || !sigBytes) return bad('bad-token', 'malformed');
  let head: unknown, claims: unknown;
  try {
    head = JSON.parse(new TextDecoder().decode(headBytes));
    claims = JSON.parse(new TextDecoder().decode(bodyBytes));
  } catch { return bad('bad-token', 'malformed'); }
  if (!isRecord(head) || !isRecord(claims)) return bad('bad-token', 'malformed');
  if (head.alg !== key.alg) return bad('bad-token', 'bad-alg'); // dictated by the configured key, never by the token
  let valid = false;
  try {
    const k = await cachedKey(key, 'verify');
    const input = enc.encode(`${parts[0]}.${parts[1]}`);
    valid = key.alg === 'EdDSA'
      ? await subtle().verify({ name: 'Ed25519' }, k, asBuf(sigBytes), asBuf(input))
      : await subtle().verify('HMAC', k, asBuf(sigBytes), asBuf(input));
  } catch { valid = false; }
  if (!valid) return bad('bad-token', 'bad-signature');
  if (claims.aud !== BRIDGE_AUDIENCE) return bad('bad-token', 'bad-audience');
  if (claims.iss !== want.appId) return bad('bad-token', 'wrong-app');
  if (typeof claims.exp !== 'number' || typeof claims.iat !== 'number') return bad('bad-token', 'no-times');
  if (claims.exp < want.now) return bad('token-expired', 'expired');
  if (claims.iat > want.now + CLOCK_SKEW_SEC) return bad('bad-token', 'issued-in-the-future');
  if (claims.exp - claims.iat > MAX_BRIDGE_TOKEN_TTL_SEC) return bad('token-ttl-too-long', 'ttl-too-long');
  if (typeof claims.jti !== 'string' || claims.jti.length < 8) return bad('bad-token', 'no-jti');
  if (claims.batchId !== want.batchId) return bad('token-batch-mismatch', 'batch');
  if (claims.origin !== want.origin) return bad('token-origin-mismatch', 'origin');
  if (!Array.isArray(claims.scope) || !claims.scope.every((s) => typeof s === 'string' && SCOPES.includes(s))) return bad('bad-token', 'bad-scope');
  if (!claims.scope.includes(want.scope)) return bad('token-scope', `needs ${want.scope}`);
  if (claims.spend !== undefined && !isSpendAuthorization(claims.spend)) return bad('bad-token', 'bad-spend');
  return { ok: true, claims: claims as unknown as BridgeTokenClaims };
}
