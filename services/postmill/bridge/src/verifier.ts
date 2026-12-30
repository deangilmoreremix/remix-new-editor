/**
 * Host-side message verifier: the single gate every Postmill -> host `message` event passes before anything is acted on.
 *
 * Order matters and is cheapest-first:
 *  1. event.origin against an exact-origin allow-list (before the data is even read),
 *  2. envelope shape, direction, appId, expiry, content guard (no keys, functions, odd schemes),
 *  3. the appId's own allow-list (an origin allowed for `go` cannot speak as `smartvid`),
 *  4. the scoped token (everything except `hello`): signature, audience, app, expiry, batch, origin, scope,
 *  5. replay: the nonce is reserved only after every other check passed, in the same tick (atomic).
 */
import {
  type BridgeAppId, type BridgeErrorCode, type BridgeMessage, type PostmillToHostType, NonceCache, normalizeOrigin, parseEnvelope,
} from './protocol';
import { type BridgeScope, type BridgeTokenClaims, type VerifyKeyConfig, verifyBridgeToken } from './token';

export interface BridgeAppConfig {
  /** Exact Postmill origins allowed to speak for this app, e.g. `https://postmill.smartvid.app`. */
  origins: string[];
  key: VerifyKeyConfig;
}
export interface HostVerifierConfig {
  apps: Partial<Record<BridgeAppId, BridgeAppConfig>>;
  /** ms epoch; replaceable for tests. */
  now?: () => number;
  nonceCache?: NonceCache;
  maxMessageTtlMs?: number;
}
export interface InboundEvent { origin: string; data: unknown }
export type VerifyResult =
  | { ok: true; message: BridgeMessage; claims: BridgeTokenClaims | null; origin: string }
  | { ok: false; code: BridgeErrorCode; detail?: string };

const SCOPE_FOR: Record<PostmillToHostType, BridgeScope | null> = {
  hello: null, 'start-batch': 'render', cancel: 'render', 'retry-row': 'render', 'render-rows': 'render', status: 'render',
  // Read-only and answered to the asking origin only; like `hello` it carries no token. The exact-origin allow-list, the envelope checks
  // and the replay cache still apply in full.
  'channels.request': null,
  // Same: the person's click in the host dialog (and the server-side hash check) is the gate, not a token.
  'publish.request': null,
  // Same again: the person's click in the host dialog and the server-side verification are the gate (PORT-FIX-02 phase 2c).
  'action.request': null,
};

export interface HostVerifier { verify(event: InboundEvent): Promise<VerifyResult>; isOriginAllowed(origin: string): boolean }

export function createHostVerifier(config: HostVerifierConfig): HostVerifier {
  const now = config.now ?? (() => Date.now());
  const cache = config.nonceCache ?? new NonceCache();
  const apps = new Map<BridgeAppId, { origins: Set<string>; key: VerifyKeyConfig }>();
  for (const [appId, app] of Object.entries(config.apps) as Array<[BridgeAppId, BridgeAppConfig]>) {
    if (app.origins.length === 0) throw new Error(`bridge app ${appId} has no allowed origins`);
    const origins = new Set(app.origins.map((o) => {
      const n = normalizeOrigin(o);
      if (!n) throw new Error(`bridge origin must be an exact https origin, got "${o}"`);
      return n;
    }));
    apps.set(appId, { origins, key: app.key });
  }
  const allOrigins = new Set([...apps.values()].flatMap((a) => [...a.origins]));

  return {
    isOriginAllowed: (origin) => allOrigins.has(origin),
    async verify(event) {
      if (typeof event.origin !== 'string' || !allOrigins.has(event.origin)) return { ok: false, code: 'bad-origin' };
      const t = now();
      const parsed = parseEnvelope(event.data, { direction: 'to-host', now: t, maxTtlMs: config.maxMessageTtlMs });
      if (!parsed.ok) return parsed;
      const message = parsed.envelope;
      const app = apps.get(message.appId);
      if (!app) return { ok: false, code: 'unknown-app' };
      if (!app.origins.has(event.origin)) return { ok: false, code: 'bad-origin', detail: 'origin not allowed for this app' };

      let claims: BridgeTokenClaims | null = null;
      const scope = SCOPE_FOR[message.type as PostmillToHostType];
      if (scope) {
        const verdict = await verifyBridgeToken(message.token, app.key, {
          appId: message.appId, origin: event.origin, batchId: message.batchId, scope, now: Math.floor(now() / 1000),
        });
        if (!verdict.ok) return { ok: false, code: verdict.code, detail: verdict.detail };
        claims = verdict.claims;
      } else if (message.token !== undefined) {
        return { ok: false, code: 'bad-envelope', detail: 'a tokenless message must not carry a token' };
      }
      // Reserve last and synchronously: only fully authenticated messages consume the cache, and two concurrent copies cannot both pass.
      const reserved = cache.reserve(`${message.appId}:${event.origin}:${message.nonce}`, message.expiresAt, now());
      if (reserved === 'replay') return { ok: false, code: 'replay' };
      if (reserved === 'full') return { ok: false, code: 'nonce-cache-full' };
      return { ok: true, message, claims, origin: event.origin };
    },
  };
}
