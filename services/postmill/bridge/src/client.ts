/**
 * Postmill-side bridge client (runs inside the Bulk Create dialog; copied into the Postmill frontend by patch 0002).
 *
 * Framework-agnostic: the dialog gives it a `target` window to post to and a `listen` window to listen on. It only ever
 * posts to / accepts from the exact host origins it was configured with, verifies every inbound envelope (shape, expiry,
 * appId, batchId, replay, content guard) and folds host messages into a small immutable state the dialog renders.
 */
import {
  type BatchCounts, type BridgeAppId, type BridgeMessage, type CapabilitiesPayload, type ProjectItem, type RowDelivery, type RowStatus, type StartBatchPayload,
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
  /**
   * `queued`: the person asked for it (or every row renders) and the host has not started that row yet.
   * `awaiting`: the row only has a project so far; it renders when the person approves it (`render-rows`).
   */
  status: RowStatus | 'rendering' | 'queued' | 'awaiting';
  progress?: number;
  error?: string;
  issues?: Array<{ column: string; message: string }>;
  delivery?: RowDelivery;
}
/**
 * `reconnecting`: a batch was running and the host answered `unknown-batch` (its window was reloaded); it may resume the batch
 * under the same id, so the dialog waits a short grace period. `lost`: the host no longer has the batch (see `BridgeClientState.lost`).
 * Both heal on their own if the host reports the batch again.
 */
export type BridgePhase = 'idle' | 'connecting' | 'ready' | 'no-host' | 'running' | 'reconnecting' | 'lost' | 'finished' | 'cancelled' | 'error';
export type LostReason = 'host-restarted' | 'no-response';
/** The editable SmartVideo projects the host saved for this batch (one per ready row), separate from the videos rendered. */
export interface BridgeProjects { total: number; created: number; failed: number; saving: boolean; byRow: Record<number, ProjectItem> }
export interface BridgeClientState {
  phase: BridgePhase;
  /** Why the batch cannot be followed any more (phase `lost`). */
  lost: LostReason | null;
  appId: BridgeAppId | null;
  batchId: string;
  capabilities: CapabilitiesPayload | null;
  counts: BatchCounts | null;
  rows: BridgeRowResult[];
  /** Null until the host reports projects (an older host never does). */
  projects: BridgeProjects | null;
  error: { code: string; message: string } | null;
}

export const initialBridgeState = (batchId: string): BridgeClientState => ({
  phase: 'idle', lost: null, appId: null, batchId, capabilities: null, counts: null, rows: [], projects: null, error: null,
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
      // The host reporting the batch again is proof it is there: a reconnecting or lost batch is followed again.
      let rows = state.rows;
      if (p.current) {
        const cur = p.current;
        const key = rowKey(cur);
        const existing = rows.find((r) => rowKey(r) === key);
        if (existing?.status === 'done') { /* a finished row never goes back to rendering */ }
        else if (existing) rows = rows.map((r) => (rowKey(r) === key ? { ...r, status: 'rendering', progress: cur.progress } : r));
        else rows = [...rows, { rowIndex: cur.rowIndex, aspect: cur.aspect, label: cur.label, status: 'rendering', progress: cur.progress }];
      }
      // The host is idle (finished or cancelled): a row still "queued" is not waiting for a render, it was never approved.
      if (p.state === 'finished' || p.state === 'cancelled') rows = rows.map((r) => (r.status === 'queued' ? { ...r, status: 'awaiting' } : r));
      return { ...state, phase, lost: phase === 'reconnecting' || phase === 'lost' ? state.lost : null, error: state.error?.code === 'unknown-batch' ? null : state.error, counts: p.counts, rows };
    }
    case 'projects': {
      const p = msg.payload;
      const byRow = { ...(state.projects?.byRow ?? {}) };
      let rows = state.rows;
      for (const item of p.items) {
        byRow[item.rowIndex] = item;
        // A row that has a project but no video yet is listed as waiting (once per aspect), in row order after the rows already shown.
        for (const aspect of item.aspects) {
          if (!rows.some((r) => rowKey(r) === rowKey({ rowIndex: item.rowIndex, aspect }))) rows = [...rows, { rowIndex: item.rowIndex, aspect, label: item.label, status: item.approved ? 'queued' : 'awaiting' }];
        }
      }
      return { ...state, rows, projects: { total: p.total, created: p.created, failed: p.failed, saving: p.state === 'saving', byRow } };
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
      if (msg.payload.code === 'unknown-batch') {
        // The host has no such batch: its window was reloaded (or it never had it). Never leave the dialog "running" on a frozen row.
        if (state.phase === 'running' || state.phase === 'reconnecting') return { ...state, phase: 'reconnecting', error: null };
        if (state.phase === 'finished' || state.phase === 'cancelled') return { ...state, phase: 'lost', lost: 'host-restarted', error: null };
        if (state.phase === 'lost') return state;
      }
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
  /** While a batch runs, ask the host this often whether it still has it (needs the host's `status` feature). Default 4 s. */
  statusIntervalMs?: number;
  /** Nothing at all heard from the host for this long while a batch runs -> `lost` / `no-response`. Default 45 s. */
  silenceMs?: number;
  /** After `unknown-batch` while running: wait this long for the host to resume the batch before `lost` / `host-restarted`. Default 20 s. */
  reconnectGraceMs?: number;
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
  const statusEveryMs = options.statusIntervalMs ?? 4000;
  const silenceMs = options.silenceMs ?? 45_000;
  const graceMs = options.reconnectGraceMs ?? 20_000;
  let lastHeard = now();
  let reconnectSince = 0;
  let poller: ReturnType<typeof setInterval> | null = null;
  let polling = false;
  /** What a retry request changed optimistically, so a refused retry can put the rows back. */
  let beforeRetry: { rows: BridgeRowResult[]; phase: BridgePhase } | null = null;

  /** While a batch runs the dialog asks the host whether it still has it; a silent or restarted host must never leave it hanging. */
  const syncPoller = () => {
    const wanted = (state.phase === 'running' || state.phase === 'reconnecting') && !!options.target && !!state.capabilities?.features?.includes('status');
    if (wanted && !poller) { lastHeard = now(); poller = setInterval(() => { void tick(); }, statusEveryMs); }
    else if (!wanted && poller) { clearInterval(poller); poller = null; }
  };
  const set = (next: BridgeClientState) => {
    if (next.phase === 'reconnecting' && state.phase !== 'reconnecting') reconnectSince = now();
    state = next;
    syncPoller();
    for (const fn of subs) fn(state);
  };
  const tick = async () => {
    if (state.phase !== 'running' && state.phase !== 'reconnecting') return;
    const t = now();
    if (state.phase === 'reconnecting' && t - reconnectSince > graceMs) { set({ ...state, phase: 'lost', lost: 'host-restarted' }); return; }
    if (t - lastHeard > silenceMs) { set({ ...state, phase: 'lost', lost: 'no-response' }); return; }
    if (polling) return;
    polling = true;
    try { if (await freshToken()) post('status', {}); } finally { polling = false; }
  };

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
    lastHeard = now();
    if (msg.type === 'capabilities') {
      token = { value: msg.payload.token, expiresAt: msg.payload.tokenExpiresAt };
      if (timer) { clearTimeout(timer); timer = null; }
      state = { ...state, appId };
      waiter?.(true); waiter = null;
    }
    let next = reduceHostMessage({ ...state, appId }, msg);
    if (msg.type === 'error' && msg.payload.code === 'unknown-batch' && beforeRetry) {
      // A retry on a batch the host no longer has: nothing was running before it, so there is nothing to wait for.
      next = { ...next, rows: beforeRetry.rows, phase: 'lost', lost: 'host-restarted', error: null };
      beforeRetry = null;
    } else if (msg.type === 'error' && beforeRetry && (msg.payload.code === 'nothing-to-retry' || msg.payload.code === 'busy')) {
      // The host refused the retry: the rows go back to what they were. A busy host really is rendering; with nothing to retry it is not.
      next = { ...next, rows: beforeRetry.rows, phase: msg.payload.code === 'busy' ? 'running' : beforeRetry.phase };
      beforeRetry = null;
    } else if (msg.type === 'progress' || msg.type === 'row-done') beforeRetry = null;
    set(next);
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

  let refreshing: Promise<boolean> | null = null;
  /** A token with enough life left, asking the host for a new one if needed. One request in flight at a time (the status poll and a click can overlap). */
  const freshToken = (): Promise<boolean> => {
    if (token && token.expiresAt - now() > 15_000) return Promise.resolve(true);
    if (!options.target) return Promise.resolve(false);
    if (refreshing) return refreshing;
    refreshing = new Promise<boolean>((resolve) => {
      const finish = (ok: boolean) => { if (waiter === finish) waiter = null; refreshing = null; clearTimeout(giveUp); resolve(ok); };
      const giveUp = setTimeout(() => finish(false), options.helloTimeoutMs ?? 4000);
      waiter = finish;
      postHello();
    });
    return refreshing;
  };

  const post = (type: 'start-batch' | 'cancel' | 'retry-row' | 'render-rows' | 'status', payload: unknown): StartResult => {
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

  const retry = async (payload: { rowIndex: number; aspect?: VideoAspect } | { all: true }, select: (r: BridgeRowResult) => boolean): Promise<StartResult> => {
    if (state.phase !== 'finished' && state.phase !== 'cancelled') return { ok: false, error: 'Wait for the batch to stop before retrying.' };
    const retryable = state.rows.filter((r) => (r.status === 'failed' || r.status === 'cancelled') && select(r));
    if (retryable.length === 0) return { ok: false, error: 'Nothing to retry.' };
    if (!(await freshToken())) return { ok: false, error: 'The SmartVideo session expired. Reconnect and try again.' };
    const result = post('retry-row', payload);
    if (result.ok) {
      beforeRetry = { rows: state.rows, phase: state.phase };
      // Those rows now wait for their turn; the batch is running again (the host confirms with its own progress message).
      const rows = state.rows.map((r): BridgeRowResult => (retryable.includes(r) ? { rowIndex: r.rowIndex, aspect: r.aspect, label: r.label, status: 'queued' } : r));
      set({ ...state, phase: 'running', rows, error: null });
    }
    return result;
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
      return retry({ rowIndex, ...(aspect ? { aspect } : {}) }, (r) => r.rowIndex === rowIndex && (!aspect || r.aspect === aspect));
    },
    /** Retry every failed or cancelled row (needs the host's `retry-all` feature; otherwise one request per row would be refused as busy). */
    async retryAll(): Promise<StartResult> {
      if (!state.capabilities?.features?.includes('retry-all')) return { ok: false, error: 'This SmartVideo version cannot retry all rows at once.' };
      return retry({ all: true }, () => true);
    },
    /**
     * Approve rows that have a project but no video yet (needs the host's `render-rows` feature): the next `n` waiting rows, or exactly
     * `rowIndexes`. They render one at a time; the host reports each one as usual.
     */
    async renderRows(which: { next: number } | { rowIndexes: number[] }): Promise<StartResult> {
      if (!state.capabilities?.features?.includes('render-rows')) return { ok: false, error: 'This SmartVideo version cannot render rows one batch at a time.' };
      if (state.phase !== 'finished' && state.phase !== 'cancelled') return { ok: false, error: 'Wait for the batch to stop before rendering more rows.' };
      if (!(await freshToken())) return { ok: false, error: 'The SmartVideo session expired. Reconnect and try again.' };
      const result = post('render-rows', which);
      if (result.ok) {
        // The same choice the host makes: the next rows that only have a project, in row order (or exactly the rows asked for).
        const waiting = [...new Set(state.rows.filter((r) => r.status === 'awaiting').map((r) => r.rowIndex))].sort((a, b) => a - b);
        const chosen = new Set('next' in which ? waiting.slice(0, which.next) : which.rowIndexes);
        const rows = state.rows.map((r): BridgeRowResult => (r.status === 'awaiting' && chosen.has(r.rowIndex) ? { ...r, status: 'queued' } : r));
        set({ ...state, phase: 'running', rows, error: null });
      }
      return result;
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
      if (poller) { clearInterval(poller); poller = null; }
      if (attached) options.listen.removeEventListener('message', onMessage);
      attached = false;
      subs.clear();
    },
  };
}
export type BridgeClient = ReturnType<typeof createBridgeClient>;
