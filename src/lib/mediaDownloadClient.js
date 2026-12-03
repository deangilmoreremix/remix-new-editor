// Browser client for the OpenGrab media downloader. Talks only to this app's own backend (/api/media-download/*),
// never to the worker: the backend checks the sign-in and adds the worker credentials.
import { getClerkSessionToken, getSupabaseAccessToken } from './supabase.js';

const ACTIVE = ['queued', 'downloading', 'processing', 'uploading'];
export const isActive = (status) => ACTIVE.includes(status);

// Where the app's backend (videoagent-backend on Beam) lives. Beam gives it a new address on every deploy, so the address is
// looked up at runtime from public.service_endpoints (written by the deploy script) rather than baked into the build.
// An address set at build time still wins: VITE_VIDBEE_BACKEND_URL pins it (also how a local backend is used).
const REGISTRY_NAME = 'videoagent-backend';
const REGISTRY_TTL_MS = 60_000;
const BEAM_URL = /^https:\/\/[a-z0-9-]+\.app\.beam\.cloud$/;
let registry = { url: '', at: 0, stale: true };

const envOf = () => (typeof import.meta !== 'undefined' ? import.meta.env || {} : {});
const clean = (u) => String(u || '').replace(/\/$/, '');

const pinnedBase = () => clean(envOf().VITE_VIDBEE_BACKEND_URL);
// last resort for deployments that only have the shared address
const fallbackBase = () => {
  // eslint-disable-next-line no-underscore-dangle
  const win = typeof window !== 'undefined' ? window.__BACKEND_URL__ : '';
  return clean(envOf().VITE_BACKEND_URL || win);
};

/** The backend's address: pinned, else from the registry (cached for a minute), else the shared fallback. */
export async function resolveBackendBase() {
  const pin = pinnedBase();
  if (pin) return pin;
  if (registry.url && !registry.stale && Date.now() - registry.at < REGISTRY_TTL_MS) return registry.url;
  try {
    const { supabase } = await import('./supabase.js');
    const { data } = await supabase.from('service_endpoints').select('url').eq('name', REGISTRY_NAME).maybeSingle();
    if (data?.url && BEAM_URL.test(data.url)) registry = { url: data.url, at: Date.now(), stale: false };
    else if (registry.url) registry = { ...registry, at: Date.now(), stale: false };
  } catch {
    if (registry.url) registry = { ...registry, at: Date.now(), stale: false }; // keep the last good address
  }
  return registry.url || fallbackBase();
}

/** Call after the backend could not be reached: the next lookup asks the registry again (it may have been redeployed). */
export const forgetBackendBase = () => { registry = { ...registry, stale: true }; };
/** For tests. */
export const resetBackendBase = () => { registry = { url: '', at: 0, stale: true }; };

/** Synchronous best guess (pinned or fallback only); the VidBee page still uses this. */
export const backendBase = () => pinnedBase() || fallbackBase();

export class MediaDownloadError extends Error {
  constructor(code, status) {
    super(describeError(code));
    this.code = code;
    this.status = status;
  }
}

const MESSAGES = {
  url_required: 'Paste a link first.',
  url_invalid: 'That does not look like a valid link.',
  url_scheme: 'Only http and https links work.',
  url_credentials: 'Remove the username and password from the link.',
  url_port: 'That link uses a port that is not allowed.',
  url_internal: 'That address cannot be downloaded.',
  url_unresolvable: 'That site could not be found.',
  quality_invalid: 'Choose one of the listed qualities.',
  quality_too_high: 'That quality is above the limit.',
  clip_incomplete: 'Set both a start and an end time.',
  clip_invalid_range: 'The end must be at least one second after the start.',
  analyze_failed: 'This link could not be read. It may be private, unsupported or blocked for downloads.',
  analyze_timeout: 'The site took too long to answer. Try again.',
  live_not_supported: 'Live streams cannot be downloaded.',
  playlist_requires_selection: 'This is a playlist. Playlist downloads are not available yet; paste a single video link.',
  duration_limit: 'This is longer than the allowed length. Try a clip of a shorter section.',
  duration_unknown: 'The length of this media is unknown, so it cannot be downloaded.',
  user_job_limit: 'You already have the maximum number of downloads running. Wait for one to finish.',
  global_job_limit: 'The service is busy. Try again in a minute.',
  rate_limited: 'Too many requests. Wait a moment and try again.',
  worker_unavailable: 'The download service is not reachable right now. Try again shortly.',
  worker_not_configured: 'The download service is not set up.',
  worker_error: 'The download service had a problem. Try again.',
  not_found: 'That download could not be found.',
  not_ready: 'The file is not ready yet.',
  job_active: 'Cancel the download before deleting it.',
  storage_unavailable: 'The file could not be saved. Try again.',
  download_failed: 'The site refused or interrupted the download.',
  not_media: 'The site did not return a video or audio file.',
  media_corrupt: 'The downloaded file was damaged.',
  no_video_stream: 'The file has no video.',
  no_audio_stream: 'The file has no audio.',
  file_too_large: 'The file is larger than the current size limit.',
  clip_length_mismatch: 'The clip came back at a different length than requested.',
  convert_failed: 'The file could not be converted for editing.',
  worker_restarted: 'The service restarted during this download. Start it again.',
  worker_lost_job: 'The download was lost. Start it again.',
  finalize_failed: 'Something went wrong while saving the file.',
  Unauthorized: 'Sign in to download media.',
  media_downloader_disabled: 'The downloader is not enabled.',
};
export const describeError = (code) => MESSAGES[code] || 'Something went wrong. Try again.';

async function request(method, path, body, { signal } = {}) {
  // The backend verifies the Clerk session token; the minted Supabase token is only a fallback.
  const token = (await getClerkSessionToken().catch(() => null)) || (await getSupabaseAccessToken().catch(() => null));
  if (!token) throw new MediaDownloadError('Unauthorized', 401);
  let base = await resolveBackendBase();
  let res;
  for (let attempt = 0; attempt < 2 && !res; attempt += 1) {
    try {
      res = await fetch(`${base}/api/media-download${path}`, {
        method,
        signal,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      // Unreachable: the backend may have been redeployed to a new address. Ask the registry again, and retry once if it moved.
      forgetBackendBase();
      const next = await resolveBackendBase();
      if (!next || next === base) break;
      base = next;
    }
  }
  if (!res) throw new MediaDownloadError('worker_unavailable', 0);
  if (res.status === 204) return null;
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new MediaDownloadError(json.error || 'worker_error', res.status);
  return json;
}

export const mediaDownload = {
  /** Resolves true only when the OpenGrab downloader is switched on for this deployment. */
  async isEnabled() {
    try { await request('GET', '/config'); return true; } catch { return false; }
  },
  analyze: (url, opts) => request('POST', '/analyze', { url }, opts),
  createJob: (job, opts) => request('POST', '/jobs', job, opts),
  getJob: (id, opts) => request('GET', `/jobs/${encodeURIComponent(id)}`, null, opts),
  listJobs: (opts) => request('GET', '/jobs?limit=50', null, opts),
  cancel: (id) => request('POST', `/jobs/${encodeURIComponent(id)}/cancel`),
  downloadUrl: (id) => request('GET', `/jobs/${encodeURIComponent(id)}/download-url`),
  remove: (id) => request('DELETE', `/jobs/${encodeURIComponent(id)}`),
};

/**
 * Follow a job until it reaches a final state, reporting every update. Polls (the backend has no browser stream
 * yet), slowing down while nothing changes. Stop it with the AbortSignal; the job keeps running on the server.
 */
const abortError = () => Object.assign(new Error('Aborted'), { name: 'AbortError' });

export async function watchJob(id, onUpdate, { signal, intervalMs = 1500, maxIntervalMs = 5000, client = mediaDownload } = {}) {
  let wait = intervalMs;
  let last = '';
  for (;;) {
    if (signal?.aborted) throw abortError();
    const job = await client.getJob(id, { signal });
    const key = `${job.status}|${job.stage}|${job.percent}`;
    wait = key === last ? Math.min(wait * 1.4, maxIntervalMs) : intervalMs;
    last = key;
    onUpdate(job);
    if (!isActive(job.status)) return job;
    await new Promise((resolve, reject) => {
      const t = setTimeout(resolve, wait);
      signal?.addEventListener('abort', () => { clearTimeout(t); reject(abortError()); }, { once: true });
    });
  }
}

export const formatDuration = (s) => {
  if (!Number.isFinite(s) || s < 0) return '';
  const t = Math.round(s);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = String(t % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
};

/** "1:30", "90", "01:02:03" or "1m30s" -> seconds, or null when it cannot be read. */
export const parseTimestamp = (text) => {
  const v = String(text ?? '').trim();
  if (!v) return null;
  if (/^\d+(\.\d+)?$/.test(v)) return Number(v);
  const parts = v.split(':');
  if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
};

export const formatBytes = (n) => {
  if (!Number.isFinite(n) || n <= 0) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  const i = Math.min(Math.floor(Math.log(n) / Math.log(1024)), u.length - 1);
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
};
