/**
 * Director (VideoDB) client for Render Studio finishing operations.
 *
 * Transport:
 *  - Video ingest uses the HTTP blueprint  POST /videodb/collection/<id>/video
 *  - Deterministic Render agent execution uses HTTP POST /api/render/agent/:agentName
 *  - Interactive Director chat still uses Socket.IO `/chat` namespace.
 *
 * Fail-loud contract: every function either returns a real result or throws.
 */

import { io } from 'socket.io-client';
import { clerkAuthHeaders, hasPaidAccess, isUpgradeResponse, openUpgradePrompt } from './clerkEntitlements.js';

const DIRECTOR_BASE = '/director-api'; // Vite proxy -> Director backend (localhost:8000 / Render)
const DIRECTOR_SOCKET_URL_OVERRIDE =
  (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_DIRECTOR_SOCKET_URL) ||
  (typeof process !== 'undefined' && process.env && process.env.VITE_DIRECTOR_SOCKET_URL) ||
  '';

const NEEDS_PURCHASE = 'Director needs SmartVideo full access. Sign in with your SmartVideo account or upgrade to use it.';

const IS_DEV = Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV);

// A scaled-to-zero Beam service takes about a minute to start; the proxy answers 503 {starting:true} meanwhile.
const DIRECTOR_WAKE_MS = 90_000;
const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener?.('abort', () => { clearTimeout(t); reject(new Error('aborted')); }, { once: true });
});

/** Paid access as Clerk reports it right now: true/false once Clerk has loaded, null before (then the server decides). */
function paidAccessNow() {
  const clerk = globalThis.window?.Clerk;
  return clerk?.loaded || clerk?.user ? hasPaidAccess(clerk) : null;
}

const upgradeResponse = (signedIn) => new Response(
  JSON.stringify({ error: signedIn ? 'PAYMENT_REQUIRED' : 'SIGN_IN_REQUIRED', upgrade: true }),
  { status: signedIn ? 403 : 401, headers: { 'content-type': 'application/json' } },
);

/**
 * fetch through the proxy, waiting while the backend reports that it is starting. onWaking(true|false) drives a "starting" UI.
 * A request with a body (an agent run) is not safe to send twice, so the backend is woken first with GET /health and the
 * request itself is retried only when the proxy says it never reached the backend.
 *
 * Director is for buyers: every request carries the viewer's Clerk session token, and when the proxy answers 401/403
 * { upgrade: true } (or Clerk already says this viewer has not bought) the upgrade screen opens via onUpgrade, which signs
 * them in with their SmartVideo account and lets them buy. A non-buyer's action is answered here without waking the backend.
 */
export async function directorFetch(path, init = {}, {
  signal, onWaking, wakeMs = DIRECTOR_WAKE_MS, fetchImpl = globalThis.fetch,
  authHeaders = clerkAuthHeaders, paidNow = paidAccessNow, onUpgrade = () => openUpgradePrompt('Director'),
} = {}) {
  const until = Date.now() + wakeMs;
  let waking = false;
  const method = String(init.method || 'GET').toUpperCase();
  const reads = ['GET', 'HEAD'].includes(method);
  if (!reads && paidNow() === false) {
    onUpgrade();
    return upgradeResponse(!!globalThis.window?.Clerk?.user);
  }
  // Clerk session tokens last about a minute and the warm-up can take up to 90 s, so a fresh token is fetched for every
  // send (after the warm-up, and again on each retry), never once up front.
  const withAuth = async () => {
    const headers = new Headers(init.headers || {});
    if (!headers.has('authorization')) for (const [k, v] of Object.entries(await authHeaders())) headers.set(k, v);
    return headers;
  };
  try {
    if (!reads) {
      // The warm-up carries the buyer's token too: the proxy answers a tokenless /health itself and never wakes Beam for it.
      const warm = await directorFetch('/health', { method: 'GET', cache: 'no-store' }, {
        signal, wakeMs, fetchImpl, authHeaders, paidNow, onUpgrade,
        onWaking: (on) => { if (on && !waking) { waking = true; onWaking?.(true); } },
      });
      if (warm.status === 503) return warm; // still starting after wakeMs, or no address registered
    }
    for (;;) {
      const res = await fetchImpl(`${DIRECTOR_BASE}${path}`, { ...init, headers: await withAuth(), signal });
      if (await isUpgradeResponse(res)) { onUpgrade(); return res; }
      if (res.status !== 503 || Date.now() >= until) return res;
      const body = await res.clone().json().catch(() => ({}));
      if (!body.starting) return res;
      if (!waking) { waking = true; onWaking?.(true); }
      const retryAfter = Number(res.headers.get('Retry-After')) || 5;
      await sleep(Math.min(retryAfter * 1000, Math.max(0, until - Date.now())), signal);
    }
  } finally {
    if (waking) onWaking?.(false);
  }
}

/**
 * Where the chat socket connects: an explicit VITE_DIRECTOR_SOCKET_URL (local development), else the proxy's /_endpoint.
 * In production the proxy answers /_endpoint with 410: the backend only accepts requests signed by the Netlify gate,
 * which a browser socket cannot be, so the socket path (invokeDirectorAgent, no production caller) is local-only.
 */
export async function resolveDirectorSocketUrl({ signal, fetchImpl, dev = IS_DEV } = {}) {
  if (DIRECTOR_SOCKET_URL_OVERRIDE) return DIRECTOR_SOCKET_URL_OVERRIDE;
  // Vite's dev proxy forwards /director-api (and its socket) straight to the local backend, which has no /_endpoint.
  if (dev) return DIRECTOR_BASE;
  const res = await directorFetch('/_endpoint', { method: 'GET', cache: 'no-store' }, { signal, fetchImpl });
  if (res.status === 401 || res.status === 403) throw new Error(NEEDS_PURCHASE);
  if (!res.ok) throw new Error(`Director is not available (${res.status})`);
  const { url } = await res.json();
  if (!url) throw new Error('Director address is not registered');
  return url;
}
const DEFAULT_COLLECTION_ID = 'default';
const AGENT_TIMEOUT_MS = 180000; // 3 min

function resolveCollectionId(collectionId) {
  return collectionId || DEFAULT_COLLECTION_ID;
}

function assertString(value, name) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${name} must be a non-empty string`);
  }
}

function assertObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${name} must be a JSON object`);
  }
}

/**
 * Normalize a raw Director agent response into the Render contract.
 */
export function normalizeDirectorResult(raw, agent) {
  if (!raw || typeof raw !== 'object') {
    return {
      status: 'error',
      agent,
      sessionId: null,
      conversationId: null,
      collectionId: null,
      videoId: null,
      videoUrl: null,
      scenes: [],
      highlights: [],
      subtitles: null,
      data: {},
      error: 'Empty or invalid Director response',
    };
  }

  const data = raw.data || {};
  const streamUrl = raw.videoUrl || data.stream_url || data.videoUrl || data.url || null;

  return {
    status: raw.status === 'error' ? 'error' : 'success',
    agent: raw.agent || agent,
    sessionId: raw.sessionId || raw.session_id || null,
    conversationId: raw.conversationId || raw.conv_id || null,
    collectionId: raw.collectionId || raw.collection_id || null,
    videoId: raw.videoId || raw.video_id || null,
    videoUrl: streamUrl,
    scenes: Array.isArray(data.scenes) ? data.scenes : [],
    highlights: Array.isArray(data.highlights) ? data.highlights : [],
    subtitles: data.subtitles ?? data.transcript ?? null,
    data: data || {},
    error: raw.error || null,
  };
}

async function postJson(path, body, { signal } = {}) {
  let res;
  try {
    res = await directorFetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, { signal });
  } catch (err) {
    throw new Error(`Director request to ${path} failed: ${err.message}`);
  }
  if (await isUpgradeResponse(res)) throw new Error(NEEDS_PURCHASE);
  if (!res.ok) {
    let detail = '';
    try {
      const txt = await res.text();
      detail = txt.slice(0, 200);
    } catch { /* ignore */ }
    throw new Error(`Director ${path} returned ${res.status}${detail ? `: ${detail}` : ''}`);
  }
  return res.json();
}

async function getJson(path, { signal } = {}) {
  let res;
  try {
    res = await directorFetch(path, { method: 'GET' }, { signal });
  } catch (err) {
    throw new Error(`Director request to ${path} failed: ${err.message}`);
  }
  if (await isUpgradeResponse(res)) throw new Error(NEEDS_PURCHASE);
  if (!res.ok) {
    throw new Error(`Director ${path} returned ${res.status}`);
  }
  return res.json();
}

/**
 * Upload a source video (by URL) into a Director/VideoDB collection.
 * @returns {Promise<{collectionId:string, videoId:string}>}
 */
export async function uploadVideoToDirector(videoUrl, { collectionId, name, signal } = {}) {
  const cid = resolveCollectionId(collectionId);
  const data = await postJson(
    `/videodb/collection/${encodeURIComponent(cid)}/video`,
    { source: videoUrl, source_type: 'url', name: name || 'render-studio-source' },
    { signal }
  );
  const videoId = data?.data?.id || data?.id;
  if (!videoId) {
    throw new Error('Director did not return a video_id after upload');
  }
  return { collectionId: cid, videoId: String(videoId) };
}

/**
 * Execute a named Director agent via the direct HTTP Render API.
 *
 * This is the preferred path for deterministic Render Studio actions because it:
 *  - skips the LLM reasoning layer,
 *  - returns a normalized JSON contract,
 *  - does not require Socket.IO.
 *
 * @param {object} opts
 * @param {string} opts.agent            Director agent name (e.g. 'subtitle')
 * @param {string} opts.videoId          VideoDB video id (from uploadVideoToDirector)
 * @param {string} [opts.collectionId]
 * @param {object} [opts.params]         Extra agent parameters
 * @returns {Promise<object>} normalized result
 */
export async function executeDirectAgent({
  agent,
  videoId,
  collectionId,
  params = {},
  signal,
} = {}) {
  assertString(agent, 'agent');
  assertString(videoId, 'videoId');
  const cid = resolveCollectionId(collectionId);
  assertObject(params, 'params');

  const body = {
    session_id: params.session_id || '',
    conv_id: params.conv_id || '',
    collection_id: cid,
    video_id: videoId,
    params: { ...params },
  };

  const raw = await postJson(`/render/agent/${encodeURIComponent(agent)}`, body, { signal });
  return normalizeDirectorResult(raw, agent);
}

/**
 * Invoke a named Director agent against an uploaded video over Socket.IO.
 * Kept for interactive Director chat; deterministic Render actions should
 * prefer executeDirectAgent().
 *
 * @param {object} opts
 * @param {string} opts.agent            Director agent name (e.g. 'subtitle')
 * @param {string} opts.videoId          VideoDB video id (from uploadVideoToDirector)
 * @param {string} [opts.collectionId]
 * @param {string} [opts.message]        Free-text instruction for the agent
 * @param {object} [opts.params]         Extra agent parameters
 * @returns {Promise<object>} normalized result
 */
export function invokeDirectorAgent({
  agent,
  videoId,
  collectionId,
  message,
  params = {},
  signal,
} = {}) {
  if (!agent) throw new Error('invokeDirectorAgent requires an agent name');
  if (!videoId) throw new Error('invokeDirectorAgent requires a videoId (upload first)');

  const cid = resolveCollectionId(collectionId);
  const payload = {
    message: message || `Run the ${agent} agent on the uploaded video.`,
    agents: [agent],
    collection_id: cid,
    video_id: videoId,
    ...params,
  };

  // The chat namespace is /chat on the backend's own address (Netlify functions cannot hold a websocket).
  return resolveDirectorSocketUrl({ signal }).then((socketBase) => new Promise((resolve, reject) => {
    const socketUrl = DIRECTOR_SOCKET_URL_OVERRIDE ? socketBase : `${socketBase.replace(/\/$/, '')}/chat`;
    const socket = io(socketUrl, {
      transports: ['websocket', 'polling'],
      reconnection: false,
      timeout: 15000,
    });

    let settled = false;
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      try { socket.close(); } catch { /* ignore */ }
      fn(value);
    };

    const timer = setTimeout(() => {
      finish(reject, new Error(`Director agent "${agent}" timed out after ${AGENT_TIMEOUT_MS / 1000}s`));
    }, AGENT_TIMEOUT_MS);

    if (signal) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer);
        finish(reject, new Error('Director agent invocation aborted'));
      });
    }

    socket.on('connect_error', (err) => {
      clearTimeout(timer);
      finish(reject, new Error(`Director Socket.IO connection failed: ${err?.message || err}`));
    });

    socket.on('connect', () => {
      socket.emit('chat', payload);
    });

    socket.on('chat', (outputMessage) => {
      const normalized = normalizeDirectorResult(outputMessage, agent);
      if (normalized.status === 'error' || normalized.error) {
        clearTimeout(timer);
        finish(reject, new Error(normalized.error || `Director agent "${agent}" failed`));
        return;
      }

      if (normalized.videoUrl || normalized.status === 'success') {
        clearTimeout(timer);
        finish(resolve, normalized);
      }
    });

    socket.on('disconnect', () => {
      if (!settled) {
        clearTimeout(timer);
        finish(reject, new Error(`Director agent "${agent}" disconnected before completing`));
      }
    });
  }));
}

/**
 * Convenience: upload a source URL then run an agent in one call.
 * Returns { collectionId, videoId, result }.
 */
export async function runDirectorFinishingOp(agent, videoUrl, opts = {}) {
  const { collectionId, videoId } = opts.videoId
    ? { collectionId: opts.collectionId, videoId: opts.videoId }
    : await uploadVideoToDirector(videoUrl, opts);
  const result = await executeDirectAgent({ agent, videoId, collectionId, params: opts.params || {} });
  return { collectionId, videoId, result };
}

/**
 * Health check — throws if the Director backend is unreachable.
 */
export async function checkDirectorHealth(signal) {
  return getJson('/config/check', { signal });
}

export const directorClient = {
  uploadVideoToDirector,
  executeDirectAgent,
  invokeDirectorAgent,
  runDirectorFinishingOp,
  checkDirectorHealth,
  normalizeDirectorResult,
};

export default directorClient;
