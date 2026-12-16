/**
 * Postmill-side bridge client (runs inside the Bulk Create dialog; copied into the Postmill frontend by patch 0002).
 *
 * Framework-agnostic: the dialog gives it a `target` window to post to and a `listen` window to listen on. It only ever
 * posts to / accepts from the exact host origins it was configured with, verifies every inbound envelope (shape, expiry,
 * appId, batchId, replay, content guard) and folds host messages into a small immutable state the dialog renders.
 */
import {
  type BatchCounts, type BridgeAppId, type BridgeMessage, type CapabilitiesPayload, type RowDelivery, type RowStatus, type StartBatchPayload,
  type VideoAspect, NonceCache, buildEnvelope, normalizeOrigin, parseEnvelope, randomId,
} from './protocol';

/** Production host apps. Override with `hosts` (the dialog reads `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS`). */
export const DEFAULT_BRIDGE_HOSTS: Readonly<Record<string, BridgeAppId>> = {
  'https://smartvid.app': 'smartvid',
  'https://go.smartvid.app': 'go',
};

export interface BridgeRowResult {
  rowIndex: number;
  aspect: VideoAspect | null;
  label: string;
  status: RowStatus | 'rendering';
  progress?: number;
  error?: string;
  issues?: Array<{ column: string; message: string }>;
  delivery?: RowDelivery;
}
export type BridgePhase = 'idle' | 'connecting' | 'ready' | 'no-host' | 'running' | 'finished' | 'cancelled' | 'error';
export interface BridgeClientState {
  phase: BridgePhase;
  appId: BridgeAppId | null;
  batchId: string;
  capabilities: CapabilitiesPayload | null;
  counts: BatchCounts | null;
  rows: BridgeRowResult[];
  error: { code: string; message: string } | null;
}

export const initialBridgeState = (batchId: string): BridgeClientState => ({
  phase: 'idle', appId: null, batchId, capabilities: null, counts: null, rows: [], error: null,
});

const rowKey = (r: { rowIndex: number; aspect: VideoAspect | null }) => `${r.rowIndex}:${r.aspect ?? '-'}`;

/** Pure: fold one verified host message into the state. */
export function reduceHostMessage(state: BridgeClientState, msg: BridgeMessage): BridgeClientState {
  switch (msg.type) {
    case 'capabilities':
      return { ...state, phase: state.phase === 'connecting' || state.phase === 'no-host' || state.phase === 'idle' ? 'ready' : state.phase, capabilities: msg.payload, error: null };
    case 'progress': {
      const p = msg.payload;
      const phase: BridgePhase = p.state === 'finished' ? 'finished' : p.state === 'cancelled' ? 'cancelled' : p.state === 'idle' ? state.phase : 'running';
      let rows = state.rows;
      if (p.current) {
        const cur = p.current;
        const key = rowKey(cur);
        const existing = rows.find((r) => rowKey(r) === key);
        if (existing?.status === 'done') { /* a finished row never goes back to rendering */ }
        else if (existing) rows = rows.map((r) => (rowKey(r) === key ? { ...r, status: 'rendering', progress: cur.progress } : r));
        else rows = [...rows, { rowIndex: cur.rowIndex, aspect: cur.aspect, label: cur.label, status: 'rendering', progress: cur.progress }];
      }
      return { ...state, phase, counts: p.counts, rows };
    }
    case 'row-done': {
      const p = msg.payload;
      const next: BridgeRowResult = {
        rowIndex: p.rowIndex, aspect: p.aspect, label: p.label, status: p.status,
        ...(p.error !== undefined ? { error: p.error } : {}), ...(p.issues ? { issues: p.issues } : {}), ...(p.delivery ? { delivery: p.delivery } : {}),
      };
      const key = rowKey(p);
      const rows = state.rows.some((r) => rowKey(r) === key) ? state.rows.map((r) => (rowKey(r) === key ? next : r)) : [...state.rows, next];
      return { ...state, rows };
    }
    case 'error':
      return { ...state, error: { code: msg.payload.code, message: msg.payload.message }, phase: msg.payload.fatal ? 'error' : state.phase };
    default:
      return state;
  }
}

export interface BridgeWindowLike { postMessage(message: unknown, targetOrigin: string): void }
export interface BridgeListenerLike {
  addEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
  removeEventListener(type: 'message', fn: (e: { origin: string; data: unknown; source?: unknown }) => void): void;
}
export interface BridgeClientOptions {
  /** exact host origin -> appId */
  hosts?: Readonly<Record<string, BridgeAppId>>;
  /** The host window (window.parent / window.opener); null when the dialog is not embedded. */
  target: BridgeWindowLike | null;
  listen: BridgeListenerLike;
  now?: () => number;
  /** How long to wait for the host before reporting `no-host`. */
  helloTimeoutMs?: number;
  batchId?: string;
}
export type StartResult = { ok: true } | { ok: false; error: string };

export function createBridgeClient(options: BridgeClientOptions) {
  const now = options.now ?? (() => Date.now());
  const hosts = new Map<string, BridgeAppId>();
  for (const [origin, appId] of Object.entries(options.hosts ?? DEFAULT_BRIDGE_HOSTS)) {
    const n = normalizeOrigin(origin);
    if (n) hosts.set(n, appId);
  }
  const nonces = new NonceCache(2000);
  let batchId = options.batchId ?? `b${randomId(12)}`;
  let state = initialBridgeState(batchId);
  let token: { value: string; expiresAt: number } | null = null;
  let hostOrigin: string | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let attached = false;
  let waiter: ((ok: boolean) => void) | null = null;
  const subs = new Set<(s: BridgeClientState) => void>();
  const set = (next: BridgeClientState) => { state = next; for (const fn of subs) fn(state); };

  const onMessage = (e: { origin: string; data: unknown; source?: unknown }) => {
    const appId = hosts.get(e.origin);
    if (!appId) return; // not one of our hosts: ignore silently
    if (options.target && e.source !== undefined && e.source !== options.target) return;
    const parsed = parseEnvelope(e.data, { direction: 'to-postmill', now: now() });
    if (parsed.ok === false) return;
    const msg = parsed.envelope;
    if (msg.appId !== appId || msg.batchId !== batchId) return;
    if (nonces.reserve(`${e.origin}:${msg.nonce}`, msg.expiresAt, now()) !== true) return;
    hostOrigin = e.origin;
    if (msg.type === 'capabilities') {
      token = { value: msg.payload.token, expiresAt: msg.payload.tokenExpiresAt };
      if (timer) { clearTimeout(timer); timer = null; }
      state = { ...state, appId };
      waiter?.(true); waiter = null;
    }
    set(reduceHostMessage({ ...state, appId }, msg));
  };

  const postHello = () => {
    if (!options.target) return;
    for (const [origin, appId] of hosts) {
      // Posting to every allowed origin is safe: the browser delivers it only to a window that really has that origin.
      options.target.postMessage(buildEnvelope('hello', appId, batchId, { client: 'postmill-bulk-create', protocol: 1 }, { now: now() }), origin);
    }
  };

  const connect = () => {
    if (!attached) { options.listen.addEventListener('message', onMessage); attached = true; }
    if (!options.target || hosts.size === 0) { set({ ...state, phase: 'no-host' }); return; }
    set({ ...state, phase: 'connecting' });
    postHello();
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (state.phase === 'connecting') set({ ...state, phase: 'no-host' });
    }, options.helloTimeoutMs ?? 4000);
  };

  const freshToken = async (): Promise<boolean> => {
    if (token && token.expiresAt - now() > 15_000) return true;
    if (!options.target) return false;
    return new Promise<boolean>((resolve) => {
      waiter = resolve;
      postHello();
      setTimeout(() => { if (waiter === resolve) { waiter = null; resolve(false); } }, options.helloTimeoutMs ?? 4000);
    });
  };

  const post = (type: 'start-batch' | 'cancel' | 'retry-row', payload: unknown): StartResult => {
    if (!options.target || !hostOrigin || !token) return { ok: false, error: 'Not connected to SmartVideo.' };
    const appId = hosts.get(hostOrigin)!;
    const envelope = buildEnvelope(type, appId, batchId, payload as never, { now: now(), token: token.value });
    const check = parseEnvelope(envelope, { direction: 'to-host', now: now() });
    if (check.ok === false) {
      return { ok: false, error: check.code === 'forbidden-content'
        ? 'A cell holds something that cannot be sent to SmartVideo. Only plain text and https links are allowed.'
        : `The request was not valid (${check.code}).` };
    }
    options.target.postMessage(envelope, hostOrigin);
    return { ok: true };
  };

  return {
    getState: () => state,
    subscribe(fn: (s: BridgeClientState) => void) { subs.add(fn); return () => { subs.delete(fn); }; },
    connect,
    async startBatch(payload: StartBatchPayload): Promise<StartResult> {
      if (state.phase !== 'ready') return { ok: false, error: 'SmartVideo is not ready.' };
      if (!(await freshToken())) return { ok: false, error: 'The SmartVideo session expired. Reconnect and try again.' };
      const result = post('start-batch', payload);
      if (result.ok) set({ ...state, phase: 'running', rows: [], counts: null, error: null });
      return result;
    },
    cancel: (): StartResult => post('cancel', {}),
    async retryRow(rowIndex: number, aspect?: VideoAspect): Promise<StartResult> {
      if (!(await freshToken())) return { ok: false, error: 'The SmartVideo session expired. Reconnect and try again.' };
      return post('retry-row', { rowIndex, ...(aspect ? { aspect } : {}) });
    },
    /** After a finished/cancelled batch: new batch id, same host. */
    reset() {
      batchId = `b${randomId(12)}`;
      token = null;
      state = initialBridgeState(batchId);
      connect();
    },
    dispose() {
      if (timer) clearTimeout(timer);
      if (attached) options.listen.removeEventListener('message', onMessage);
      attached = false;
      subs.clear();
    },
  };
}
export type BridgeClient = ReturnType<typeof createBridgeClient>;
