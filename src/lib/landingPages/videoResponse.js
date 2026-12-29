// Video response requests on a Video Page: the visitor's side (limits, take check, upload) and the owner's side
// (list, status, signed URL, delete). The recorder itself is src/lib/recorder (startMediaRecorder); no second recorder here.
// The server enforces the same caps again (supabase/functions/video-response/logic.ts): nothing here is trusted.

export const VR_COMPONENT = 'VideoResponse';
export const VR_BUCKET = 'page-video-responses';
export const VR_MAX_BYTES = 50 * 1024 * 1024;
export const VR_MIN_SECONDS = 30;
export const VR_MAX_SECONDS = 120;
export const VR_DEFAULT_SECONDS = 60;
export const VR_ALLOWED_MIME = ['video/webm', 'video/mp4'];
export const VR_STATUSES = ['new', 'seen', 'archived'];
/** Owner's decision on a reply (shared with OpenHiggsBolt). 'pending' is stored as NULL. */
export const VR_REVIEWS = ['approved', 'rejected', 'pending'];
/** Replies the older OpenHiggsBolt design stored in the private bucket `page-responses` stay readable, read-only. */
export const VR_LEGACY_BUCKET = 'page-responses';
export const VR_DEFAULT_CONSENT = 'I agree that the page owner may watch and keep this video to reply to me.';
/** Bitrates for a reply (about 2.5 Mbit/s video + 96 kbit/s audio = about 19 MB for 60 s), well under the 50 MB cap at 120 s. */
export const VR_RECORDER_OPTIONS = Object.freeze({ videoBitsPerSecond: 2_500_000, audioBitsPerSecond: 96_000 });

export const clampSeconds = (v) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.max(VR_MIN_SECONDS, Math.min(VR_MAX_SECONDS, n)) : VR_DEFAULT_SECONDS;
};

export const baseMime = (m) => String(m || '').split(';')[0].trim().toLowerCase();

/** Plain-language problem with a take (a recording or a chosen file), or '' when it can be sent. */
export function takeProblem({ size, durationS, mime, maxSeconds }) {
  if (!VR_ALLOWED_MIME.includes(baseMime(mime))) return 'Only WebM or MP4 video can be sent.';
  if (!(size > 0)) return 'The video is empty.';
  if (size > VR_MAX_BYTES) return `The video is over the ${VR_MAX_BYTES / 1048576} MB limit.`;
  if (!Number.isFinite(durationS) || durationS < 1) return 'The video is too short.';
  const max = clampSeconds(maxSeconds);
  if (durationS > max + 3) return `The video is longer than the ${max} seconds this page allows.`;
  return '';
}

/** Why the camera is unavailable, in words a visitor understands. */
export function cameraProblem(err, { hasMediaDevices = !!globalThis.navigator?.mediaDevices?.getUserMedia, hasRecorder = typeof globalThis.MediaRecorder === 'function' } = {}) {
  if (!hasMediaDevices || !hasRecorder) return 'This browser cannot record video here. You can choose a video file to send instead.';
  const name = err?.name || '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return 'Camera or microphone permission was blocked. Allow it in your browser, or choose a video file to send instead.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No camera or microphone was found. You can choose a video file to send instead.';
  if (name === 'NotReadableError') return 'Your camera or microphone is being used by another app. Close it and try again, or choose a video file instead.';
  return 'Could not start the camera. You can choose a video file to send instead.';
}

function env() {
  const e = (typeof import.meta !== 'undefined' && import.meta.env) || {};
  return { url: String(e.VITE_SUPABASE_URL || '').replace(/\/$/, ''), key: e.VITE_SUPABASE_ANON_KEY || '' };
}

/**
 * Send a visitor's reply through the video-response edge function (the only way in). Returns { ok, error }.
 * Nothing is sent unless consent is true.
 */
export async function submitVideoResponse({ pageId, contactId = null, blob, durationS, consent, consentText, name = '', email = '', maxSeconds, submissionId = '', message = '', attribution = null }, { url, key, fetchImpl = fetch } = env()) {
  if (!consent) return { ok: false, error: 'Please tick the consent box before sending.' };
  const problem = takeProblem({ size: blob?.size, durationS, mime: blob?.type, maxSeconds });
  if (problem) return { ok: false, error: problem };
  if (!url || !key) return { ok: false, error: 'Video replies are not available right now.' };
  const form = new FormData();
  form.set('pageId', String(pageId || ''));
  if (contactId) form.set('contactId', String(contactId));
  form.set('durationS', String(Math.round(durationS * 10) / 10));
  form.set('consent', 'true');
  form.set('consentText', String(consentText || VR_DEFAULT_CONSENT).slice(0, 500));
  if (name) form.set('name', String(name).slice(0, 120));
  if (email) form.set('email', String(email).slice(0, 254));
  if (submissionId) form.set('submissionId', String(submissionId).slice(0, 80));
  if (message) form.set('message', String(message).slice(0, 400));
  if (attribution && typeof attribution === 'object') form.set('attribution', JSON.stringify(attribution).slice(0, 1800));
  const ext = baseMime(blob.type) === 'video/mp4' ? 'mp4' : 'webm';
  form.set('file', blob, `reply.${ext}`);
  try {
    const res = await fetchImpl(`${url}/functions/v1/video-response`, { method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}` }, body: form });
    const body = await res.json().catch(() => ({}));
    return res.ok && body.ok ? { ok: true, error: null, id: body.id } : { ok: false, error: body.error || `Could not send (HTTP ${res.status}).` };
  } catch (err) {
    return { ok: false, error: err?.message || 'Could not send. Check your connection and try again.' };
  }
}

// ----------------------------------------------------------------------------------------------- owner side

const COLUMNS = 'id, page_id, contact_id, mime, duration_s, size_bytes, consent_at, name, email, status, review, message, attribution, created_at';

/** The owner's replies for one page, newest first (row level security returns nothing for anyone else). */
export async function listVideoReplies(client, pageId) {
  const { data, error } = await client.from('landing_page_video_responses').select(COLUMNS).eq('page_id', pageId).order('created_at', { ascending: false });
  if (error) throw new Error(error.message || 'Could not load video replies');
  return Array.isArray(data) ? data : [];
}

export async function setReplyStatus(client, id, status) {
  if (!VR_STATUSES.includes(status)) throw new Error('Unknown status');
  const { error } = await client.from('landing_page_video_responses').update({ status }).eq('id', id);
  if (error) throw new Error(error.message || 'Could not update the reply');
}

async function ownerCall(client, action, id, extra = {}) {
  const { data, error } = await client.functions.invoke('video-response', { body: { action, id, ...extra } });
  if (error || !data?.ok) {
    let msg = data?.error || error?.message || 'The request failed';
    try { const b = await error?.context?.json?.(); if (b?.error) msg = b.error; } catch { /* keep msg */ }
    throw new Error(msg);
  }
  return data;
}

/** A short-lived signed link, created only when the owner presses play or download. */
export async function signReplyUrl(client, id) { return (await ownerCall(client, 'sign', id)).url; }
/** Approve / reject / reset one reply (owner only: row level security). */
export async function setReplyReview(client, id, review) {
  if (!VR_REVIEWS.includes(review)) throw new Error('Unknown review');
  const { error } = await client.from('landing_page_video_responses').update({ review: review === 'pending' ? null : review }).eq('id', id);
  if (error) throw new Error(error.message || 'Could not update the reply');
}
/** A signed link for a reply the older design stored (lead `leadId` of page `pageId`); the server checks the caller owns the page. */
export async function signLegacyReplyUrl(client, pageId, leadId) { return (await ownerCall(client, 'sign', undefined, { pageId, leadId: String(leadId) })).url; }
/** Deletes the video file and then the row. */
export async function deleteReply(client, id) { await ownerCall(client, 'delete', id); }

/** Keys a lead's answers can be matched on: personal link id or lower-cased email. */
export function repliedKeys(replies) {
  const ids = new Set(); const emails = new Set();
  for (const r of replies || []) { if (r.contact_id) ids.add(r.contact_id); if (r.email) emails.add(String(r.email).toLowerCase()); }
  return { ids, emails };
}
