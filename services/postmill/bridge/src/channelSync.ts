/**
 * Postmill-side channel sync client (AG-01). Runs in the Postmill frontend (inside the SmartVideo iframe/popup); carried verbatim into
 * the Postmill frontend by patch 0008 (`apps/frontend/src/components/smartvideo/channel-sync/channelSync.ts`, next to the copy of
 * `protocol.ts` that patch 0002 creates; `test/channelSyncPatch.test.ts` fails on drift).
 *
 * What it does, once per page load and never in a loop:
 *   1. asks the host window (parent / opener) for a snapshot of the customer's connected MuAPI accounts: `channels.request`;
 *   2. accepts only a `channels.snapshot` that came from one of the configured host origins, from the host window, with a valid
 *      envelope, the request's own id, a fresh nonce and an allowed payload (parseEnvelope: content guard, shape, expiry);
 *   3. hands the verified `{ status, accounts }` to `submit`, which POSTs it to Postmill's OWN backend (same origin, own session cookie).
 * The customer's MuAPI key never reaches this code: the host reads MuAPI and sends only account ids, platforms and names.
 *
 * Throttle: an attempt is recorded when it STARTS (so a failing host cannot cause a retry storm), in storage when there is one and
 * in memory otherwise. Automatic loads wait `minIntervalMs` (default 5 minutes) between attempts; a manual refresh waits
 * `manualIntervalMs` (default 30 s). A request in flight is never doubled. Nothing here blocks rendering: `run` is async and the
 * caller does not await it.
 */
import {
  type BridgeAppId, type ChannelsRequestPayload, type ChannelsSnapshotPayload, NonceCache, buildEnvelope, normalizeOrigin, parseEnvelope, randomId,
} from './protocol';

export const CHANNEL_SYNC_STORAGE_KEY = 'postmill:smartvideo-channel-sync';
export const CHANNEL_SYNC_MIN_INTERVAL_MS = 5 * 60_000;
export const CHANNEL_SYNC_MANUAL_INTERVAL_MS = 30_000;
export const CHANNEL_SYNC_TIMEOUT_MS = 15_000;

export interface ChannelSyncWindowLike { postMessage(message: unknown, targetOrigin: string): void }
export interface ChannelSyncListenerLike {
  addEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
  removeEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
}
export interface ChannelSyncStorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void }

/** What goes to Postmill's backend. Exactly these two keys: the API rejects unknown fields. */
export interface ChannelSyncSubmission { status: ChannelsSnapshotPayload['status']; accounts: ChannelsSnapshotPayload['accounts'] }

export interface ChannelSyncOptions {
  /** exact host origin -> appId (same shape as the Bulk Create client's `hosts`). */
  hosts: Readonly<Record<string, BridgeAppId>>;
  /** The host window (window.parent / window.opener); null when Postmill is not embedded. */
  target: ChannelSyncWindowLike | null;
  listen: ChannelSyncListenerLike;
  /** Sends the verified snapshot to Postmill's own backend. A rejection or `false` means "not stored". */
  submit(snapshot: ChannelSyncSubmission): Promise<boolean>;
  storage?: ChannelSyncStorageLike | null;
  now?: () => number;
  minIntervalMs?: number;
  manualIntervalMs?: number;
  timeoutMs?: number;
}

export type ChannelSyncOutcome =
  | { state: 'synced'; status: ChannelsSnapshotPayload['status'] }
  | { state: 'throttled'; retryAfterMs: number }
  | { state: 'busy' }
  | { state: 'no-host' }
  | { state: 'timeout' }
  /** The host answered with an error (`channels-unavailable` = an older host without this feature). */
  | { state: 'host-error'; code: string }
  | { state: 'submit-failed' };

let memoryLastAttemptAt = 0;
const readLast = (o: ChannelSyncOptions): number => {
  try {
    const raw = o.storage?.getItem(CHANNEL_SYNC_STORAGE_KEY);
    const n = raw ? Number(JSON.parse(raw)?.at) : 0;
    return Number.isFinite(n) ? Math.max(n, memoryLastAttemptAt) : memoryLastAttemptAt;
  } catch { return memoryLastAttemptAt; }
};
const writeLast = (o: ChannelSyncOptions, at: number) => {
  memoryLastAttemptAt = at;
  try { o.storage?.setItem(CHANNEL_SYNC_STORAGE_KEY, JSON.stringify({ at })); } catch { /* memory copy still bounds this page */ }
};
/** Tests only: forget the in-memory attempt time. */
export const resetChannelSyncMemory = () => { memoryLastAttemptAt = 0; };

export function createChannelSync(options: ChannelSyncOptions) {
  const now = options.now ?? (() => Date.now());
  const hosts = new Map<string, BridgeAppId>();
  for (const [origin, appId] of Object.entries(options.hosts)) {
    const n = normalizeOrigin(origin);
    if (n) hosts.set(n, appId);
  }
  const nonces = new NonceCache(500);
  let inFlight: Promise<ChannelSyncOutcome> | null = null;
  let disposed = false;
  let detach: (() => void) | null = null;

  async function attempt(reason: ChannelsRequestPayload['reason']): Promise<ChannelSyncOutcome> {
    if (!options.target || hosts.size === 0) return { state: 'no-host' };
    const requestId = `c${randomId(12)}`;
    const answer = await new Promise<ChannelSyncOutcome | { snapshot: ChannelsSnapshotPayload }>((resolve) => {
      const onMessage = (e: { origin: string; data: unknown; source?: unknown }) => {
        const appId = hosts.get(e.origin);
        if (!appId) return; // not one of our hosts: ignore silently
        if (e.source !== undefined && e.source !== options.target) return;
        const parsed = parseEnvelope(e.data, { direction: 'to-postmill', now: now() });
        if (parsed.ok === false) return;
        const msg = parsed.envelope;
        if (msg.appId !== appId || msg.batchId !== requestId) return;
        if (msg.type !== 'channels.snapshot' && msg.type !== 'error') return;
        if (nonces.reserve(`${e.origin}:${msg.nonce}`, msg.expiresAt, now()) !== true) return;
        done(msg.type === 'channels.snapshot' ? { snapshot: msg.payload } : { state: 'host-error', code: msg.payload.code });
      };
      const timer = setTimeout(() => done({ state: 'timeout' }), options.timeoutMs ?? CHANNEL_SYNC_TIMEOUT_MS);
      const done = (r: ChannelSyncOutcome | { snapshot: ChannelsSnapshotPayload }) => {
        clearTimeout(timer);
        options.listen.removeEventListener('message', onMessage);
        detach = null;
        resolve(r);
      };
      detach = () => done({ state: 'no-host' });
      options.listen.addEventListener('message', onMessage);
      for (const [origin, appId] of hosts) {
        // Posting to every allowed origin is safe: the browser delivers it only to a window that really has that origin.
        options.target!.postMessage(buildEnvelope('channels.request', appId, requestId, { reason }, { now: now() }), origin);
      }
    });
    if (!('snapshot' in answer)) return answer;
    if (disposed) return { state: 'no-host' };
    const { status, accounts } = answer.snapshot;
    let stored = false;
    try { stored = await options.submit({ status, accounts }); } catch { stored = false; }
    return stored ? { state: 'synced', status } : { state: 'submit-failed' };
  }

  return {
    /** Ask the host and store the answer, unless one was attempted too recently. Never throws. */
    run(reason: ChannelsRequestPayload['reason'] = 'load'): Promise<ChannelSyncOutcome> {
      if (disposed) return Promise.resolve({ state: 'no-host' });
      if (inFlight) return Promise.resolve({ state: 'busy' });
      if (!options.target || hosts.size === 0) return Promise.resolve({ state: 'no-host' });
      const t = now();
      const last = readLast(options);
      // A recorded time in the future (the clock moved back) must not block syncing for good.
      const age = last > t ? Number.POSITIVE_INFINITY : t - last;
      const wait = (reason === 'refresh' ? options.manualIntervalMs ?? CHANNEL_SYNC_MANUAL_INTERVAL_MS : options.minIntervalMs ?? CHANNEL_SYNC_MIN_INTERVAL_MS) - age;
      if (wait > 0) return Promise.resolve({ state: 'throttled', retryAfterMs: wait });
      writeLast(options, t);
      inFlight = attempt(reason).catch((): ChannelSyncOutcome => ({ state: 'host-error', code: 'internal-error' })).finally(() => { inFlight = null; });
      return inFlight;
    },
    dispose() { disposed = true; detach?.(); },
  };
}
export type ChannelSync = ReturnType<typeof createChannelSync>;
