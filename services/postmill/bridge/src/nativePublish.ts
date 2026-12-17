/**
 * Postmill-side "ask the host for a Publish Now approval" client (PUB-02). Runs in the Postmill frontend (inside the SmartVideo
 * iframe/popup); carried verbatim into the Postmill frontend by patch 0009 (`apps/frontend/src/components/media-tools/designer/bulk-video/
 * nativePublish.ts`, next to the copy of `protocol.ts` that patch 0002 creates; `test/nativePublishPatch.test.ts` fails on drift).
 *
 * What it does, once per call and only when the person pressed "Post now" for a native (Bluesky) channel:
 *   1. sends `publish.request` (the post as the Postmill SERVER stored it, with the server's content hash) to the host window;
 *   2. accepts only a `publish.approval` that came from one of the configured host origins, from the host window, with a valid
 *      envelope, THIS request's id, a fresh nonce and an allowed payload (parseEnvelope: content guard, shape, expiry);
 *   3. returns the approval document. It never publishes anything: the Postmill server verifies the signature and recomputes the hash.
 * One request at a time; a second call while one is open answers `busy`. Nothing here polls, loops or retries.
 */
import {
  type BridgeAppId, type PublishApprovalPayload, type PublishRequestPayload, NonceCache, buildEnvelope, normalizeOrigin, parseEnvelope, randomId,
} from './protocol';

/** The person may take a while; the host closes its dialog after 10 minutes, so this waits a little longer than that. */
export const NATIVE_PUBLISH_TIMEOUT_MS = 10 * 60_000 + 15_000;

export interface NativePublishWindowLike { postMessage(message: unknown, targetOrigin: string): void }
export interface NativePublishListenerLike {
  addEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
  removeEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
}

export interface NativePublishAskOptions {
  /** exact host origin -> appId (same shape as the Bulk Create client's `hosts`). */
  hosts: Readonly<Record<string, BridgeAppId>>;
  /** The host window (window.parent / window.opener); null when Postmill is not embedded. */
  target: NativePublishWindowLike | null;
  listen: NativePublishListenerLike;
  now?: () => number;
  timeoutMs?: number;
}

export type NativePublishAnswer =
  | { state: 'approved'; approval: Record<string, unknown> }
  | { state: 'declined' }
  | { state: 'no-host' }
  | { state: 'busy' }
  | { state: 'timeout' }
  /** The host refused or failed (`publish-unavailable` = an older host without this feature, `publish-busy`, `rate-limited`, ...). */
  | { state: 'host-error'; code: string; message?: string };

export function createNativePublishAsk(options: NativePublishAskOptions) {
  const now = options.now ?? (() => Date.now());
  const hosts = new Map<string, BridgeAppId>();
  for (const [origin, appId] of Object.entries(options.hosts)) {
    const n = normalizeOrigin(origin);
    if (n) hosts.set(n, appId);
  }
  const nonces = new NonceCache(200);
  let inFlight = false;
  let detach: (() => void) | null = null;
  let disposed = false;

  return {
    ask(request: PublishRequestPayload): Promise<NativePublishAnswer> {
      if (disposed || !options.target || hosts.size === 0) return Promise.resolve({ state: 'no-host' });
      if (inFlight) return Promise.resolve({ state: 'busy' });
      inFlight = true;
      const requestId = `p${randomId(12)}`;
      return new Promise<NativePublishAnswer>((resolve) => {
        const onMessage = (e: { origin: string; data: unknown; source?: unknown }) => {
          const appId = hosts.get(e.origin);
          if (!appId) return; // not one of our hosts: ignore silently
          if (e.source !== undefined && e.source !== options.target) return;
          const parsed = parseEnvelope(e.data, { direction: 'to-postmill', now: now() });
          if (parsed.ok === false) return;
          const msg = parsed.envelope;
          if (msg.appId !== appId || msg.batchId !== requestId) return;
          if (msg.type !== 'publish.approval' && msg.type !== 'error') return;
          if (nonces.reserve(`${e.origin}:${msg.nonce}`, msg.expiresAt, now()) !== true) return;
          if (msg.type === 'error') return done({ state: 'host-error', code: msg.payload.code, message: msg.payload.message });
          const answer: PublishApprovalPayload = msg.payload;
          if (answer.outcome === 'approved') done({ state: 'approved', approval: answer.approval });
          else if (answer.outcome === 'declined') done({ state: 'declined' });
          else done({ state: 'host-error', code: answer.code, message: answer.message });
        };
        const timer = setTimeout(() => done({ state: 'timeout' }), options.timeoutMs ?? NATIVE_PUBLISH_TIMEOUT_MS);
        const done = (a: NativePublishAnswer) => {
          clearTimeout(timer);
          options.listen.removeEventListener('message', onMessage);
          detach = null;
          inFlight = false;
          resolve(a);
        };
        detach = () => done({ state: 'no-host' });
        options.listen.addEventListener('message', onMessage);
        for (const [origin, appId] of hosts) {
          // Posting to every allowed origin is safe: the browser delivers it only to a window that really has that origin.
          options.target!.postMessage(buildEnvelope('publish.request', appId, requestId, request, { now: now() }), origin);
        }
      });
    },
    dispose() { disposed = true; detach?.(); },
  };
}
export type NativePublishAsk = ReturnType<typeof createNativePublishAsk>;
