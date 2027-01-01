/**
 * SmartVideo <-> Postmill rendering bridge: wire protocol, content guard and replay cache.
 *
 * Framework-agnostic and dependency-free so the SAME file runs in the host app (smartvid.app / go.smartvid.app), in the
 * Postmill iframe/window (copied in by services/postmill/patches/0002-*.patch) and under vitest.
 *
 * Two windows talk over `window.postMessage`:
 *   Postmill (Bulk Create dialog)  --hello / start-batch / cancel / retry-row-->  Host app (renders the videos)
 *   Postmill (Bulk Create dialog)  <--capabilities / progress / row-done / error--  Host app
 *
 * Every message is one envelope: `{ v, type, appId, batchId, nonce, expiresAt, token?, payload }`.
 *  - `appId`     'smartvid' | 'go'. Selects the host's origin allow-list and token key.
 *  - `batchId`   chosen by Postmill per dialog session; every message of a batch carries it and the token is bound to it.
 *  - `nonce`     single use (replay cache) and `expiresAt` (ms epoch, at most MAX_MESSAGE_TTL_MS ahead) bound the lifetime.
 *  - `token`     Postmill -> host messages other than `hello` carry the short-lived scoped token the host issued in
 *                `capabilities` (see token.ts).
 *
 * What may never cross the bridge (either direction): API keys / secrets (by key name and by value shape), functions, symbols,
 * class instances, prototype-pollution keys, and any URL whose scheme is not allowed. Postmill -> host allows only https URLs;
 * host -> Postmill also allows `blob:` (a rendered video handed back as a blob URL, see `RowDelivery`).
 *
 * Result delivery (host -> Postmill, `row-done.payload.delivery`):
 *  - `uploaded`  the host uploaded the MP4 through its EXISTING storage (uploadPersonalizationAsset: durable https URL) and
 *                sends only that https URL. This is the only form another origin (Postmill) can actually open.
 *                It may also carry `downloadUrl`: a same-origin https URL on which the STORAGE SERVER itself answers with
 *                `Content-Disposition: attachment` (e.g. a Supabase public object URL with `?download=<name>`), so a plain link
 *                downloads the file with no CORS involved. Without it the dialog tries a CORS `fetch` and falls back to "Open".
 *  - `blob-url`  fallback when the host has no uploader: a `blob:` URL created in the HOST window. Blob URLs are scoped to the
 *                creating origin, so Postmill (a different origin) can display the row as "rendered" but cannot fetch it; the
 *                host window keeps the file and offers the download. Never base64 file contents over postMessage.
 */

export const BRIDGE_PROTOCOL_VERSION = 1 as const;
export const BRIDGE_AUDIENCE = 'smartvideo-render-bridge';
export const BRIDGE_APP_IDS = ['smartvid', 'go'] as const;
export type BridgeAppId = (typeof BRIDGE_APP_IDS)[number];

export const POSTMILL_TO_HOST = ['hello', 'start-batch', 'cancel', 'retry-row', 'render-rows', 'status', 'channels.request', 'publish.request', 'action.request'] as const;
export const HOST_TO_POSTMILL = ['capabilities', 'progress', 'row-done', 'projects', 'error', 'channels.snapshot', 'publish.approval', 'action.approval'] as const;
export type PostmillToHostType = (typeof POSTMILL_TO_HOST)[number];
export type HostToPostmillType = (typeof HOST_TO_POSTMILL)[number];
export type BridgeMessageType = PostmillToHostType | HostToPostmillType;
export type BridgeDirection = 'to-host' | 'to-postmill';

/** Messages older than this (or expiring further ahead than this) are refused. */
export const MAX_MESSAGE_TTL_MS = 60_000;
export const MAX_BRIDGE_ROWS = 200;
export const MAX_CELL_LENGTH = 2048;
const MAX_PAYLOAD_NODES = 20_000;
const MAX_PAYLOAD_DEPTH = 8;
const MAX_PAYLOAD_JSON_BYTES = 2 * 1024 * 1024;

export type FactoryModeId = 'free' | 'hybrid' | 'full';
export const VIDEO_ASPECTS = ['16:9', '9:16', '1:1'] as const;
export type VideoAspect = (typeof VIDEO_ASPECTS)[number];

/** Mirrors `FieldTarget` in bulkVideoFactory.ts (hostAdapters.ts asserts the two stay in step at compile time). */
export type VideoFieldTarget =
  | 'businessName' | 'headline' | 'offer' | 'cta' | 'phone' | 'website' | 'contactExtra'
  | 'logoUrl' | 'productUrl' | 'serviceUrl' | 'backgroundUrl' | 'audioUrl'
  | 'primaryColor' | 'accentColor' | 'textColor';
export type VideoFieldKind = 'text' | 'image' | 'video' | 'audio' | 'color';
export interface BridgeField { target: VideoFieldTarget; label: string; kind: VideoFieldKind; required: boolean }

export const VIDEO_FIELDS: readonly BridgeField[] = [
  { target: 'businessName', label: 'Business name', kind: 'text', required: true },
  { target: 'headline', label: 'Headline', kind: 'text', required: false },
  { target: 'offer', label: 'Offer', kind: 'text', required: false },
  { target: 'cta', label: 'Call to action', kind: 'text', required: false },
  { target: 'phone', label: 'Phone', kind: 'text', required: false },
  { target: 'website', label: 'Website', kind: 'text', required: false },
  { target: 'contactExtra', label: 'Extra contact line', kind: 'text', required: false },
  { target: 'logoUrl', label: 'Logo image', kind: 'image', required: false },
  { target: 'productUrl', label: 'Product image', kind: 'image', required: false },
  { target: 'serviceUrl', label: 'Service image', kind: 'image', required: false },
  { target: 'backgroundUrl', label: 'Background video or image', kind: 'video', required: false },
  { target: 'audioUrl', label: 'Audio track', kind: 'audio', required: false },
  { target: 'primaryColor', label: 'Primary color', kind: 'color', required: false },
  { target: 'accentColor', label: 'Accent color', kind: 'color', required: false },
  { target: 'textColor', label: 'Text color', kind: 'color', required: false },
];
const FIELD_TARGETS = new Set<string>(VIDEO_FIELDS.map((f) => f.target));
export const isVideoFieldTarget = (v: unknown): v is VideoFieldTarget => typeof v === 'string' && FIELD_TARGETS.has(v);

/**
 * Why the host could not sign a spend authorization although the person approved paid generation (patch 0148). Only a short code, never an
 * amount: the dialog turns it into a plain sentence next to the disabled Hybrid and Full. Unknown codes are dropped by the host adapter.
 */
export const SPEND_REFUSED_CODES = ['daily_cap', 'monthly_cap', 'ledger_unavailable'] as const;
export type SpendRefusedCode = (typeof SPEND_REFUSED_CODES)[number];
export const isSpendRefusedCode = (v: unknown): v is SpendRefusedCode => typeof v === 'string' && (SPEND_REFUSED_CODES as readonly string[]).includes(v);

/** Proof that the person approved paid generation. Without one, Hybrid and Full stay disabled (UI) and refused (host). */
export interface SpendAuthorization { approved: true; maxJobs: number; maxSpendUsd: number; authorizationId?: string }
export function isSpendAuthorization(v: unknown): v is SpendAuthorization {
  if (!isRecord(v)) return false;
  return v.approved === true
    && Number.isInteger(v.maxJobs) && (v.maxJobs as number) > 0 && (v.maxJobs as number) <= 10_000
    && typeof v.maxSpendUsd === 'number' && Number.isFinite(v.maxSpendUsd) && v.maxSpendUsd > 0
    && (v.authorizationId === undefined || (typeof v.authorizationId === 'string' && v.authorizationId.length <= 128));
}

// ---- Payloads -------------------------------------------------------------------------------------------------------

export interface HelloPayload { client: string; protocol: 1 }
export interface CapabilitiesPayload {
  /** Short-lived scoped token (token.ts). Echoed on every following Postmill -> host message. */
  token: string;
  tokenExpiresAt: number;
  aspectRatios: VideoAspect[];
  modes: { free: true; hybrid: boolean; full: boolean };
  fields: BridgeField[];
  masters: Array<{ id: string; label: string }>;
  maxRows: number;
  spendAuthorization?: SpendAuthorization;
  /** Set only when no `spendAuthorization` could be issued for a known reason (a spend cap was reached). Explains the disabled paid modes. */
  spendRefused?: SpendRefusedCode;
  /**
   * Optional protocol extensions this host understands (additive; an older host omits it and the dialog then does not use them):
   * `status` (answers a `status` request with the batch's progress or `unknown-batch`), `retry-all` (`retry-row {all:true}`),
   * `projects` (the host saves one editable SmartVideo project per row and reports them in `projects` messages) and
   * `render-rows` (a batch started with `renderFirst` renders only that many rows now; `render-rows` approves more later).
   */
  features?: string[];
}
export const HOST_FEATURES = ['status', 'retry-all', 'projects', 'render-rows'] as const;
export interface StartBatchPayload {
  masterId: string;
  mode: FactoryModeId;
  aspectRatios: VideoAspect[];
  /** Mapped columns: row key -> video field. The dialog sends rows already keyed by field, so this is the identity map. */
  fieldMap: Record<string, VideoFieldTarget | null>;
  rows: Array<Record<string, string>>;
  nameBase?: string;
  /**
   * Needs the host's `render-rows` feature. Render only the first N ready rows now (0 = create the projects and render nothing);
   * the person approves the rest later with `render-rows`. Omitted = render every row (the original behaviour).
   */
  renderFirst?: number;
  /** Host-internal (a batch resumed after a reload): the exact row indexes that were already approved for rendering. */
  renderRows?: number[];
}
export type BatchState = 'accepted' | 'running' | 'finished' | 'cancelled' | 'idle';
export interface BatchCounts {
  rows: number; ready: number; invalid: number; duplicates: number; rendered: number; failed: number; cancelled: number;
  /** Approved for rendering and not rendered yet. */
  queued: number;
  /** Have a project but wait for the person to approve rendering (`render-rows`). Absent from an older host. */
  awaiting?: number;
}
export interface ProgressPayload {
  state: BatchState;
  counts: BatchCounts;
  current?: { rowIndex: number; aspect: VideoAspect; progress: number; label: string };
}
export type RowStatus = 'done' | 'failed' | 'invalid' | 'cancelled';
export type RowDelivery =
  | { kind: 'uploaded'; url: string; /** Same-origin https URL that the storage server serves as an attachment; see the header. */ downloadUrl?: string; mimeType: string; extension: string; bytes: number }
  | { kind: 'blob-url'; url: string; mimeType: string; extension: string; bytes: number };
export interface RowDonePayload {
  rowIndex: number;
  /** null for a row-level result that has no video (an invalid row). */
  aspect: VideoAspect | null;
  status: RowStatus;
  label: string;
  error?: string;
  issues?: Array<{ column: string; message: string }>;
  delivery?: RowDelivery;
}
/** Approve rows that have a project but no video yet: the next N waiting rows in row order, or exactly these rows (needs the `render-rows` feature). */
export type RenderRowsPayload = { next: number } | { rowIndexes: number[] };
/** One editable SmartVideo project the host saved for a row (or why it could not). `projectUrl` opens it in the SmartVideo editor. */
export interface ProjectItem {
  rowIndex: number; label: string; aspects: VideoAspect[]; projectId: string | null; projectUrl: string | null; error?: string;
  /** The row renders now (the person approved it, or every row does). false = it only has a project and waits for `render-rows`. */
  approved: boolean;
}
export interface ProjectsPayload {
  /** `saving`: more may follow; `done`: the host has finished creating projects for this batch. */
  state: 'saving' | 'done';
  total: number;
  created: number;
  failed: number;
  /** Only the items that are new since the last `projects` message (the dialog merges them by `rowIndex`). */
  items: ProjectItem[];
}
/** One row (`rowIndex`, optionally one `aspect`) or, with `all`, every failed or cancelled row (needs the `retry-all` feature). */
export type RetryRowPayload = { rowIndex: number; aspect?: VideoAspect } | { all: true };
export interface ErrorPayload { code: string; message: string; rowIndex?: number; fatal: boolean }

// ---- Channel snapshot (AG-01: the agent's `integrationList` reads the customer's MuAPI-connected accounts) --------------
// Not a batch: the batchId slot of the envelope carries a one-off id. The host reads MuAPI with the customer's own key, which never
// crosses the bridge; only account ids, platforms and names do. services/postmill/muapi/src/publish/channelRows.ts owns the
// canonical lists; test/channelsProtocol.test.ts fails if these copies drift from it.
export const CHANNEL_SYNC_STATUSES = ['ok', 'empty', 'no_key', 'rate_limited', 'provider_error', 'unauthorized'] as const;
export type ChannelSyncStatus = (typeof CHANNEL_SYNC_STATUSES)[number];
export const CHANNEL_PLATFORM_IDS = ['youtube', 'instagram', 'tiktok', 'facebook', 'linkedin', 'pinterest', 'threads', 'x'] as const;
export type ChannelPlatformId = (typeof CHANNEL_PLATFORM_IDS)[number];
export const MAX_CHANNEL_ACCOUNTS = 200;
export const CHANNEL_REQUEST_REASONS = ['load', 'refresh'] as const;
export interface ChannelsRequestPayload { reason: (typeof CHANNEL_REQUEST_REASONS)[number] }
export interface ChannelAccountPayload { id: string; platform: ChannelPlatformId; name?: string; usable: boolean }
export interface ChannelsSnapshotPayload {
  status: ChannelSyncStatus;
  /** Empty unless `status` is `ok`, and never empty for `ok`. */
  accounts: ChannelAccountPayload[];
  /** MuAPI entries the host skipped (unknown platform, no id, duplicates, over the cap). */
  ignored: number;
  /** ISO-8601, when the host got MuAPI's answer. */
  fetchedAt: string;
}

// ---- Thread publish (PORT-FIX-02 phase 2b, patch 0072) ---------------------------------------------------------------------------
// A thread (or a post with a first comment) is still a Publish Now: the SAME `publish.request` carries the server's thread preview
// (`kind: 'thread'`, every part in order; nativeActionContent.ts owns the shape and the hash) and the host answers with ONE host-signed
// `thread_native` approval over all of it (`publish.approval`, with `itemCount`).
export const PUBLISH_THREAD_CONTENT_KEYS = ['v', 'kind', 'tenantId', 'organizationId', 'provider', 'integrationId', 'postId', 'targetId', 'items'] as const;
export const PUBLISH_THREAD_ITEM_KEYS = ['id', 'content', 'media', 'settings'] as const;
export const PUBLISH_THREAD_MAX_ITEMS = 25;
export const THREAD_APPROVAL_DOC_ACTION = 'thread_native';

// ---- Native Publish Now approval (PUB-02: Bluesky publishes through Postmill itself, never without a person's approval) ------
// Not a batch: the batchId slot carries a one-off request id. Postmill sends the post as ITS SERVER stored it (the preview the server
// built, with the server's content hash); the host shows it to the person, who must press the button. The host answers with the
// host-signed approval, or `declined` / `failed`. The approval is useless without the server recomputing the hash from its own database.
// services/postmill/muapi/src/publish/nativeContent.ts owns the content shape and the hash.
export interface PublishRequestPayload {
  /** Postmill's server-built content (see nativeContent.ts). The host rebuilds and re-hashes it; it never trusts this hash. */
  content: Record<string, unknown>;
  contentHash: string;
  display?: { accountName?: string; accountHandle?: string };
}
export type PublishApprovalPayload =
  | { outcome: 'approved'; approval: Record<string, unknown> }
  | { outcome: 'declined' }
  | { outcome: 'failed'; code: string; message: string };
// ---- Native ACTION approval (PORT-FIX-02 phase 2c, patch 0073: approved remote delete of ONE published post) ------------------
// Same shape as the publish exchange: the batchId slot carries a one-off request id, Postmill sends what ITS SERVER built (the delete
// preview with the server's content hash), the host shows the person the platform account and the remote post, and answers with the
// host-signed ACTION approval (services/postmill/muapi/src/publish/nativeActionContent.ts owns the content and the hash). `delete` is the
// only action the host accepts here today; reply, like and thread have their own slices and stay refused ('bad action.request').
// A Bluesky post id is an `at://` URI, so these two message types (and only these) may carry the `at` scheme.
export const NATIVE_ACTION_REQUEST_KINDS = ['delete'] as const;
export type NativeActionRequestKind = (typeof NATIVE_ACTION_REQUEST_KINDS)[number];
export interface ActionRequestPayload {
  action: NativeActionRequestKind;
  /** Postmill's server-built action content (see nativeActionContent.ts). The host rebuilds and re-hashes it; it never trusts this hash. */
  content: Record<string, unknown>;
  contentHash: string;
  display?: { accountName?: string; accountHandle?: string };
}
export type ActionApprovalPayload =
  | { outcome: 'approved'; approval: Record<string, unknown> }
  | { outcome: 'declined' }
  | { outcome: 'failed'; code: string; message: string };
export const ACTION_CONTENT_KEYS = ['v', 'kind', 'tenantId', 'organizationId', 'provider', 'integrationId', 'postId', 'targetId', 'settings'] as const;
/** The `action` of the approval document the host signs for each request kind (nativeActionContent.ts NATIVE_ACTION_APPROVAL_ACTIONS). */
export const ACTION_APPROVAL_DOC_ACTIONS: Readonly<Record<NativeActionRequestKind, string>> = Object.freeze({ delete: 'delete_native' });
export const PUBLISH_CONTENT_KEYS = ['v', 'tenantId', 'organizationId', 'provider', 'integrationId', 'postId', 'content', 'media', 'settings'] as const;

export interface PayloadByType {
  hello: HelloPayload;
  capabilities: CapabilitiesPayload;
  'start-batch': StartBatchPayload;
  progress: ProgressPayload;
  'row-done': RowDonePayload;
  cancel: Record<string, never>;
  'retry-row': RetryRowPayload;
  'render-rows': RenderRowsPayload;
  projects: ProjectsPayload;
  /** Asks the host for the batch's current progress. Answered with `progress`, or `error` `unknown-batch` when the host has no such batch. */
  status: Record<string, never>;
  error: ErrorPayload;
  /** Asks the host to read the customer's connected MuAPI accounts. Answered with `channels.snapshot`, or `error`. Needs no token (like `hello`); the origin allow-list is the gate. */
  'channels.request': ChannelsRequestPayload;
  'channels.snapshot': ChannelsSnapshotPayload;
  /** Asks the host to show the person ONE native post and, if they approve, return the host-signed approval. Tokenless like `hello`; the origin allow-list, envelope, replay and rate checks apply, and the person's click is the gate. */
  'publish.request': PublishRequestPayload;
  'publish.approval': PublishApprovalPayload;
  /** Asks the host to show the person ONE native action (remote delete) and, if they approve, return the host-signed action approval. Gates as `publish.request`. */
  'action.request': ActionRequestPayload;
  'action.approval': ActionApprovalPayload;
}

export interface BridgeEnvelope<T extends BridgeMessageType = BridgeMessageType> {
  v: typeof BRIDGE_PROTOCOL_VERSION;
  type: T;
  appId: BridgeAppId;
  batchId: string;
  nonce: string;
  /** ms epoch. */
  expiresAt: number;
  token?: string;
  payload: PayloadByType[T];
}
export type BridgeMessage = { [T in BridgeMessageType]: BridgeEnvelope<T> }[BridgeMessageType];

export type BridgeErrorCode =
  | 'bad-origin' | 'bad-envelope' | 'bad-version' | 'unknown-type' | 'bad-direction' | 'unknown-app' | 'forbidden-content'
  | 'expired' | 'expiry-too-far' | 'bad-nonce' | 'bad-batch-id' | 'bad-payload' | 'replay' | 'nonce-cache-full'
  | 'missing-token' | 'bad-token' | 'token-expired' | 'token-ttl-too-long' | 'token-scope' | 'token-batch-mismatch' | 'token-origin-mismatch'
  | 'rate-limited';

// ---- Small helpers --------------------------------------------------------------------------------------------------

export function isRecord(v: unknown): v is Record<string, unknown> {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  return proto === Object.prototype || proto === null;
}
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
/** True when a `kind: 'thread'` publish content is NOT well formed (only whitelisted keys, 2 to 25 parts, bounded text and media). */
const badThreadContent = (c: Record<string, unknown>): boolean => {
  if (Object.keys(c).some((k) => !(PUBLISH_THREAD_CONTENT_KEYS as readonly string[]).includes(k))) return true;
  if (!Array.isArray(c.items) || c.items.length < 2 || c.items.length > PUBLISH_THREAD_MAX_ITEMS) return true;
  return c.items.some((it) =>
    !isRecord(it) || Object.keys(it).some((k) => !(PUBLISH_THREAD_ITEM_KEYS as readonly string[]).includes(k)) || !str(it.id, 120)
    || typeof it.content !== 'string' || it.content.length > 20_000 || typeof it.settings !== 'string' || it.settings.length > 4_000
    || !Array.isArray(it.media) || it.media.length > 16
    || it.media.some((m) => !isRecord(m) || Object.keys(m).some((k) => k !== 'path' && k !== 'alt') || !str(m.path, 2_000) || typeof m.alt !== 'string' || m.alt.length > 2_000));
};
const isAspect = (v: unknown): v is VideoAspect => typeof v === 'string' && (VIDEO_ASPECTS as readonly string[]).includes(v);
const isMode = (v: unknown): v is FactoryModeId => v === 'free' || v === 'hybrid' || v === 'full';
const BATCH_ID = /^[A-Za-z0-9_-]{8,64}$/;
const NONCE = /^[A-Za-z0-9_-]{16,64}$/;

export function randomId(bytes = 18): string {
  const buf = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(buf);
  let bin = '';
  for (const b of buf) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---- Content guard --------------------------------------------------------------------------------------------------

export interface GuardViolation { code: 'function' | 'secret-key' | 'secret-value' | 'bad-scheme' | 'bad-structure' | 'too-large'; path: string }

/** Key names (lower-cased, punctuation removed) that mark a credential. */
const SECRET_KEY_PARTS = ['apikey', 'secret', 'password', 'passwd', 'bearer', 'privatekey', 'accesstoken', 'refreshtoken',
  'sessiontoken', 'authtoken', 'idtoken', 'muapikey', 'openaikey', 'credential'];
/** Key names that are a credential only when they are the whole name (so `spendAuthorization` is fine, `Authorization` is not). */
const SECRET_KEY_EXACT = new Set(['token', 'key', 'auth', 'authorization', 'proxyauthorization', 'cookie', 'setcookie']);
const SECRET_VALUE_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{20,}/, // OpenAI / Anthropic style
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/i,
  /\bBasic\s+[A-Za-z0-9+/=]{16,}/,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/, // a JWT (only allowed where a token is expected)
  /AKIA[0-9A-Z]{16}/, // AWS access key id
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/, // GitHub
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/, // Slack
  /\bAIza[0-9A-Za-z_-]{30,}/, // Google API key
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/, // Stripe
];
/** A credential smuggled in a URL query / fragment. */
const SECRET_URL_PARAM = /[?&#;](?:api[-_]?key|apikey|x-api-key|access[-_]?token|auth[-_]?token|client[-_]?secret|secret|password|passwd|bearer|authorization)=/i;
const SCHEME_STRIP = new RegExp('[\\u0000-\\u0020\\u007f-\\u00a0\\u1680\\u180e\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u2064\\u3000\\ufeff]', 'g');
const DANGEROUS_SCHEMES = new Set(['javascript', 'vbscript', 'data', 'file', 'blob', 'ftp', 'http', 'ws', 'wss', 'about', 'chrome', 'intent', 'filesystem', 'view-source']);

/** The scheme of a string that is (or tries to look like) a URL, or null for plain text. Tolerates `java\tscript:` tricks. */
export function urlSchemeOf(s: string): string | null {
  const head = s.slice(0, 96).replace(SCHEME_STRIP, '');
  const m = /^([a-z][a-z0-9+.-]*):/i.exec(head);
  if (!m) return null;
  const scheme = m[1].toLowerCase();
  if (DANGEROUS_SCHEMES.has(scheme) || head.slice(m[0].length).startsWith('//')) return scheme;
  return null;
}

const normKey = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, '');
const isSecretKey = (k: string) => {
  const n = normKey(k);
  return SECRET_KEY_EXACT.has(n) || SECRET_KEY_PARTS.some((p) => n.includes(p));
};

export interface GuardOptions {
  /** Schemes (without colon) a URL-like string may use. */
  allowedSchemes: readonly string[];
  /** Exact payload paths where a token-shaped value under a `token` key is expected, e.g. `payload.token`. */
  tokenPaths?: readonly string[];
}

/**
 * Walk a payload and return the first thing that must never cross the bridge, or null. Iterative (no recursion limit),
 * bounded in depth and node count, and strict about object shapes: only plain objects, arrays, strings, finite numbers,
 * booleans and null are allowed.
 */
export function findForbiddenContent(root: unknown, rootPath: string, opts: GuardOptions): GuardViolation | null {
  const tokenPaths = new Set(opts.tokenPaths ?? []);
  const schemes = new Set(opts.allowedSchemes.map((s) => s.toLowerCase()));
  const stack: Array<{ v: unknown; path: string; depth: number }> = [{ v: root, path: rootPath, depth: 0 }];
  let nodes = 0;
  while (stack.length) {
    const { v, path, depth } = stack.pop()!;
    if (++nodes > MAX_PAYLOAD_NODES || depth > MAX_PAYLOAD_DEPTH) return { code: 'too-large', path };
    const t = typeof v;
    if (v === null || t === 'boolean') continue;
    if (t === 'function' || t === 'symbol') return { code: 'function', path };
    if (t === 'undefined') continue; // an omitted optional field that structured clone kept as undefined
    if (t === 'bigint') return { code: 'bad-structure', path };
    if (t === 'number') { if (!Number.isFinite(v as number)) return { code: 'bad-structure', path }; continue; }
    if (t === 'string') {
      const s = v as string;
      const tokenOk = tokenPaths.has(path);
      if (!tokenOk && SECRET_VALUE_PATTERNS.some((re) => re.test(s))) return { code: 'secret-value', path };
      if (SECRET_URL_PARAM.test(s)) return { code: 'secret-value', path };
      const scheme = urlSchemeOf(s);
      if (scheme !== null && !schemes.has(scheme)) return { code: 'bad-scheme', path };
      continue;
    }
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) stack.push({ v: v[i], path: `${path}[${i}]`, depth: depth + 1 });
      continue;
    }
    if (!isRecord(v)) return { code: 'bad-structure', path }; // class instance, Blob, Map, Date, ...
    for (const key of Object.keys(v)) {
      const childPath = `${path}.${key}`;
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') return { code: 'bad-structure', path: childPath };
      const desc = Object.getOwnPropertyDescriptor(v, key);
      if (desc && (desc.get || desc.set)) return { code: 'function', path: childPath };
      if (isSecretKey(key) && !tokenPaths.has(childPath)) return { code: 'secret-key', path: childPath };
      stack.push({ v: v[key], path: childPath, depth: depth + 1 });
    }
  }
  return null;
}

// ---- Payload validation ---------------------------------------------------------------------------------------------

const isCounts = (c: unknown): c is BatchCounts => isRecord(c)
  && ['rows', 'ready', 'invalid', 'duplicates', 'rendered', 'failed', 'cancelled', 'queued'].every((k) => Number.isInteger(c[k]) && (c[k] as number) >= 0)
  && (c.awaiting === undefined || (Number.isInteger(c.awaiting) && (c.awaiting as number) >= 0));
const originOf = (url: string): string | null => { try { return new URL(url).origin; } catch { return null; } };
const isDelivery = (d: unknown): d is RowDelivery => {
  if (!isRecord(d) || !str(d.url, 4096) || !str(d.mimeType, 100) || !str(d.extension, 10)) return false;
  if (!Number.isInteger(d.bytes) || (d.bytes as number) < 0) return false;
  const scheme = urlSchemeOf(d.url as string);
  if (d.downloadUrl !== undefined) {
    // Only an uploaded file can have one, and it must be https on the very same origin as the file (never a third party).
    if (d.kind !== 'uploaded' || !str(d.downloadUrl, 4096) || urlSchemeOf(d.downloadUrl as string) !== 'https' || originOf(d.downloadUrl as string) === null
      || originOf(d.downloadUrl as string) !== originOf(d.url as string)) return false;
  }
  return (d.kind === 'uploaded' && scheme === 'https') || (d.kind === 'blob-url' && scheme === 'blob');
};

/** Returns an error text for a malformed payload, or null. Pure shape validation; secrets and schemes are `findForbiddenContent`. */
export function validatePayload(type: BridgeMessageType, p: unknown): string | null {
  if (!isRecord(p)) return 'payload must be an object';
  switch (type) {
    case 'hello':
      return str(p.client, 64) && p.protocol === 1 ? null : 'bad hello';
    case 'cancel':
      return Object.keys(p).length === 0 ? null : 'cancel takes no payload';
    case 'status':
      return Object.keys(p).length === 0 ? null : 'status takes no payload';
    case 'channels.request':
      return Object.keys(p).length === 1 && (CHANNEL_REQUEST_REASONS as readonly unknown[]).includes(p.reason) ? null : 'bad channels.request';
    case 'channels.snapshot': {
      if (Object.keys(p).some((k) => !['status', 'accounts', 'ignored', 'fetchedAt'].includes(k))) return 'bad channels.snapshot';
      if (!(CHANNEL_SYNC_STATUSES as readonly unknown[]).includes(p.status)) return 'bad channel status';
      if (!Number.isInteger(p.ignored) || (p.ignored as number) < 0 || (p.ignored as number) > 100_000) return 'bad ignored count';
      if (!str(p.fetchedAt, 40) || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(p.fetchedAt as string) || Number.isNaN(Date.parse(p.fetchedAt as string))) return 'bad fetchedAt';
      if (!Array.isArray(p.accounts) || p.accounts.length > MAX_CHANNEL_ACCOUNTS) return `accounts must be at most ${MAX_CHANNEL_ACCOUNTS}`;
      if ((p.status === 'ok') !== (p.accounts.length > 0)) return 'accounts must be non-empty exactly when status is ok';
      const ids = new Set<string>();
      for (const a of p.accounts) {
        if (!isRecord(a) || Object.keys(a).some((k) => !['id', 'platform', 'name', 'usable'].includes(k))) return 'bad channel account';
        if (!str(a.id, 128) || ids.has(a.id as string) || !(CHANNEL_PLATFORM_IDS as readonly unknown[]).includes(a.platform) || typeof a.usable !== 'boolean') return 'bad channel account';
        if (a.name !== undefined && !(typeof a.name === 'string' && a.name.length > 0 && a.name.length <= 120)) return 'bad channel account name';
        ids.add(a.id as string);
      }
      return null;
    }
    case 'publish.request': {
      if (Object.keys(p).some((k) => !['content', 'contentHash', 'display'].includes(k))) return 'bad publish.request';
      if (!isRecord(p.content) || (p.content.kind === 'thread' ? badThreadContent(p.content) : Object.keys(p.content).some((k) => !(PUBLISH_CONTENT_KEYS as readonly string[]).includes(k)))) return 'bad publish content';
      if (typeof p.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(p.contentHash)) return 'bad contentHash';
      if (p.display !== undefined && !(isRecord(p.display) && Object.keys(p.display).every((k) => ['accountName', 'accountHandle'].includes(k)) && Object.values(p.display).every((v) => typeof v === 'string' && v.length <= 200))) return 'bad display';
      return null;
    }
    case 'action.request': {
      if (Object.keys(p).some((k) => !['action', 'content', 'contentHash', 'display'].includes(k))) return 'bad action.request';
      if (!(NATIVE_ACTION_REQUEST_KINDS as readonly unknown[]).includes(p.action)) return 'bad action.request';
      if (!isRecord(p.content) || Object.keys(p.content).some((k) => !(ACTION_CONTENT_KEYS as readonly string[]).includes(k))) return 'bad action content';
      if (p.content.kind !== p.action) return 'bad action content';
      if (typeof p.contentHash !== 'string' || !/^[0-9a-f]{64}$/.test(p.contentHash)) return 'bad contentHash';
      if (p.display !== undefined && !(isRecord(p.display) && Object.keys(p.display).every((k) => ['accountName', 'accountHandle'].includes(k)) && Object.values(p.display).every((v) => typeof v === 'string' && v.length <= 200))) return 'bad display';
      return null;
    }
    case 'action.approval': {
      if (p.outcome === 'declined') return Object.keys(p).length === 1 ? null : 'bad action.approval';
      if (p.outcome === 'failed') return Object.keys(p).length === 3 && str(p.code, 64) && typeof p.message === 'string' && p.message.length <= 500 ? null : 'bad action.approval';
      if (p.outcome !== 'approved' || Object.keys(p).length !== 2 || !isRecord(p.approval)) return 'bad action.approval';
      const a = p.approval;
      const fields = ['action', 'provider', 'integrationId', 'organizationId', 'postId', 'targetId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'signature'];
      if (Object.keys(a).some((k) => !fields.includes(k)) || !fields.every((k) => str(a[k], 800))) return 'bad approval document';
      if (!Object.values(ACTION_APPROVAL_DOC_ACTIONS).includes(a.action as string)) return 'bad approval document';
      return null;
    }
    case 'publish.approval': {
      if (p.outcome === 'declined') return Object.keys(p).length === 1 ? null : 'bad publish.approval';
      if (p.outcome === 'failed') return Object.keys(p).length === 3 && str(p.code, 64) && typeof p.message === 'string' && p.message.length <= 500 ? null : 'bad publish.approval';
      if (p.outcome !== 'approved' || Object.keys(p).length !== 2 || !isRecord(p.approval)) return 'bad publish.approval';
      const a = p.approval;
      if (a.action === THREAD_APPROVAL_DOC_ACTION) {
        // One approval over every part of a thread: the publish document plus `targetId` (the head post) and `itemCount`, no `platforms`.
        const threadText = ['action', 'provider', 'integrationId', 'organizationId', 'postId', 'targetId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'signature'];
        if (Object.keys(a).some((k) => ![...threadText, 'itemCount'].includes(k)) || !threadText.every((k) => str(a[k], 800))) return 'bad approval document';
        if (!Number.isInteger(a.itemCount) || (a.itemCount as number) < 2 || (a.itemCount as number) > PUBLISH_THREAD_MAX_ITEMS) return 'bad approval document';
        return null;
      }
      const text = ['postId', 'provider', 'integrationId', 'organizationId', 'contentHash', 'approvedBy', 'approvedAt', 'expiresAt', 'action', 'signature'];
      if (Object.keys(a).some((k) => ![...text, 'platforms'].includes(k)) || !text.every((k) => str(a[k], 400))) return 'bad approval document';
      if (!Array.isArray(a.platforms) || a.platforms.length !== 1 || typeof a.platforms[0] !== 'string') return 'bad approval document';
      return null;
    }
    case 'retry-row':
      if (p.all !== undefined) return p.all === true && Object.keys(p).length === 1 ? null : 'bad retry-row';
      return Number.isInteger(p.rowIndex) && (p.rowIndex as number) >= 0 && (p.aspect === undefined || isAspect(p.aspect)) ? null : 'bad retry-row';
    case 'render-rows': {
      if (p.next !== undefined) return Object.keys(p).length === 1 && Number.isInteger(p.next) && (p.next as number) >= 1 && (p.next as number) <= MAX_BRIDGE_ROWS ? null : 'bad render-rows';
      return Object.keys(p).length === 1 && Array.isArray(p.rowIndexes) && p.rowIndexes.length >= 1 && p.rowIndexes.length <= MAX_BRIDGE_ROWS
        && p.rowIndexes.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < MAX_BRIDGE_ROWS) ? null : 'bad render-rows';
    }
    case 'projects': {
      if (p.state !== 'saving' && p.state !== 'done') return 'bad projects state';
      for (const k of ['total', 'created', 'failed']) if (!Number.isInteger(p[k]) || (p[k] as number) < 0 || (p[k] as number) > MAX_BRIDGE_ROWS) return 'bad projects counts';
      if (!Array.isArray(p.items) || p.items.length > MAX_BRIDGE_ROWS) return 'bad projects items';
      for (const i of p.items) {
        if (!isRecord(i) || !Number.isInteger(i.rowIndex) || (i.rowIndex as number) < 0 || typeof i.label !== 'string' || i.label.length > 300) return 'bad project item';
        if (!Array.isArray(i.aspects) || i.aspects.length > VIDEO_ASPECTS.length || !i.aspects.every(isAspect)) return 'bad project item aspects';
        if (!(i.projectId === null || str(i.projectId, 128)) || !(i.projectUrl === null || (str(i.projectUrl, 2048) && urlSchemeOf(i.projectUrl as string) === 'https'))) return 'bad project item link';
        if (i.error !== undefined && !(typeof i.error === 'string' && i.error.length <= 300)) return 'bad project item error';
        if (typeof i.approved !== 'boolean') return 'bad project item approved';
      }
      return null;
    }
    case 'start-batch': {
      if (!str(p.masterId, 128) || !isMode(p.mode)) return 'bad masterId or mode';
      if (!Array.isArray(p.aspectRatios) || p.aspectRatios.length === 0 || p.aspectRatios.length > VIDEO_ASPECTS.length
        || !p.aspectRatios.every(isAspect) || new Set(p.aspectRatios).size !== p.aspectRatios.length) return 'bad aspectRatios';
      if (!isRecord(p.fieldMap)) return 'bad fieldMap';
      const targets = Object.entries(p.fieldMap);
      if (targets.length === 0 || targets.length > VIDEO_FIELDS.length) return 'bad fieldMap';
      const seen = new Set<string>();
      for (const [key, target] of targets) {
        if (target === null) continue;
        if (!isVideoFieldTarget(target) || seen.has(target)) return 'fieldMap targets must be known and unique';
        seen.add(target);
        if (key.length > 64) return 'fieldMap key too long';
      }
      if (!Array.isArray(p.rows) || p.rows.length === 0 || p.rows.length > MAX_BRIDGE_ROWS) return `rows must be 1..${MAX_BRIDGE_ROWS}`;
      for (const row of p.rows) {
        if (!isRecord(row)) return 'every row must be an object';
        const entries = Object.entries(row);
        if (entries.length > 64) return 'row has too many columns';
        for (const [k, v] of entries) if (k.length > 64 || typeof v !== 'string' || v.length > MAX_CELL_LENGTH) return 'row cells must be short strings';
      }
      if (p.nameBase !== undefined && !(typeof p.nameBase === 'string' && p.nameBase.length <= 200)) return 'bad nameBase';
      if (p.renderFirst !== undefined && !(Number.isInteger(p.renderFirst) && (p.renderFirst as number) >= 0 && (p.renderFirst as number) <= MAX_BRIDGE_ROWS)) return 'bad renderFirst';
      if (p.renderRows !== undefined && !(Array.isArray(p.renderRows) && p.renderRows.length <= MAX_BRIDGE_ROWS && p.renderRows.every((n) => Number.isInteger(n) && (n as number) >= 0 && (n as number) < MAX_BRIDGE_ROWS))) return 'bad renderRows';
      return null;
    }
    case 'capabilities': {
      if (!str(p.token, 4096) || typeof p.tokenExpiresAt !== 'number') return 'bad token';
      if (!Array.isArray(p.aspectRatios) || !p.aspectRatios.every(isAspect)) return 'bad aspectRatios';
      if (!isRecord(p.modes) || p.modes.free !== true || typeof p.modes.hybrid !== 'boolean' || typeof p.modes.full !== 'boolean') return 'bad modes';
      if (!Array.isArray(p.fields) || !p.fields.every((f) => isRecord(f) && isVideoFieldTarget(f.target) && str(f.label, 80) && str(f.kind, 10) && typeof f.required === 'boolean')) return 'bad fields';
      if (!Array.isArray(p.masters) || p.masters.length > 50 || !p.masters.every((m) => isRecord(m) && str(m.id, 128) && str(m.label, 120))) return 'bad masters';
      if (!Number.isInteger(p.maxRows) || (p.maxRows as number) < 1 || (p.maxRows as number) > MAX_BRIDGE_ROWS) return 'bad maxRows';
      if (p.spendAuthorization !== undefined && !isSpendAuthorization(p.spendAuthorization)) return 'bad spendAuthorization';
      if (p.spendRefused !== undefined && !isSpendRefusedCode(p.spendRefused)) return 'bad spendRefused';
      if (p.features !== undefined && !(Array.isArray(p.features) && p.features.length <= 16 && p.features.every((f) => str(f, 32)))) return 'bad features';
      return null;
    }
    case 'progress': {
      if (!['accepted', 'running', 'finished', 'cancelled', 'idle'].includes(p.state as string) || !isCounts(p.counts)) return 'bad progress';
      if (p.current !== undefined) {
        const c = p.current;
        if (!isRecord(c) || !Number.isInteger(c.rowIndex) || !isAspect(c.aspect) || typeof c.progress !== 'number' || !(c.progress >= 0 && c.progress <= 1) || typeof c.label !== 'string') return 'bad progress.current';
      }
      return null;
    }
    case 'row-done': {
      if (!Number.isInteger(p.rowIndex) || (p.rowIndex as number) < 0 || !(p.aspect === null || isAspect(p.aspect))) return 'bad row-done';
      if (!['done', 'failed', 'invalid', 'cancelled'].includes(p.status as string) || typeof p.label !== 'string' || p.label.length > 300) return 'bad row-done';
      if (p.error !== undefined && !(typeof p.error === 'string' && p.error.length <= 1000)) return 'bad row-done error';
      if (p.issues !== undefined && !(Array.isArray(p.issues) && p.issues.length <= 50 && p.issues.every((i) => isRecord(i) && typeof i.column === 'string' && typeof i.message === 'string'))) return 'bad row-done issues';
      if (p.delivery !== undefined && !isDelivery(p.delivery)) return 'bad delivery';
      if (p.status === 'done' && p.delivery === undefined) return 'a finished row needs a delivery';
      return null;
    }
    case 'error':
      return str(p.code, 64) && typeof p.message === 'string' && p.message.length <= 1000 && typeof p.fatal === 'boolean'
        && (p.rowIndex === undefined || Number.isInteger(p.rowIndex)) ? null : 'bad error';
    default:
      return 'unknown type';
  }
}

// ---- Envelope parsing -----------------------------------------------------------------------------------------------

const ENVELOPE_KEYS = ['v', 'type', 'appId', 'batchId', 'nonce', 'expiresAt', 'token', 'payload'];

export type ParseResult =
  | { ok: true; envelope: BridgeMessage }
  | { ok: false; code: BridgeErrorCode; detail?: string };

export interface ParseOptions {
  direction: BridgeDirection;
  now: number;
  maxTtlMs?: number;
}

/** Everything about a message that does not need a key or a cache: shape, direction, app, content guard, expiry, formats. */
export function parseEnvelope(data: unknown, opts: ParseOptions): ParseResult {
  const fail = (code: BridgeErrorCode, detail?: string): ParseResult => ({ ok: false, code, detail });
  if (!isRecord(data)) return fail('bad-envelope', 'message must be a plain object');
  const extra = Object.keys(data).find((k) => !ENVELOPE_KEYS.includes(k));
  if (extra !== undefined) return fail('bad-envelope', `unexpected field ${extra}`);
  const { token } = data;
  if (token !== undefined && !(typeof token === 'string' && token.length <= 4096)) return fail('bad-envelope', 'token must be a string');
  if (data.v !== BRIDGE_PROTOCOL_VERSION) return fail('bad-version');
  const allowed: readonly string[] = opts.direction === 'to-host' ? POSTMILL_TO_HOST : HOST_TO_POSTMILL;
  if (typeof data.type !== 'string') return fail('unknown-type');
  if (!([...POSTMILL_TO_HOST, ...HOST_TO_POSTMILL] as readonly string[]).includes(data.type)) return fail('unknown-type');
  if (!allowed.includes(data.type)) return fail('bad-direction', data.type);
  if (!(BRIDGE_APP_IDS as readonly unknown[]).includes(data.appId)) return fail('unknown-app');
  if (typeof data.batchId !== 'string' || !BATCH_ID.test(data.batchId)) return fail('bad-batch-id');
  if (typeof data.nonce !== 'string' || !NONCE.test(data.nonce)) return fail('bad-nonce');
  if (typeof data.expiresAt !== 'number' || !Number.isFinite(data.expiresAt)) return fail('expired', 'expiresAt missing');
  if (data.expiresAt < opts.now) return fail('expired');
  if (data.expiresAt > opts.now + (opts.maxTtlMs ?? MAX_MESSAGE_TTL_MS)) return fail('expiry-too-far');
  // Header fields are format-checked above (so random nonces are never mistaken for key material); the guard scans the payload.
  const violation = findForbiddenContent(data.payload, 'payload', {
    allowedSchemes: opts.direction === 'to-host' ? (data.type === 'action.request' ? ['https', 'at'] : ['https']) : (data.type === 'action.approval' ? ['https', 'blob', 'at'] : ['https', 'blob']),
    tokenPaths: opts.direction === 'to-postmill' && data.type === 'capabilities' ? ['payload.token'] : [],
  });
  if (violation) return fail('forbidden-content', `${violation.code} at ${violation.path}`);
  const bad = validatePayload(data.type as BridgeMessageType, data.payload);
  if (bad) return fail('bad-payload', bad);
  try {
    if (JSON.stringify(data.payload).length > MAX_PAYLOAD_JSON_BYTES) return fail('bad-payload', 'payload too large');
  } catch { return fail('bad-payload', 'payload is not serializable'); }
  return { ok: true, envelope: data as unknown as BridgeMessage };
}

// ---- Replay cache ---------------------------------------------------------------------------------------------------

/**
 * Remembers every accepted nonce until its message would have expired anyway, so a captured message cannot be replayed
 * inside its validity window. Bounded; when full of live entries it refuses (fails closed) instead of forgetting.
 */
export class NonceCache {
  private readonly seen = new Map<string, number>();
  constructor(private readonly maxEntries = 10_000) {}
  /** true = first sighting (now remembered); 'replay'; or 'full'. Synchronous so check-and-set is atomic. */
  reserve(key: string, expiresAt: number, now: number): true | 'replay' | 'full' {
    const existing = this.seen.get(key);
    if (existing !== undefined && existing >= now) return 'replay';
    if (this.seen.size >= this.maxEntries) {
      for (const [k, exp] of this.seen) if (exp < now) this.seen.delete(k);
      if (this.seen.size >= this.maxEntries) return 'full';
    }
    this.seen.set(key, expiresAt);
    return true;
  }
  get size(): number { return this.seen.size; }
}

export function buildEnvelope<T extends BridgeMessageType>(
  type: T, appId: BridgeAppId, batchId: string, payload: PayloadByType[T], opts: { now?: number; ttlMs?: number; token?: string } = {},
): BridgeEnvelope<T> {
  const now = opts.now ?? Date.now();
  return {
    v: BRIDGE_PROTOCOL_VERSION, type, appId, batchId, nonce: randomId(18), expiresAt: now + (opts.ttlMs ?? 30_000),
    ...(opts.token ? { token: opts.token } : {}), payload,
  };
}

/** Origins must be exact `scheme://host[:port]` values: no wildcard, no `null`, https (http only for loopback dev). */
export function normalizeOrigin(origin: string): string | null {
  if (typeof origin !== 'string' || origin === 'null' || origin.includes('*')) return null;
  let u: URL;
  try { u = new URL(origin); } catch { return null; }
  const loopback = u.hostname === 'localhost' || u.hostname === '127.0.0.1' || u.hostname === '[::1]';
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loopback)) return null;
  if (u.origin !== origin) return null; // rejects paths, trailing slash, userinfo, default-port spellings
  return u.origin;
}
