import { createHostVerifier, type HostVerifierConfig } from '../src/verifier';
import { signBridgeToken, type BridgeTokenClaims, type SignKeyConfig, type VerifyKeyConfig } from '../src/token';
import {
  BRIDGE_AUDIENCE, buildEnvelope, randomId, type BridgeAppId, type BridgeMessage, type BridgeMessageType, type PayloadByType,
} from '../src/protocol';
import {
  createRenderBridgeHost, type ExportOptionsLike, type ExportResultLike, type HostRuntime, type ProjectLike, type QueueFactoryOptions,
} from '../src/runner';

export const POSTMILL = 'https://postmill.smartvid.app';
export const POSTMILL_GO = 'https://postmill.go.smartvid.app';
export const HOST_ORIGIN = 'https://smartvid.app';
export const BATCH = 'batch_0123456789';

export interface Keys { sign: SignKeyConfig; verify: VerifyKeyConfig }
export async function edKeys(): Promise<Keys> {
  const pair = await crypto.subtle.generateKey({ name: 'Ed25519' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return {
    sign: { alg: 'EdDSA', privateKey: await crypto.subtle.exportKey('jwk', pair.privateKey) },
    verify: { alg: 'EdDSA', publicKey: await crypto.subtle.exportKey('jwk', pair.publicKey) },
  };
}
export const hmacKeys = (secret = 'x'.repeat(32)): Keys => ({ sign: { alg: 'HS256', secret }, verify: { alg: 'HS256', secret } });

export const signToken = (keys: Keys, c: BridgeTokenClaims) => signBridgeToken(keys.sign, c);

export const claims = (over: Partial<BridgeTokenClaims> = {}, nowMs = Date.now()): BridgeTokenClaims => {
  const iat = Math.floor(nowMs / 1000);
  return { iss: 'smartvid', aud: BRIDGE_AUDIENCE, iat, exp: iat + 300, jti: 'jti_' + randomId(8), batchId: BATCH, origin: POSTMILL, scope: ['render'], ...over };
};

export class Clock { constructor(public t = Date.now()) {} now = () => this.t; advance(ms: number) { this.t += ms; } }

/** An envelope as Postmill would post it. */
export function envelope<T extends BridgeMessageType>(
  type: T, payload: PayloadByType[T], o: { token?: string; appId?: BridgeAppId; batchId?: string; now?: number; nonce?: string; expiresAt?: number } = {},
) {
  const env = buildEnvelope(type, o.appId ?? 'smartvid', o.batchId ?? BATCH, payload, { now: o.now, token: o.token });
  if (o.nonce) env.nonce = o.nonce;
  if (o.expiresAt !== undefined) env.expiresAt = o.expiresAt;
  return env;
}

export const rows = (n: number, extra: Record<string, string> = {}) => Array.from({ length: n }, (_, i) => ({ businessName: `Biz ${i + 1}`, headline: `Hi ${i + 1}`, ...extra }));
export const startPayload = (o: Partial<PayloadByType['start-batch']> = {}): PayloadByType['start-batch'] => ({
  masterId: 'master-1', mode: 'free', aspectRatios: ['16:9'], fieldMap: { businessName: 'businessName', headline: 'headline' }, rows: rows(3), ...o,
});

// ---- fake engine ----------------------------------------------------------------------------------------------------

export interface FakeProps { master: string; fields: Record<string, string>; aspect?: string }

export function fakeBuildProjects(masterId: string, master: FakeProps, input: Array<Record<string, unknown>>, map: Record<string, string | null>): ReturnType<HostRuntime<FakeProps>['buildProjects']> {
  const seen = new Map<string, string>();
  const projects: Array<ProjectLike<FakeProps>> = input.map((row, rowIndex) => {
    const fields: Record<string, string> = {};
    for (const [col, target] of Object.entries(map)) if (target && typeof row[col] === 'string' && row[col]) fields[target] = row[col] as string;
    const issues = fields.businessName ? [] : [{ column: 'businessName', message: 'A business name is required for every row.' }];
    const key = JSON.stringify(fields);
    const dup = seen.get(key) ?? null;
    const id = `${masterId}:${rowIndex}`;
    if (!dup && !issues.length) seen.set(key, id);
    return { id: dup ? `${id}:dup` : id, idempotencyKey: key, rowIndex, label: fields.businessName ?? `Row ${rowIndex + 1}`, inputProps: { master: master.master, fields }, issues, ready: !issues.length && !dup, duplicateOf: dup };
  });
  return { projects, counts: { rows: input.length, ready: projects.filter((p) => p.ready).length, invalid: projects.filter((p) => p.issues.length).length, duplicates: projects.filter((p) => p.duplicateOf).length } };
}

export interface ExportCall { label: string; aspect?: string; startedAt: number; endedAt: number }
export function fakeExporter(opts: { delayMs?: number; fail?: (label: string, aspect?: string) => string | null; hold?: (signal: AbortSignal) => Promise<void> } = {}) {
  const calls: ExportCall[] = [];
  let live = 0;
  let peak = 0;
  let seq = 0;
  const exportVideo = async ({ inputProps, signal, onProgress }: ExportOptionsLike<FakeProps>): Promise<ExportResultLike> => {
    const label = inputProps.fields.businessName ?? '?';
    live++; peak = Math.max(peak, live);
    const call: ExportCall = { label, aspect: inputProps.aspect, startedAt: seq++, endedAt: -1 };
    calls.push(call);
    onProgress(0.25);
    await (opts.hold ? opts.hold(signal) : new Promise((r) => setTimeout(r, opts.delayMs ?? 1)));
    onProgress(0.9);
    live--; call.endedAt = seq++;
    if (signal.aborted) return { ok: false, reason: 'cancelled', error: 'Cancelled' };
    const err = opts.fail?.(label, inputProps.aspect) ?? null;
    if (err) return { ok: false, reason: 'render-failed', error: err };
    return { ok: true, blob: new Blob([`video:${label}:${inputProps.aspect ?? ''}`], { type: 'video/mp4' }), mimeType: 'video/mp4', extension: 'mp4', warning: null };
  };
  return { exportVideo, calls, peak: () => peak };
}

/** A minimal stand-in for createBulkRenderQueue with the same contract (sequential, cancel, retry only failed/cancelled). */
export function fakeQueueFactory<P>() {
  return (options: QueueFactoryOptions<P>) => {
    type St = { id: string; label: string; status: 'queued' | 'rendering' | 'done' | 'failed' | 'cancelled'; progress: number; attempts: number; error: string | null };
    const order: string[] = []; const states = new Map<string, St>(); const inputs = new Map<string, P>();
    let running = false; let cancelled = false; let controller: AbortController | null = null;
    const snap = () => order.map((id) => ({ ...states.get(id)! }));
    const counts = () => { const a = snap(); return { projects: a.length, videosRendered: a.filter((s) => s.status === 'done').length, queued: a.filter((s) => s.status === 'queued').length, rendering: a.filter((s) => s.status === 'rendering').length, failed: a.filter((s) => s.status === 'failed').length, cancelled: a.filter((s) => s.status === 'cancelled').length }; };
    const patch = (id: string, c: Partial<St>) => { states.set(id, { ...states.get(id)!, ...c }); options.onChange(snap(), counts()); };
    return {
      add(items: Array<{ id: string; label: string; inputProps: P }>) { for (const i of items) { if (!states.has(i.id)) order.push(i.id); inputs.set(i.id, i.inputProps); states.set(i.id, { id: i.id, label: i.label, status: 'queued', progress: 0, attempts: 0, error: null }); } options.onChange(snap(), counts()); },
      async start(opts: { ids?: string[]; limit?: number } = {}) {
        if (running) return counts();
        running = true; cancelled = false;
        const allowed = opts.ids ? new Set(opts.ids) : null;
        try {
          for (const id of [...order]) {
            if (cancelled) break;
            if (states.get(id)!.status !== 'queued' || (allowed && !allowed.has(id))) continue;
            patch(id, { status: 'rendering', progress: 0, error: null, attempts: states.get(id)!.attempts + 1 });
            controller = new AbortController();
            const r = await options.render({ inputProps: inputs.get(id)!, signal: controller.signal, onProgress: (p) => patch(id, { progress: p }) });
            controller = null;
            if (r.ok) patch(id, { status: 'done', progress: 1 });
            else if (r.reason === 'cancelled') patch(id, { status: 'cancelled' });
            else patch(id, { status: 'failed', error: r.error });
          }
          if (cancelled) for (const id of order) if (states.get(id)!.status === 'queued' && (!allowed || allowed.has(id))) patch(id, { status: 'cancelled' });
        } finally { running = false; }
        return counts();
      },
      cancel() { cancelled = true; controller?.abort(); },
      retry(ids?: string[]) { const w = ids ? new Set(ids) : null; for (const id of order) { const s = states.get(id)!; if ((s.status === 'failed' || s.status === 'cancelled') && (!w || w.has(id))) patch(id, { status: 'queued', progress: 0, error: null }); } },
      isRunning: () => running, items: snap, counts,
    };
  };
}

export interface Rig {
  host: ReturnType<typeof createRenderBridgeHost<FakeProps>>;
  posted: Array<{ to: unknown; origin: string; message: BridgeMessage }>;
  exporter: ReturnType<typeof fakeExporter>;
  clock: Clock;
  keys: Keys;
  issued: Array<{ appId: BridgeAppId; origin: string; batchId: string }>;
  rejected: Array<{ code: string; detail?: string }>;
  send(env: unknown, origin?: string): Promise<void>;
  token(over?: Partial<BridgeTokenClaims>): Promise<string>;
  of<T extends BridgeMessageType>(type: T): Array<Extract<BridgeMessage, { type: T }>>;
  uploads: Array<{ size: number }>;
  revoked: string[];
}

export async function makeRig(o: {
  upload?: boolean | 'fail' | ((n: number) => { url: string; downloadUrl?: string }); spend?: boolean; spendRefused?: 'daily_cap' | 'monthly_cap' | 'ledger_unavailable'; generate?: HostRuntime<FakeProps>['generate']; onBuild?: (meta: unknown) => void; exporter?: ReturnType<typeof fakeExporter>;
  saveProjects?: HostRuntime<FakeProps>['saveProjects']; keys?: Keys; clock?: Clock; maxRows?: number; apps?: HostVerifierConfig['apps']; queueOptions?: HostRuntime<FakeProps>['queueOptions'];
} = {}): Promise<Rig> {
  const keys = o.keys ?? await edKeys();
  const clock = o.clock ?? new Clock();
  const exporter = o.exporter ?? fakeExporter();
  const posted: Rig['posted'] = [];
  const issued: Rig['issued'] = [];
  const rejected: Rig['rejected'] = [];
  const uploads: Rig['uploads'] = [];
  const revoked: string[] = [];
  const token = (over: Partial<BridgeTokenClaims> = {}) => signBridgeToken(keys.sign, claims(over, clock.t));
  let blobN = 0;
  const host = createRenderBridgeHost<FakeProps>({
    verifier: createHostVerifier({
      now: clock.now,
      apps: o.apps ?? { smartvid: { origins: [POSTMILL], key: keys.verify }, go: { origins: [POSTMILL_GO], key: keys.verify } },
    }),
    issueToken: async (req) => {
      issued.push(req);
      const spend = o.spend ? { approved: true as const, maxJobs: 10, maxSpendUsd: 5 } : undefined;
      const t = await signBridgeToken(keys.sign, claims({ iss: req.appId, origin: req.origin, batchId: req.batchId, scope: spend ? ['render', 'generate'] : ['render'], ...(spend ? { spend } : {}) }, clock.t));
      return { token: t, expiresAt: clock.t + 300_000, spend, ...(o.spendRefused ? { spendRefused: o.spendRefused } : {}) };
    },
    masters: [{ id: 'master-1', label: 'Master one' }],
    resolveMaster: async (id) => (id === 'master-1' ? { master: id, fields: {} } : null),
    buildProjects: (...a: Parameters<typeof fakeBuildProjects> extends infer P ? [...(P extends unknown[] ? P : never), meta?: unknown] : never) => { o.onBuild?.(a[4]); return fakeBuildProjects(a[0], a[1], a[2], a[3]); },
    reshapeAspect: (p, aspect) => ({ ...p, aspect }),
    createQueue: fakeQueueFactory<FakeProps>(),
    exportVideo: exporter.exportVideo,
    upload: o.upload ? async (blob) => { uploads.push({ size: blob.size }); if (o.upload === 'fail') throw new Error('storage down sk-abcdefghijklmnopqrstuvwxyz'); if (typeof o.upload === 'function') return o.upload(uploads.length); return { url: `https://cdn.smartvid.app/v/${uploads.length}.mp4` }; } : undefined,
    createObjectUrl: () => `blob:${HOST_ORIGIN}/${++blobN}`,
    revokeObjectUrl: (u) => { revoked.push(u); },
    generate: o.generate,
    saveProjects: o.saveProjects,
    postTo: (to, message, origin) => { posted.push({ to, origin, message }); },
    now: clock.now,
    maxRows: o.maxRows,
    queueOptions: o.queueOptions,
    onEvent: (e) => { if (e.kind === 'rejected') rejected.push({ code: e.code, detail: e.detail }); },
  });
  const win = { name: 'postmill-window' };
  return {
    host, posted, exporter, clock, keys, issued, rejected, uploads, revoked, token,
    send: (env, origin = POSTMILL) => host.handleEvent({ origin, data: env, source: win }),
    of: (type) => posted.filter((p) => p.message.type === type).map((p) => p.message) as never,
  };
}

export async function startedBatch(rig: Rig, payload = startPayload(), tokenOver: Partial<BridgeTokenClaims> = {}) {
  const token = await rig.token(tokenOver);
  await rig.send(envelope('start-batch', payload, { token, now: rig.clock.t }));
  await rig.host.whenIdle();
  return token;
}
