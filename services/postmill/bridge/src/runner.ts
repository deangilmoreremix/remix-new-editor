/**
 * Host-side runner: verified bridge messages in, sequential personalized-video renders out.
 *
 * It is generic over the project type `P` (the host's `PreviewInputProps`) and takes every collaborator as a dependency, so
 * this file is identical in both repos and testable with a fake exporter. `hostAdapters.ts` (the only per-repo file) binds the
 * real `createBulkRenderQueue`, `buildFactoryProjects`, `exportPersonalizedVideo` (+ `settingsForAspect`, upload).
 *
 * Guarantees:
 *  - Nothing runs unless the verifier accepted the message (origin allow-list, scoped token, nonce, expiry, content guard).
 *  - Renders are strictly sequential: one `createBulkRenderQueue` per batch (which itself never runs two renders at once) and
 *    only one batch renders at a time. Order is row order, then the requested aspect order.
 *  - Free mode makes no paid calls. Hybrid/Full need the `generate` scope AND a spend authorization inside the verified token
 *    AND a host-supplied `generate` hook; otherwise the batch is refused before anything renders.
 *  - Results go back only as an https URL of the host's existing storage upload (`uploaded`) or, without an uploader, a
 *    `blob:` URL that only the host window can open (`blob-url`). Never file bytes, never keys.
 */
import {
  type ActionApprovalPayload, type ActionRequestPayload, type BatchCounts, type BatchState, type BridgeAppId, type BridgeMessage, type ChannelsSnapshotPayload, type ErrorPayload, type PayloadByType, type PublishApprovalPayload, type PublishRequestPayload,
  type BridgeMessageType, type ProjectItem, type RowDelivery, type StartBatchPayload, type VideoAspect, type VideoFieldTarget,
  HOST_FEATURES, MAX_BRIDGE_ROWS, VIDEO_ASPECTS, VIDEO_FIELDS, buildEnvelope, isRecord, parseEnvelope, urlSchemeOf,
} from './protocol';
import type { BridgeTokenClaims } from './token';
import { videoDownloadName } from './videoOptions';
import type { HostVerifier, VerifyResult } from './verifier';

// ---- Structural views of the host engine (hostAdapters.ts proves the real functions satisfy them) -----------------------

export type ExportFailureReason = 'unsupported-browser' | 'unsupported-codec' | 'render-failed' | 'cancelled' | 'busy';
export type ExportResultLike =
  | { ok: true; blob: Blob; mimeType: string; extension: string; warning: string | null }
  | { ok: false; error: string; reason: ExportFailureReason };
export interface ExportOptionsLike<P> { inputProps: P; signal: AbortSignal; onProgress: (p: number) => void }
export interface QueueItemLike { id: string; label: string; status: 'queued' | 'rendering' | 'done' | 'failed' | 'cancelled'; progress: number; attempts: number; error: string | null }
export interface QueueCountsLike { projects: number; videosRendered: number; queued: number; rendering: number; failed: number; cancelled: number }
export interface QueueLike<P> {
  add(items: Array<{ id: string; label: string; inputProps: P }>): void;
  start(opts?: { ids?: string[]; limit?: number }): Promise<QueueCountsLike>;
  cancel(): void;
  retry(ids?: string[]): void;
  isRunning(): boolean;
  items(): QueueItemLike[];
  counts(): QueueCountsLike;
}
export interface QueueFactoryOptions<P> {
  render: (o: ExportOptionsLike<P>) => Promise<ExportResultLike>;
  onChange: (items: QueueItemLike[], counts: QueueCountsLike) => void;
  maxBusyRetries?: number;
  busyDelayMs?: number;
  sleep?: (ms: number) => Promise<void>;
}
export interface ProjectLike<P> {
  id: string; idempotencyKey: string; rowIndex: number; label: string; inputProps: P;
  issues: Array<{ column: string; message: string }>; ready: boolean; duplicateOf: string | null;
}
export interface BuildResultLike<P> { projects: Array<ProjectLike<P>>; counts: { rows: number; ready: number; invalid: number; duplicates: number } }

export interface IssuedToken { token: string; /** ms epoch */ expiresAt: number; spend?: PayloadByType['capabilities']['spendAuthorization']; /** Why `spend` is missing when the person did ask for paid generation (patch 0148). */ spendRefused?: PayloadByType['capabilities']['spendRefused'] }
export interface GenerateContext { mode: 'hybrid' | 'full'; rows: Array<Record<string, string>>; fieldMap: Record<string, VideoFieldTarget | null>; spend: NonNullable<IssuedToken['spend']>; signal: AbortSignal }
/** `usage` is the generation ledger's own account of the run (calls, reuse, estimated spend); it is passed to `buildProjects` untouched, never sent to Postmill. */
export type GenerateResult = { ok: true; rows: Array<Record<string, string>>; fieldMap: Record<string, VideoFieldTarget | null>; usage?: unknown } | { ok: false; error: string };
/** What `buildProjects` is told about the batch it builds for: the mode, and the generation usage when the mode was Hybrid / Full. */
export interface BuildMeta { mode: PayloadByType['start-batch']['mode']; generation?: unknown }
export interface DeliverMeta { batchId: string; appId: BridgeAppId; rowIndex: number; aspect: VideoAspect; label: string; mimeType: string; extension: string }

/** One project the host saved for a row, or why it could not (`projectUrl` opens it in the SmartVideo editor). */
export interface SavedProjectResult { rowIndex: number; projectId: string | null; projectUrl: string | null; error?: string }
export interface SaveProjectsContext<P> {
  batchId: string;
  masterId: string;
  /** One per ready, non-duplicate row, in row order. Nothing is rendered by saving them. */
  projects: Array<{ id: string; idempotencyKey: string; rowIndex: number; label: string; inputProps: P }>;
  signal: AbortSignal;
  /** Call with each result as it is saved so the dialog can count up. */
  onSaved: (result: SavedProjectResult) => void;
}

export interface ReplyTarget { source: unknown; origin: string }
export interface HostRuntime<P> {
  verifier: HostVerifier;
  /** Host BACKEND call that mints the short-lived scoped token (private key never reaches the page). */
  issueToken(req: { appId: BridgeAppId; origin: string; batchId: string }): Promise<IssuedToken>;
  masters: Array<{ id: string; label: string }>;
  resolveMaster(masterId: string, appId: BridgeAppId): Promise<P | null>;
  buildProjects(masterId: string, master: P, rows: Array<Record<string, unknown>>, map: Record<string, VideoFieldTarget | null>, meta?: BuildMeta): BuildResultLike<P>;
  reshapeAspect(inputProps: P, aspect: VideoAspect): P;
  createQueue(options: QueueFactoryOptions<P>): QueueLike<P>;
  exportVideo(options: ExportOptionsLike<P>): Promise<ExportResultLike>;
  /**
   * The host's existing storage upload; return its https URL. Omit to fall back to blob URLs. `downloadUrl` (optional) is a URL on the
   * SAME origin that the storage server serves as an attachment; when omitted the runner derives one for Supabase public object URLs.
   */
  upload?(blob: Blob, meta: DeliverMeta): Promise<{ url: string; downloadUrl?: string }>;
  createObjectUrl?(blob: Blob): string;
  revokeObjectUrl?(url: string): void;
  /** Optional paid-generation hook (Hybrid / Full). Without it those modes are not offered and are refused. */
  generate?(ctx: GenerateContext): Promise<GenerateResult>;
  /**
   * AG-01. Reads the customer's connected MuAPI accounts with the customer's own key (host side; the key never crosses the bridge) and
   * answers a `channels.request`. Failures must come back as a snapshot with a non-`ok` status, not as a throw. Without this hook the
   * host answers `channels-unavailable`.
   */
  discoverChannels?(signal: AbortSignal): Promise<ChannelsSnapshotPayload>;
  /**
   * PUB-02. Shows the person ONE native post (the host's approval dialog) and resolves with the host-signed approval, `declined`, or
   * `failed`. The host rebuilds the content and its hash itself and asks its own approvals endpoint (signed-in session) to sign; the
   * person's click is the only way an approval is produced. Without this hook the host answers `publish-unavailable`.
   */
  requestNativePublish?(req: PublishRequestPayload, ctx: { appId: BridgeAppId; origin: string; signal: AbortSignal }): Promise<PublishApprovalPayload>;
  /**
   * PORT-FIX-02 phase 2c (patch 0073). Shows the person ONE native action (today: remote delete of one published post, naming the platform
   * account and the remote post) and resolves with the host-signed ACTION approval, `declined`, or `failed`. Same rules as
   * `requestNativePublish` (one dialog at a time, shared with it; the person's click is the only way an approval is produced). Without this
   * hook the host answers `action-unavailable`.
   */
  requestNativeAction?(req: ActionRequestPayload, ctx: { appId: BridgeAppId; origin: string; signal: AbortSignal }): Promise<ActionApprovalPayload>;
  /**
   * Saves one editable SmartVideo project per ready row through the host's EXISTING saved-project store (bounded, idempotent: a row that
   * already has a project is not saved again) and resolves with every row's result. Never renders, never calls a paid service. A failure
   * is reported per row and never stops the batch. Without this hook the host reports no projects and the feature is not advertised.
   */
  saveProjects?(ctx: SaveProjectsContext<P>): Promise<SavedProjectResult[]>;
  postTo(source: unknown, message: BridgeMessage, origin: string): void;
  now?: () => number;
  maxRows?: number;
  queueOptions?: Pick<QueueFactoryOptions<P>, 'maxBusyRetries' | 'busyDelayMs' | 'sleep'>;
  /** Diagnostics only. Receives codes, never payloads. */
  onEvent?: (event: { kind: 'rejected' | 'dropped-outbound'; code: string; detail?: string; origin?: string }) => void;
}

interface Item { id: string; rowIndex: number; aspect: VideoAspect; label: string }
interface BatchRec<P> {
  batchId: string; appId: BridgeAppId; origin: string; target: ReplyTarget; queue: QueueLike<P>;
  items: Map<string, Item>; byProps: Map<P, Item>;
  base: { rows: number; ready: number; invalid: number; duplicates: number };
  running: boolean; cancelled: boolean; reported: Set<string>; deliveries: Map<string, RowDelivery>; blobUrls: string[];
  lastProgress: { id: string; value: number } | null; done: Promise<void>;
  /** Items the person approved for rendering. Everything else in the queue only has a project and waits for `render-rows`. */
  approved: Set<string>;
  /** Projects are being saved (nothing renders, no second batch starts, `cancel` stops it). */
  saving: AbortController | null;
  projects: ProjectItem[];
}

const HELLOS_PER_MINUTE = 30;
/** One snapshot request reads MuAPI once; a page that asks more often than this is refused (the Postmill side asks once per load). */
const CHANNEL_REQUESTS_PER_MINUTE = 6;
const CHANNEL_DISCOVERY_TIMEOUT_MS = 20_000;
/** One approval dialog per request; a page that asks more often than this is refused, and two dialogs are never open together. */
const PUBLISH_REQUESTS_PER_MINUTE = 6;
/** The person may take a while to read the post; after this the dialog is closed and nothing is approved. */
const PUBLISH_APPROVAL_TIMEOUT_MS = 10 * 60_000;

/**
 * A URL on which the STORAGE SERVER sends `Content-Disposition: attachment`, so an ordinary link downloads the file without CORS
 * (browsers ignore the `download` attribute across origins and a cross-origin `fetch` needs the server's permission). Only the
 * Supabase public object route is known to do that (`.../storage/v1/object/public/<bucket>/<path>?download=<name>`); any other
 * URL returns null and the dialog falls back to a CORS fetch, then to "Open video".
 */
export function storageDownloadUrl(url: string, fileName: string): string | null {
  let u: URL;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password || u.search || u.hash) return null;
  if (!/^\/storage\/v1\/object\/public\/[^/]+\/./.test(u.pathname)) return null;
  u.searchParams.set('download', fileName);
  return u.toString();
}

export function createRenderBridgeHost<P>(rt: HostRuntime<P>) {
  const now = rt.now ?? (() => Date.now());
  const batches = new Map<string, BatchRec<P>>();
  const helloLog = new Map<string, number[]>();
  const channelLog = new Map<string, number[]>();
  const publishLog = new Map<string, number[]>();
  let publishInFlight: AbortController | null = null;
  /** Concurrent snapshot requests share one MuAPI read. */
  let channelsInFlight: { promise: Promise<ChannelsSnapshotPayload>; abort: AbortController } | null = null;
  const maxRows = Math.min(rt.maxRows ?? MAX_BRIDGE_ROWS, MAX_BRIDGE_ROWS);

  const send = <T extends BridgeMessageType>(to: { target: ReplyTarget; appId: BridgeAppId; batchId: string }, type: T, payload: PayloadByType[T]): boolean => {
    let envelope = buildEnvelope(type, to.appId, to.batchId, payload, { now: now() });
    let check = parseEnvelope(envelope, { direction: 'to-postmill', now: now() });
    if (!check.ok && (type === 'row-done' || type === 'error')) {
      // A render error text that trips the guard is replaced rather than leaked or dropped silently.
      const safe = { ...(payload as Record<string, unknown>) };
      if ('error' in safe) safe.error = 'The render failed.';
      if ('message' in safe) safe.message = 'The request failed.';
      if ('issues' in safe) delete safe.issues;
      envelope = buildEnvelope(type, to.appId, to.batchId, safe as PayloadByType[T], { now: now() });
      check = parseEnvelope(envelope, { direction: 'to-postmill', now: now() });
    }
    if (!check.ok) { rt.onEvent?.({ kind: 'dropped-outbound', code: check.code, detail: check.detail }); return false; }
    rt.postTo(to.target.source, envelope as unknown as BridgeMessage, to.target.origin);
    return true;
  };
  const sendError = (to: { target: ReplyTarget; appId: BridgeAppId; batchId: string }, code: string, message: string, fatal = false, rowIndex?: number) => {
    const payload: ErrorPayload = { code, message, fatal, ...(rowIndex !== undefined ? { rowIndex } : {}) };
    send(to, 'error', payload);
  };

  const countsFor = (rec: BatchRec<P>): BatchCounts => {
    const q = rec.queue.counts();
    const awaiting = rec.queue.items().filter((s) => s.status === 'queued' && !rec.approved.has(s.id)).length;
    return { ...rec.base, rendered: q.videosRendered, failed: q.failed, cancelled: q.cancelled, queued: q.queued + q.rendering - awaiting, awaiting };
  };
  const sendProgress = (rec: BatchRec<P>, state: BatchState, current?: { item: Item; progress: number }) => {
    send(rec, 'progress', {
      state, counts: countsFor(rec),
      ...(current ? { current: { rowIndex: current.item.rowIndex, aspect: current.item.aspect, progress: Math.max(0, Math.min(1, current.progress)), label: current.item.label } } : {}),
    });
  };

  const onQueueChange = (rec: BatchRec<P>, states: QueueItemLike[]) => {
    for (const s of states) {
      const item = rec.items.get(s.id);
      if (!item) continue;
      if (s.status === 'rendering') {
        const last = rec.lastProgress;
        if (!last || last.id !== s.id || s.progress - last.value >= 0.05 || s.progress === 0) {
          rec.lastProgress = { id: s.id, value: s.progress };
          sendProgress(rec, 'running', { item, progress: s.progress });
        }
        continue;
      }
      if (s.status !== 'done' && s.status !== 'failed' && s.status !== 'cancelled') continue;
      const key = `${s.id}#${s.attempts}#${s.status}`;
      if (rec.reported.has(key)) continue;
      rec.reported.add(key);
      const delivery = rec.deliveries.get(s.id);
      if (s.status === 'done' && !delivery) continue; // cannot happen: render() stores the delivery before returning ok
      send(rec, 'row-done', {
        rowIndex: item.rowIndex, aspect: item.aspect, label: item.label, status: s.status,
        ...(s.status === 'failed' ? { error: s.error ?? 'The render failed.' } : {}),
        ...(s.status === 'done' && delivery ? { delivery } : {}),
      });
    }
  };

  const run = (rec: BatchRec<P>, ids?: string[]) => {
    rec.running = true;
    rec.cancelled = false;
    rec.done = (async () => {
      try {
        sendProgress(rec, 'running');
        await rec.queue.start(ids ? { ids } : {});
      } catch {
        sendError(rec, 'render-crashed', 'The batch stopped unexpectedly.', true);
      } finally {
        rec.running = false;
        sendProgress(rec, rec.cancelled ? 'cancelled' : 'finished');
      }
    })();
  };

  const deliver = async (rec: BatchRec<P>, item: Item, result: Extract<ExportResultLike, { ok: true }>): Promise<RowDelivery> => {
    const meta: DeliverMeta = { batchId: rec.batchId, appId: rec.appId, rowIndex: item.rowIndex, aspect: item.aspect, label: item.label, mimeType: result.mimeType, extension: result.extension };
    const base = { mimeType: result.mimeType, extension: result.extension, bytes: result.blob.size };
    if (rt.upload) {
      const { url, downloadUrl } = await rt.upload(result.blob, meta);
      if (urlSchemeOf(url) !== 'https') throw new Error('the uploader must return an https URL');
      const attachment = downloadUrl ?? storageDownloadUrl(url, videoDownloadName({ rowIndex: item.rowIndex, aspect: item.aspect, label: item.label }, result.extension));
      // The file's own origin only: a download link must never point at a third party.
      const sameOrigin = (() => { try { return !!attachment && urlSchemeOf(attachment) === 'https' && new URL(attachment).origin === new URL(url).origin; } catch { return false; } })();
      return { kind: 'uploaded', url, ...(sameOrigin && attachment ? { downloadUrl: attachment } : {}), ...base };
    }
    if (!rt.createObjectUrl) throw new Error('no way to hand the file back');
    const url = rt.createObjectUrl(result.blob);
    rec.blobUrls.push(url);
    return { kind: 'blob-url', url, ...base };
  };

  const handleHello = async (v: Extract<VerifyResult, { ok: true }>, target: ReplyTarget) => {
    const { message } = v;
    const to = { target, appId: message.appId, batchId: message.batchId };
    const log = (helloLog.get(v.origin) ?? []).filter((t) => t > now() - 60_000);
    if (log.length >= HELLOS_PER_MINUTE) return sendError(to, 'rate-limited', 'Too many hello messages.');
    helloLog.set(v.origin, [...log, now()]);
    const existing = batches.get(message.batchId);
    if (existing && existing.origin !== v.origin) return sendError(to, 'batch-exists', 'That batch belongs to another window.');
    let issued: IssuedToken;
    try { issued = await rt.issueToken({ appId: message.appId, origin: v.origin, batchId: message.batchId }); } catch { return sendError(to, 'token-unavailable', 'Could not issue a render token.', true); }
    const paid = !!issued.spend && !!rt.generate;
    send(to, 'capabilities', {
      token: issued.token, tokenExpiresAt: issued.expiresAt,
      aspectRatios: [...VIDEO_ASPECTS], modes: { free: true, hybrid: paid, full: paid },
      fields: [...VIDEO_FIELDS], masters: rt.masters, maxRows, features: HOST_FEATURES.filter((f) => f !== 'projects' || !!rt.saveProjects),
      ...(issued.spend ? { spendAuthorization: issued.spend } : issued.spendRefused ? { spendRefused: issued.spendRefused } : {}),
    });
  };

  /** `channels.request`: read-only. One shared MuAPI read, answered only to the asking window, and only after the verifier accepted the origin. */
  const handleChannels = async (v: Extract<VerifyResult, { ok: true }>, target: ReplyTarget) => {
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rt.discoverChannels) return sendError(to, 'channels-unavailable', 'This host cannot list connected accounts.');
    const log = (channelLog.get(v.origin) ?? []).filter((t) => t > now() - 60_000);
    if (log.length >= CHANNEL_REQUESTS_PER_MINUTE) return sendError(to, 'rate-limited', 'Too many channel requests.');
    channelLog.set(v.origin, [...log, now()]);
    if (!channelsInFlight) {
      const abort = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      // The race ends a hook that ignores the abort signal, so one stuck read cannot block every later request.
      const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { abort.abort(); reject(new Error('timeout')); }, CHANNEL_DISCOVERY_TIMEOUT_MS); });
      const promise = Promise.race([Promise.resolve().then(() => rt.discoverChannels!(abort.signal)), timeout]).finally(() => { clearTimeout(timer); channelsInFlight = null; });
      channelsInFlight = { promise, abort };
    }
    let snapshot: ChannelsSnapshotPayload;
    try { snapshot = await channelsInFlight.promise; } catch { return sendError(to, 'channels-failed', 'Connected accounts could not be read.'); }
    if (send(to, 'channels.snapshot', snapshot)) return;
    // An account name that trips the content guard (a URL or a key-shaped string) must not cost the whole list: send it without names.
    const bare: ChannelsSnapshotPayload = { ...snapshot, accounts: snapshot.accounts.map(({ name: _name, ...rest }) => rest) };
    if (!send(to, 'channels.snapshot', bare)) sendError(to, 'channels-failed', 'Connected accounts could not be reported.');
  };

  /** `publish.request`: the host dialog decides. At most one open at a time, rate limited per origin, closed after 10 minutes. */
  const handlePublish = async (v: Extract<VerifyResult, { ok: true }>, p: PublishRequestPayload, target: ReplyTarget) => {
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rt.requestNativePublish) return sendError(to, 'publish-unavailable', 'This host cannot ask for a publish approval.');
    const log = (publishLog.get(v.origin) ?? []).filter((t) => t > now() - 60_000);
    if (log.length >= PUBLISH_REQUESTS_PER_MINUTE) return sendError(to, 'rate-limited', 'Too many publish requests.');
    publishLog.set(v.origin, [...log, now()]);
    if (publishInFlight) return sendError(to, 'publish-busy', 'Another publish approval is already open.');
    const abort = new AbortController();
    publishInFlight = abort;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<PublishApprovalPayload>((resolve) => { timer = setTimeout(() => { abort.abort(); resolve({ outcome: 'failed', code: 'timeout', message: 'The approval timed out. Nothing was approved.' }); }, PUBLISH_APPROVAL_TIMEOUT_MS); });
    let answer: PublishApprovalPayload;
    try {
      answer = await Promise.race([Promise.resolve().then(() => rt.requestNativePublish!(p, { appId: v.message.appId, origin: v.origin, signal: abort.signal })), timeout]);
    } catch {
      answer = { outcome: 'failed', code: 'approval-failed', message: 'The approval could not be completed. Nothing was approved.' };
    } finally {
      clearTimeout(timer);
      publishInFlight = null;
    }
    if (send(to, 'publish.approval', answer)) return;
    sendError(to, 'approval-failed', 'The approval could not be reported. Nothing was approved.');
  };

  /** `action.request`: as `publish.request` (the same single open dialog and the same rate limit); answered with `action.approval`. */
  const handleAction = async (v: Extract<VerifyResult, { ok: true }>, p: ActionRequestPayload, target: ReplyTarget) => {
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rt.requestNativeAction) return sendError(to, 'action-unavailable', 'This host cannot ask for an action approval.');
    const log = (publishLog.get(v.origin) ?? []).filter((t) => t > now() - 60_000);
    if (log.length >= PUBLISH_REQUESTS_PER_MINUTE) return sendError(to, 'rate-limited', 'Too many approval requests.');
    publishLog.set(v.origin, [...log, now()]);
    if (publishInFlight) return sendError(to, 'publish-busy', 'Another approval is already open.');
    const abort = new AbortController();
    publishInFlight = abort;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<ActionApprovalPayload>((resolve) => { timer = setTimeout(() => { abort.abort(); resolve({ outcome: 'failed', code: 'timeout', message: 'The approval timed out. Nothing was approved.' }); }, PUBLISH_APPROVAL_TIMEOUT_MS); });
    let answer: ActionApprovalPayload;
    try {
      answer = await Promise.race([Promise.resolve().then(() => rt.requestNativeAction!(p, { appId: v.message.appId, origin: v.origin, signal: abort.signal })), timeout]);
    } catch {
      answer = { outcome: 'failed', code: 'approval-failed', message: 'The approval could not be completed. Nothing was approved.' };
    } finally {
      clearTimeout(timer);
      publishInFlight = null;
    }
    if (send(to, 'action.approval', answer)) return;
    sendError(to, 'approval-failed', 'The approval could not be reported. Nothing was approved.');
  };

  const handleStart = async (v: Extract<VerifyResult, { ok: true }>, p: StartBatchPayload, target: ReplyTarget) => {
    const { message } = v;
    const to = { target, appId: message.appId, batchId: message.batchId };
    if (batches.has(message.batchId)) return sendError(to, 'batch-exists', 'This batch was already started.');
    if ([...batches.values()].some((b) => b.running || b.saving)) return sendError(to, 'busy', 'Another batch is rendering. Wait for it to finish or cancel it.');
    if (p.rows.length > maxRows) return sendError(to, 'too-many-rows', `Your file has ${p.rows.length} rows. Personalized video batches are limited to ${maxRows} rows. Split the file into smaller files and run them one after another.`);
    if (!rt.masters.some((m) => m.id === p.masterId)) return sendError(to, 'unknown-master', 'That master video is not available.');

    const master = await rt.resolveMaster(p.masterId, message.appId);
    if (master === null) return sendError(to, 'unknown-master', 'That master video is not available.');
    let rows: Array<Record<string, string>> = p.rows;
    let fieldMap = p.fieldMap;
    let generation: unknown;
    if (p.mode !== 'free') {
      // The dialog has already shown "running" when it posted start-batch. A refusal is therefore answered with the reason AND a
      // finished, empty batch (nothing rendered, nothing spent), so the dialog shows why and offers a new batch instead of waiting.
      const refuse = (code: string, reason: string) => {
        const rec: BatchRec<P> = {
          batchId: message.batchId, appId: message.appId, origin: v.origin, target, items: new Map(), byProps: new Map(),
          queue: rt.createQueue({ ...rt.queueOptions, onChange: () => {}, render: async () => ({ ok: false, reason: 'render-failed', error: 'nothing to render' }) }),
          base: { rows: p.rows.length, ready: 0, invalid: 0, duplicates: 0 }, running: false, cancelled: false,
          reported: new Set(), deliveries: new Map(), blobUrls: [], lastProgress: null, done: Promise.resolve(),
          approved: new Set(), saving: null, projects: [],
        };
        batches.set(message.batchId, rec);
        sendError(rec, code, reason);
        sendProgress(rec, 'finished');
      };
      const claims = v.claims as BridgeTokenClaims;
      if (!claims.scope.includes('generate') || !claims.spend) return refuse('spend-not-authorized', 'Paid generation needs an approved spend authorization.');
      if (!rt.generate) return refuse('generation-unavailable', 'This host does not offer paid generation.');
      const abort = new AbortController();
      const generated = await rt.generate({ mode: p.mode, rows, fieldMap, spend: claims.spend, signal: abort.signal });
      if (!generated.ok) return refuse('generation-failed', generated.error);
      rows = generated.rows;
      fieldMap = generated.fieldMap;
      generation = generated.usage;
    }

    const built = rt.buildProjects(p.masterId, master, rows, fieldMap, { mode: p.mode, ...(generation !== undefined ? { generation } : {}) });

    const rec: BatchRec<P> = {
      batchId: message.batchId, appId: message.appId, origin: v.origin, target, queue: undefined as unknown as QueueLike<P>,
      items: new Map(), byProps: new Map(), base: built.counts, running: false, cancelled: false,
      reported: new Set(), deliveries: new Map(), blobUrls: [], lastProgress: null, done: Promise.resolve(),
      approved: new Set(), saving: null, projects: [],
    };
    rec.queue = rt.createQueue({
      ...rt.queueOptions,
      onChange: (states) => onQueueChange(rec, states),
      render: async (o) => {
        const item = rec.byProps.get(o.inputProps);
        const result = await rt.exportVideo(o);
        if (!item || !result.ok) return result;
        if (o.signal.aborted) return { ok: false, reason: 'cancelled', error: 'Cancelled' };
        try { rec.deliveries.set(item.id, await deliver(rec, item, result)); } catch { return { ok: false, reason: 'render-failed', error: 'The video was rendered but could not be saved.' }; }
        return result;
      },
    });
    const queued: Array<{ id: string; label: string; inputProps: P }> = [];
    for (const project of built.projects) {
      if (!project.ready) {
        send(rec, 'row-done', {
          rowIndex: project.rowIndex, aspect: null, label: project.label, status: 'invalid',
          issues: project.duplicateOf && project.issues.length === 0 ? [{ column: '', message: 'Exact duplicate of an earlier row.' }] : project.issues.map((i) => ({ column: i.column, message: i.message })),
        });
        continue;
      }
      for (const aspect of p.aspectRatios) {
        const item: Item = { id: `${project.id}@${aspect}`, rowIndex: project.rowIndex, aspect, label: project.label };
        const inputProps = rt.reshapeAspect(project.inputProps, aspect);
        rec.items.set(item.id, item);
        rec.byProps.set(inputProps, item);
        queued.push({ id: item.id, label: project.label, inputProps });
      }
    }
    batches.set(message.batchId, rec);
    rec.queue.add(queued);
    // Which rows render now. Without `renderFirst` / `renderRows` every row does (the original behaviour); otherwise the rest only get a
    // project and wait for `render-rows`. Approval is per row: all aspects of an approved row render.
    const readyRows = [...new Set(queued.map((q) => rec.items.get(q.id)!.rowIndex))];
    const approvedRows = p.renderRows ? new Set(p.renderRows) : p.renderFirst !== undefined ? new Set(readyRows.slice(0, p.renderFirst)) : null;
    const runIds = queued.filter((q) => approvedRows === null || approvedRows.has(rec.items.get(q.id)!.rowIndex)).map((q) => q.id);
    for (const id of runIds) rec.approved.add(id);
    sendProgress(rec, 'accepted');
    if (rt.saveProjects && queued.length > 0) await saveProjectsFor(rec, p.masterId, built.projects, p.aspectRatios);
    // Cancelled while the projects were being saved: nothing was rendered, so nothing is approved any more (the rows wait for `render-rows`).
    if (rec.cancelled) { rec.approved.clear(); sendProgress(rec, 'cancelled'); return; }
    if (queued.length === 0 || runIds.length === 0) { sendProgress(rec, 'finished'); return; }
    run(rec, approvedRows === null ? undefined : runIds);
  };

  /** Saves one project per ready row (never renders). Per-row failures are reported and never stop the batch. */
  const saveProjectsFor = async (rec: BatchRec<P>, masterId: string, built: Array<ProjectLike<P>>, aspects: VideoAspect[]) => {
    const ready = built.filter((x) => x.ready);
    const total = ready.length;
    const labelOf = new Map(ready.map((x) => [x.rowIndex, x.label]));
    const abort = new AbortController();
    rec.saving = abort;
    const results = new Map<number, SavedProjectResult>();
    const fresh: ProjectItem[] = [];
    const flush = (state: 'saving' | 'done') => {
      const items = fresh.splice(0, fresh.length);
      const failed = [...results.values()].filter((r) => !r.projectId).length;
      send(rec, 'projects', { state, total, created: results.size - failed, failed, items });
    };
    const record = (r: SavedProjectResult) => {
      if (results.has(r.rowIndex) || !labelOf.has(r.rowIndex)) return;
      results.set(r.rowIndex, r);
      const item: ProjectItem = { rowIndex: r.rowIndex, label: labelOf.get(r.rowIndex)!, aspects: [...aspects], projectId: r.projectId, projectUrl: r.projectUrl, approved: [...rec.approved].some((id) => rec.items.get(id)?.rowIndex === r.rowIndex), ...(r.error ? { error: r.error.slice(0, 300) } : {}) };
      rec.projects.push(item);
      fresh.push(item);
      if (fresh.length >= 20) flush('saving');
    };
    try {
      const out = await rt.saveProjects!({
        batchId: rec.batchId, masterId, signal: abort.signal, onSaved: record,
        projects: ready.map((x) => ({ id: x.id, idempotencyKey: x.idempotencyKey, rowIndex: x.rowIndex, label: x.label, inputProps: x.inputProps })),
      });
      for (const r of out) record(r);
    } catch {
      // The store could not be reached at all: every row without a result says so; the videos can still render.
    }
    for (const x of ready) if (!results.has(x.rowIndex)) record({ rowIndex: x.rowIndex, projectId: null, projectUrl: null, error: abort.signal.aborted ? 'Cancelled before the project was saved.' : 'The project could not be saved.' });
    rec.saving = null;
    flush('done');
  };

  const doCancel = (rec: BatchRec<P>) => {
    rec.cancelled = true;
    rec.saving?.abort();
    rec.queue.cancel();
    if (!rec.running && !rec.saving) sendProgress(rec, 'cancelled');
  };
  const handleCancel = (v: Extract<VerifyResult, { ok: true }>, target: ReplyTarget) => {
    const rec = batches.get(v.message.batchId);
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rec || rec.origin !== v.origin) return sendError(to, 'unknown-batch', 'No such batch.');
    rec.target = target;
    doCancel(rec);
  };

  /** Re-queues failed / cancelled items (all, or one row / aspect) and renders just those. Returns an error code, or null when it started. */
  const doRetry = (rec: BatchRec<P>, p: PayloadByType['retry-row']): { code: string; message: string } | null => {
    if (rec.running || rec.saving) return { code: 'busy', message: 'The batch is still rendering.' };
    const retryable = new Set(['failed', 'cancelled']);
    const wanted = (id: string) => {
      if ('all' in p) return true;
      const item = rec.items.get(id);
      return item?.rowIndex === p.rowIndex && (!p.aspect || item.aspect === p.aspect);
    };
    // Only failed or cancelled items: finished rows are never rendered (or reported) again.
    const ids = rec.queue.items().filter((s) => retryable.has(s.status) && wanted(s.id)).map((s) => s.id);
    if (ids.length === 0) return { code: 'nothing-to-retry', message: 'That row has nothing to retry.' };
    // A retried item may be reported again even if it ends in the same state with the same attempt number (a row cancelled before it started).
    for (const id of ids) for (const key of [...rec.reported]) if (key.startsWith(`${id}#`)) rec.reported.delete(key);
    for (const id of ids) rec.approved.add(id);
    rec.queue.retry(ids);
    run(rec, ids);
    return null;
  };
  const handleRetry = (v: Extract<VerifyResult, { ok: true }>, p: PayloadByType['retry-row'], target: ReplyTarget) => {
    const rec = batches.get(v.message.batchId);
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    const rowIndex = 'rowIndex' in p ? p.rowIndex : undefined;
    if (!rec || rec.origin !== v.origin) return sendError(to, 'unknown-batch', 'No such batch.');
    rec.target = target;
    const failed = doRetry(rec, p);
    if (failed) sendError(rec, failed.code, failed.message, false, rowIndex);
  };

  /** Approves rows that have a project but no video yet and renders them. Returns an error code, or null when it started. */
  const doRenderRows = (rec: BatchRec<P>, p: PayloadByType['render-rows']): { code: string; message: string } | null => {
    if (rec.running || rec.saving) return { code: 'busy', message: 'The batch is still rendering.' };
    if ([...batches.values()].some((b) => b !== rec && (b.running || b.saving))) return { code: 'busy', message: 'Another batch is rendering.' };
    const waiting = rec.queue.items().filter((s) => s.status === 'queued' && !rec.approved.has(s.id) && rec.items.has(s.id));
    const rowsWaiting = [...new Set(waiting.map((s) => rec.items.get(s.id)!.rowIndex))].sort((a, b) => a - b);
    const chosen = new Set('next' in p ? rowsWaiting.slice(0, p.next) : p.rowIndexes.filter((r) => rowsWaiting.includes(r)));
    const ids = waiting.filter((s) => chosen.has(rec.items.get(s.id)!.rowIndex)).map((s) => s.id);
    if (ids.length === 0) return { code: 'nothing-to-render', message: 'Those rows have no video waiting to be rendered.' };
    for (const id of ids) rec.approved.add(id);
    run(rec, ids);
    return null;
  };
  /** `render-rows`: the person approves rows that have a project but no video yet. They render one at a time, like every other row. */
  const handleRenderRows = (v: Extract<VerifyResult, { ok: true }>, p: PayloadByType['render-rows'], target: ReplyTarget) => {
    const rec = batches.get(v.message.batchId);
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rec || rec.origin !== v.origin) return sendError(to, 'unknown-batch', 'No such batch.');
    rec.target = target;
    const failed = doRenderRows(rec, p);
    if (failed) sendError(rec, failed.code, failed.message);
  };

  /** Answers a `status` request with the batch's current progress, or `unknown-batch` (the host was reloaded or never had it). */
  const handleStatus = (v: Extract<VerifyResult, { ok: true }>, target: ReplyTarget) => {
    const rec = batches.get(v.message.batchId);
    const to = { target, appId: v.message.appId, batchId: v.message.batchId };
    if (!rec || rec.origin !== v.origin) return sendError(to, 'unknown-batch', 'No such batch.');
    rec.target = target;
    const rendering = rec.queue.items().find((s) => s.status === 'rendering');
    const item = rendering ? rec.items.get(rendering.id) : undefined;
    sendProgress(rec, rec.running || rec.saving ? 'running' : rec.cancelled ? 'cancelled' : 'finished', rendering && item ? { item, progress: rendering.progress } : undefined);
  };

  /** Feed a window `message` event. Never throws. */
  async function handleEvent(event: { origin: string; data: unknown; source?: unknown }): Promise<void> {
    let result: VerifyResult;
    try { result = await rt.verifier.verify({ origin: event.origin, data: event.data }); } catch { return; }
    const target: ReplyTarget = { source: event.source, origin: event.origin };
    if (!result.ok) {
      rt.onEvent?.({ kind: 'rejected', code: result.code, detail: result.detail, origin: event.origin });
      // Answer only an allowed origin, and only when the envelope identifies itself well enough to address the reply.
      const d = event.data;
      if (rt.verifier.isOriginAllowed(event.origin) && result.code !== 'replay' && isRecord(d) && (d.appId === 'smartvid' || d.appId === 'go') && typeof d.batchId === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(d.batchId)) {
        sendError({ target, appId: d.appId, batchId: d.batchId }, result.code, 'The message was refused.', false);
      }
      return;
    }
    try {
      const m = result.message;
      if (m.type === 'hello') await handleHello(result, target);
      else if (m.type === 'start-batch') await handleStart(result, m.payload, target);
      else if (m.type === 'cancel') handleCancel(result, target);
      else if (m.type === 'retry-row') handleRetry(result, m.payload, target);
      else if (m.type === 'render-rows') handleRenderRows(result, m.payload, target);
      else if (m.type === 'status') handleStatus(result, target);
      else if (m.type === 'channels.request') await handleChannels(result, target);
      else if (m.type === 'publish.request') await handlePublish(result, m.payload, target);
      else if (m.type === 'action.request') await handleAction(result, m.payload, target);
    } catch {
      sendError({ target, appId: result.message.appId, batchId: result.message.batchId }, 'internal-error', 'The request failed.', false);
    }
  }

  return {
    handleEvent,
    /** Listen on a window (browser). Returns the detach function. */
    attach(win: { addEventListener(type: 'message', fn: (e: MessageEvent) => void): void; removeEventListener(type: 'message', fn: (e: MessageEvent) => void): void }): () => void {
      const fn = (e: MessageEvent) => { void handleEvent({ origin: e.origin, data: e.data, source: e.source }); };
      win.addEventListener('message', fn);
      return () => win.removeEventListener('message', fn);
    },
    /** Resolves when no batch is rendering (tests, shutdown). */
    async whenIdle(): Promise<void> { await Promise.all([...batches.values()].map((b) => b.done)); },
    /** Stop everything and release blob URLs. */
    dispose(): void {
      channelsInFlight?.abort.abort();
      publishInFlight?.abort();
      for (const rec of batches.values()) {
        rec.cancelled = true;
        rec.saving?.abort();
        if (rec.running) rec.queue.cancel();
        for (const url of rec.blobUrls) rt.revokeObjectUrl?.(url);
        rec.blobUrls.length = 0;
      }
    },
    batchIds: () => [...batches.keys()],
    /**
     * The host page's own controls for a batch it holds (the batch panel next to the dialog; also a batch resumed after a reload, which has
     * no dialog). Same rules and the same code path as the verified `cancel` / `retry-row` / `render-rows` messages, minus the token: the
     * caller is the host page itself, never another window.
     */
    control: {
      has: (batchId: string) => batches.has(batchId),
      /** True while ANY batch is rendering or saving its projects: only one runs at a time (the renderer is single-flight). */
      busy: () => [...batches.values()].some((b) => b.running || b.saving),
      /** True while this batch is rendering or saving its projects. */
      running: (batchId: string) => { const rec = batches.get(batchId); return !!rec && (rec.running || !!rec.saving) },
      cancel: (batchId: string): { ok: boolean; error?: string } => { const rec = batches.get(batchId); if (!rec) return { ok: false, error: 'No such batch.' }; doCancel(rec); return { ok: true }; },
      retry: (batchId: string, p: PayloadByType['retry-row']): { ok: boolean; error?: string } => { const rec = batches.get(batchId); if (!rec) return { ok: false, error: 'No such batch.' }; const e = doRetry(rec, p); return e ? { ok: false, error: e.message } : { ok: true }; },
      renderRows: (batchId: string, p: PayloadByType['render-rows']): { ok: boolean; error?: string } => { const rec = batches.get(batchId); if (!rec) return { ok: false, error: 'No such batch.' }; const e = doRenderRows(rec, p); return e ? { ok: false, error: e.message } : { ok: true }; },
    },
  };
}

export type RenderBridgeHost = ReturnType<typeof createRenderBridgeHost>;
