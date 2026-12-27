/**
 * Netlify function: microdrama
 *
 * Proxy to the MicroDrama gateway, which runs the unmodified upstream pipeline
 * (github.com/Anil-matcha/Open-AI-Micro-Drama-Generator). The gateway and its deploy files live in the OpenHiggsBolt
 * repo under apps/microdrama; both apps share that one deployment.
 *
 * POST /api/microdrama            { mode, style, idea, script, user_requirement, characters?, images? }  → { job_id }
 *   characters/images: up to 3 each of { name, url }, url being a MuAPI upload made by the browser. Never fetched here.
 * GET  /api/microdrama?job=<id>                                                    → { status, progress, message, video_url? }
 * Clerk session + paid access; generation runs on the user's own MuAPI key (X-MuAPI-Key).
 */
/* global AbortSignal */
import { withClerkAuth } from './_shared/clerkAuth.js';
import { hasPaidAccess } from './_shared/paidAccess.js';
import { userMuapiKey, NEED_MUAPI_KEY } from './_shared/byok.js';
import { uploadPayload, uploadsError } from '../../src/lib/microdrama/uploads.js';

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fail = (statusCode, error) => json(statusCode, { error });

export async function handle(event, { fetchImpl = fetch, paid = hasPaidAccess } = {}) {
  if (!(await paid(event.auth))) return fail(403, 'AI Micro Drama needs SmartVideo full access.');
  const base = (process.env.MICRODRAMA_GATEWAY_URL || '').replace(/\/+$/, '');
  const token = process.env.MICRODRAMA_GATEWAY_TOKEN;
  if (!base || !token) return fail(503, 'AI Micro Drama is not set up on this site yet');

  const owner = event.auth.userId;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  let url;
  let init = { headers };

  if (event.httpMethod === 'POST') {
    const key = userMuapiKey(event.headers);
    if (!key) return fail(400, NEED_MUAPI_KEY);
    let body;
    try { body = JSON.parse(event.body || ''); } catch { return fail(400, 'Invalid request'); }
    const { idea, script, style, mode, user_requirement, aspect_ratio, clip_seconds, video_model, characters = [], images = [] } = body || {};
    const bad = uploadsError(characters, images);
    if (bad) return fail(400, bad);
    url = `${base}/jobs`;
    init = { ...init, method: 'POST', body: JSON.stringify({ idea, script, style, mode, user_requirement, aspect_ratio, clip_seconds, video_model, characters: uploadPayload(characters), images: uploadPayload(images), owner, muapi_key: key }) };
  } else {
    const job = event.queryStringParameters?.job || '';
    if (event.httpMethod !== 'GET' || !/^[0-9a-f]{32}$/.test(job)) return fail(404, 'Not found');
    url = `${base}/jobs/${job}?owner=${encodeURIComponent(owner)}`;
  }

  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(9_000) });
    const data = await res.json();
    if (!res.ok) return fail(res.status, typeof data.detail === 'string' ? data.detail : 'AI Micro Drama request failed');
    const { video_path: videoPath, ...rest } = data;
    return json(200, videoPath ? { ...rest, video_url: `${base}${videoPath}` } : rest);
  } catch {
    return fail(502, 'The AI Micro Drama server did not answer. Try again in a moment.');
  }
}

export const handler = withClerkAuth((event) => handle(event));
