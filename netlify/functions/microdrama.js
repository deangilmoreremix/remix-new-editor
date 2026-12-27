/**
 * Netlify function: microdrama
 *
 * Proxy to the MicroDrama gateway, which runs the unmodified upstream pipeline
 * (github.com/Anil-matcha/Open-AI-Micro-Drama-Generator). The gateway and its deploy files live in the OpenHiggsBolt
 * repo under apps/microdrama; both apps share that one deployment.
 *
 * POST /api/microdrama            { mode, style, idea, script, user_requirement }  → { job_id }
 * GET  /api/microdrama?job=<id>                                                    → { status, progress, message, video_url? }
 *
 * Step-by-step projects (contract: OpenHiggsBolt apps/microdrama/STUDIO_API.md):
 * GET|POST|PATCH /api/microdrama?project=<id|new|list>[&op=actions|estimate]
 *
 * Clerk session + paid access; generation runs on the user's own MuAPI key (X-MuAPI-Key).
 * `owner` and `muapi_key` are always added here, never taken from the browser.
 */
/* global AbortSignal */
import { withClerkAuth } from './_shared/clerkAuth.js';
import { hasPaidAccess } from './_shared/paidAccess.js';
import { userMuapiKey, NEED_MUAPI_KEY } from './_shared/byok.js';

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
const fail = (statusCode, error) => json(statusCode, { error });
const ID = /^[0-9a-f]{32}$/;
const pickDefined = (body, keys) => Object.fromEntries(keys.filter((k) => body[k] !== undefined).map((k) => [k, body[k]]));
const parseBody = (raw) => { try { const b = JSON.parse(raw || ''); return b && typeof b === 'object' ? b : null; } catch { return null; } };

// The gateway answers with relative signed /media/... paths; the browser needs absolute ones.
const absoluteMedia = (value, base) => {
  if (typeof value === 'string') return value.startsWith('/media/') ? `${base}${value}` : value;
  if (Array.isArray(value)) return value.map((v) => absoluteMedia(v, base));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, absoluteMedia(v, base)]));
  return value;
};

/** The gateway request for a ?project= call, or { error: [status, message] }. */
function projectRequest(event, owner) {
  const { project = '', op = '' } = event.queryStringParameters || {};
  const method = event.httpMethod;
  const no = { error: [404, 'Not found'] };
  const invalid = { error: [400, 'Invalid request'] };
  const send = (path, body, verb = method) => ({ path, method: verb, body: JSON.stringify(body) });
  if (method === 'GET') {
    if (op) return no;
    if (project === 'list') return { path: `/projects?owner=${encodeURIComponent(owner)}`, method };
    return ID.test(project) ? { path: `/projects/${project}?owner=${encodeURIComponent(owner)}`, method } : no;
  }
  if (method !== 'POST' && method !== 'PATCH') return no;
  const body = parseBody(event.body);
  if (!body) return invalid;
  if (method === 'PATCH') {
    if (op || !ID.test(project)) return no;
    return send(`/projects/${project}`, { ...pickDefined(body, ['settings', 'story', 'scenes', 'assets', 'shots']), owner });
  }
  if (project === 'new' && !op) return send('/projects', { owner, settings: body.settings });
  if (!ID.test(project) || (op !== 'actions' && op !== 'estimate')) return no;
  const key = userMuapiKey(event.headers);
  if (!key) return { error: [400, NEED_MUAPI_KEY] };
  const fields = op === 'actions' ? ['action', 'ids', 'instruction', 'skip_missing'] : ['action', 'ids'];
  return send(`/projects/${project}/${op}`, { ...pickDefined(body, fields), owner, muapi_key: key });
}

export async function handle(event, { fetchImpl = fetch, paid = hasPaidAccess } = {}) {
  if (!(await paid(event.auth))) return fail(403, 'MicroDrama Studio needs SmartVideo full access.');
  const base = (process.env.MICRODRAMA_GATEWAY_URL || '').replace(/\/+$/, '');
  const token = process.env.MICRODRAMA_GATEWAY_TOKEN;
  if (!base || !token) return fail(503, 'MicroDrama Studio is not set up on this site yet');

  const owner = event.auth.userId;
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  let url;
  let init = { headers };

  const isProject = event.queryStringParameters?.project !== undefined;

  if (isProject) {
    const req = projectRequest(event, owner);
    if (req.error) return fail(...req.error);
    url = `${base}${req.path}`;
    init = { ...init, method: req.method, ...(req.body ? { body: req.body } : {}) };
  } else if (event.httpMethod === 'POST') {
    const key = userMuapiKey(event.headers);
    if (!key) return fail(400, NEED_MUAPI_KEY);
    let body;
    try { body = JSON.parse(event.body || ''); } catch { return fail(400, 'Invalid request'); }
    const { idea, script, style, mode, user_requirement, aspect_ratio, clip_seconds, video_model } = body || {};
    url = `${base}/jobs`;
    init = { ...init, method: 'POST', body: JSON.stringify({ idea, script, style, mode, user_requirement, aspect_ratio, clip_seconds, video_model, owner, muapi_key: key }) };
  } else {
    const job = event.queryStringParameters?.job || '';
    if (event.httpMethod !== 'GET' || !/^[0-9a-f]{32}$/.test(job)) return fail(404, 'Not found');
    url = `${base}/jobs/${job}?owner=${encodeURIComponent(owner)}`;
  }

  try {
    const res = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(9_000) });
    const data = await res.json();
    if (!res.ok) return fail(res.status, typeof data.detail === 'string' ? data.detail : 'MicroDrama request failed');
    if (isProject) return json(res.status === 202 ? 202 : 200, absoluteMedia(data, base));
    const { video_path: videoPath, ...rest } = data;
    return json(200, videoPath ? { ...rest, video_url: `${base}${videoPath}` } : rest);
  } catch {
    return fail(502, 'The MicroDrama server did not answer. Try again in a moment.');
  }
}

export const handler = withClerkAuth((event) => handle(event));
