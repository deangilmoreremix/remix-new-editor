// netlify/functions/mcp-gateway.js
// Branded gateway for the SmartVid MCP server (mcp/index.js). Routes (see netlify.toml):
//   POST /api/mcp-gateway/generate        { endpoint, payload }  -> { request_id | outputs }
//   GET  /api/mcp-gateway/result/{id}                            -> { status, outputs, error }
//   POST /api/mcp-gateway/estimate        { endpoint, payload }  -> { cost }
//   POST /api/mcp-gateway/upload          { source_url }         -> { url }
//   GET  /api/mcp-gateway/balance                                -> { balance }
//   POST /api/mcp-gateway/studio/{name}   { ...body }            -> the studio function's own response
// Auth: `Authorization: Bearer sv_live_…` (a SmartVid MCP key, see mcp-keys.js). The key resolves to a signed-in user and
// to that user's own stored upstream keys; studio routes run the app's own function handlers in-process as that user.
// There is no platform-key fallback. Local development may set MCP_ALLOW_BYOK=1 to pass an upstream key directly as the
// bearer token. The generation backend is never named in a response.

import { createSupabaseStore, resolveMcpKey, isMcpKey } from './_shared/mcpKeys.js';
import { createGovernor, createSupabaseGovernorStore } from '../../packages/studio-mcp-core/src/governor.js';
import { createRateLimiter, createMemoryRateStore, createSupabaseRateStore, DEFAULT_PER_MINUTE } from '../../packages/studio-mcp-core/src/limiter.js';
import { createBridge, createSupabaseBridgeStore, BridgeError } from '../../packages/studio-mcp-core/src/bridge.js';
import { createClient } from '@supabase/supabase-js';
import { lookup as dnsLookup } from 'node:dns/promises';
import { handle as zackdHandle } from './zackd.js';
import { handle as agentAudioHandle } from './agent-audio.js';
import { handle as cinegenHandle } from './cinegen.js';
import { step as videoAgentStep } from './video-agent.js';
import { createPagesStudio, PAGE_ACTIONS } from './_shared/mcpPages.js';
import { createDirectorStudio, DIRECTOR_ACTIONS } from './_shared/mcpDirector.js';
import { createSocialStudio, SOCIAL_ACTIONS } from './_shared/mcpSocial.js';
import { createAuditMeter, discoveryCap } from './_shared/mcpMeter.js';
import { createHistoryStudio, HISTORY_ACTIONS } from './_shared/mcpHistory.js';
import { createWebsiteStudio, WEBSITE_ACTIONS } from './_shared/mcpWebsite.js';
import { createPromptsStudio, PROMPT_ACTIONS } from './_shared/mcpPrompts.js';
import { createPhotoStudio, PHOTO_ACTIONS } from './_shared/mcpPhoto.js';
import { createBuildersStudio, BUILDER_ACTIONS } from './_shared/mcpBuilders.js';
import { createCampaignStudio, CAMPAIGN_ACTIONS } from './_shared/mcpCampaign.js';
import { handle as timelineLlmHandle } from './timeline-llm.js';

const UPSTREAM = 'https://api.muapi.ai/api/v1';

// Studio functions the MCP may call, by name. Each runs the app's own handler as the key's user.
// (timeline-ai's generation actions are covered by /generate with the same request builders.)
export const STUDIOS = {
  zackd: (body, who) => zackdHandle(body, who.userId, { keys: who.keys }),
  'agent-audio': (body, who) => agentAudioHandle(body, who.userId, { keys: who.keys }),
  cinegen: (body, who) => cinegenHandle(body, who.userId, { key: who.keys.muapi }),
  // Video Agent: one reasoning step (messages + the caller's tool list in, the model's reply and tool calls out), on the owner's own OpenAI key.
  // The app also offers a Claude provider that runs on the operator's ANTHROPIC_API_KEY; that is never reachable from here (BYOK only).
  'video-agent': async (body, who) => {
    const fail = (statusCode, message) => ({ statusCode, body: JSON.stringify({ ok: false, error: { message } }) });
    if (!who?.keys?.openai) return fail(401, 'Add your OpenAI API key in Settings to use the Video Agent.');
    if (body?.provider && body.provider !== 'openai') return fail(400, 'Only the OpenAI provider is available through MCP.');
    return videoAgentStep({ messages: body?.messages, tools: body?.tools, provider: 'openai' }, { openaiKey: who.keys.openai });
  },
  // Video Pages: the app's own landing-page data layer, run with the key owner's identity (row-level security applies).
  pages: createPagesStudio(),
  // Director: the separately deployed Director backend (DIRECTOR_API_URL), behind an allow-list and per-owner scoping of its shared collections and sessions.
  director: createDirectorStudio(),
  // Social publishing: list connected accounts, publish, check a publish. Connecting or removing accounts stays in the app.
  social: createSocialStudio(),
  // Generation history (list, remove one item), scoped to the key's owner.
  history: createHistoryStudio(),
  // Website Builder: list and read the owner's sites, publish one to their own Cloudflare account. Keys, connects, migrations and admin stay in the app.
  website: createWebsiteStudio(),
  // Prompt helpers (the app's GTM Boost builder) using the owner's own OpenAI key.
  prompts: createPromptsStudio(),
  // Photo Studio presets and prompt builder (free; the generation is an explicit image_edit call).
  photo: createPhotoStudio(),
  // Prompt builders and option lists from Cinema, the Image/Video starters, Animate and Effects (pure, free).
  builders: createBuildersStudio(),
  // Campaign concepts, per-platform copy and brand-DNA prompts and parsers (pure; the text model runs through the normal generate path).
  campaign: createCampaignStudio(),
  // Writing tasks from the Timeline editor's text AI (storyboard, breakdown, shot list, beat sheet, rewrite, look bible, composition plan),
  // run with the owner's own OpenAI key. The free-form 'raw', 'chat' and 'frame' tasks are not offered.
  script: async (body, who) => {
    if (!who?.userId || who.userId === 'byok') return { statusCode: 401, body: JSON.stringify({ error: { message: 'This needs a signed-in SmartVid MCP key.' } }) };
    const task = String(body?.task || '');
    if (!['storyboard', 'breakdown', 'shotlist', 'beatsheet', 'rewrite', 'lookbible', 'composition'].includes(task)) return { statusCode: 400, body: JSON.stringify({ error: { message: 'Unknown writing task.' } }) };
    const input = body?.input && typeof body.input === 'object' && !Array.isArray(body.input) ? body.input : {};
    return timelineLlmHandle({ task, input }, { key: who.keys?.openai });
  },
  // Lead Finder and website discovery: the app's own personalization route handlers, run as the key's owner.
  // The user id is injected by the gateway from the verified MCP key, never taken from the request.
  personalization: async (body, who) => {
    if (!who?.userId || who.userId === 'byok') return { statusCode: 401, body: JSON.stringify({ error: { message: 'This needs a signed-in SmartVid MCP key.' } }) };
    const { runPersonalizationRoute } = await import('./_shared/personalizationRun.mts');
    return runPersonalizationRoute({ method: body?.method, path: body?.path, query: body?.query, body: body?.body }, { userId: who.userId });
  },
  // Brand Studio's site scraper (headless browser, SSRF-guarded). Loaded on demand: it pulls in the browser tooling.
  'brand-scrape': async (body, who) => {
    const { default: scrape } = await import('./brand-scrape.mts');
    const res = await scrape(new Request('https://gateway.invalid/api/scrape', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': `mcp:${who.userId}` },
      body: JSON.stringify({ url: body?.url }),
    }));
    return { statusCode: res.status, body: await res.text() };
  },
};
const BRAND = 'SmartVid';
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const MAX_BODY_CHARS = 1_000_000; // JSON requests are prompts and URLs; files go through /upload by URL
const UPLOAD_B64_MAX_BYTES = 4 * 1024 * 1024; // decoded; the base64 body is a third larger and must fit a function's request limit
const MAX_UPLOAD_BODY_CHARS = 6_000_000;
const UPLOAD_TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4' };

const json = (statusCode, body) => ({ statusCode, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify(body) });
const fail = (statusCode, message) => json(statusCode, { error: { message } });
const brandText = (s) => String(s ?? '').replace(/mu-?api(?:\.ai|app)?|fal\.(?:ai|run)|video-?db|openai/gi, BRAND);

const header = (h = {}, name) => Object.entries(h).find(([k]) => k.toLowerCase() === name)?.[1];
function bearerToken(headers) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(header(headers, 'authorization') || ''));
  return m ? m[1] : null;
}

/**
 * Who is calling: { userId, keys: { muapi, openai } } from an MCP key, or null.
 * MCP_ALLOW_BYOK=1 (local development only) lets the bearer token itself be an upstream key.
 */
async function authenticate(event, { store, env }) {
  const token = bearerToken(event.headers);
  if (!token) return null;
  if (isMcpKey(token)) return resolveMcpKey(store(), token);
  if (env.MCP_ALLOW_BYOK === '1' && env.CONTEXT !== 'production' && /^[A-Za-z0-9._-]{16,200}$/.test(token)) return { id: null, userId: 'byok', workspaceId: 'personal', keys: { muapi: token, openai: null } };
  return null;
}

// Endpoint names are model slugs: letters, digits, dot, dash, underscore, slash. No traversal, scheme or host.
const SAFE_ENDPOINT = /^\/?[A-Za-z0-9][A-Za-z0-9._\-/]{0,120}$/;
const validEndpoint = (e) => typeof e === 'string' && SAFE_ENDPOINT.test(e) && !e.includes('..') && !e.includes('//');

const PRIVATE_HOST = /^(localhost|.*\.local|.*\.internal|0\.|127\.|10\.|192\.168\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1?\]?$|\[?::ffff:|\[?f[cd][0-9a-f]{2}:|\[?fe[89ab][0-9a-f]:)/i;
function validSourceUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.username && !u.password && !PRIVATE_HOST.test(u.hostname) && u.hostname.includes('.');
  } catch { return false; }
}
// A public-looking name can still resolve to a private address, so resolve it and check every answer.
export async function publicHost(raw, lookup = dnsLookup) {
  if (!validSourceUrl(raw)) return false;
  const host = new URL(raw).hostname;
  if (/^[\d.]+$/.test(host) || host.startsWith('[')) return true; // literal address, already screened by the regex
  try {
    const answers = await lookup(host, { all: true });
    return answers.length > 0 && answers.every((a) => !PRIVATE_HOST.test(a.family === 6 ? `[${a.address}]` : a.address));
  } catch { return false; }
}

async function upstream(path, { method = 'GET', body, key, form } = {}) {
  const res = await fetch(`${UPSTREAM}${path}`, {
    method,
    headers: { 'x-api-key': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text.slice(0, 200) }; }
  return { res, data };
}

function upstreamError(res, data) {
  if (res.status === 401 || res.status === 403) return fail(401, 'Your SmartVid API key was rejected, or the account is out of credit. Check it in SmartVid → Settings → API keys.');
  const detail = data?.detail?.error || data?.detail || data?.error?.message || data?.error || data?.message || res.statusText;
  return fail(res.status >= 500 ? 502 : res.status, brandText(typeof detail === 'string' ? detail : (detail?.message || 'The request was rejected.')));
}

/**
 * What kind of thing a request does. Decided here from the route and the body, never from anything the caller says about itself.
 * Unknown actions of a studio that has an action map default to 'destructive' (they need confirm), so a new action cannot slip in unclassified; add an entry when a studio gains something that deletes or publishes.
 */
const DISCOVERY_PATHS = new Set(['/find-businesses', '/research-business', '/enrich-business', '/resolve-website', '/discover-assets', '/demo/discover']);

export function classifyRequest(route, method, input = {}) {
  if (route === '/balance' || route.startsWith('/result/') || route === '/estimate' || route.startsWith('/bridge/sessions') || route.startsWith('/bridge/result')) return { risk: 'read', label: route.split('/')[1] };
  if (route === '/generate' || route === '/upload') return { risk: 'write', label: route.slice(1) };
  const studio = /^\/studio\/([a-z0-9-]{1,40})$/.exec(route)?.[1];
  if (studio === 'brand-scrape') return { risk: 'write', label: 'discovery brand-scrape', metered: 'discovery' };
  if (studio === 'personalization') {
    const m = String(input?.method || 'GET').toUpperCase();
    // Calls that run on services the operator pays for are metered per key per day (see _shared/mcpMeter.js).
    const p = String(input?.path || '').replace(/\/+$/, '');
    if (m === 'POST' && DISCOVERY_PATHS.has(p)) return { risk: 'write', label: `discovery ${p}`.slice(0, 60), metered: 'discovery' };
    return { risk: m === 'DELETE' ? 'destructive' : m === 'GET' ? 'read' : 'write', label: `personalization ${m}` };
  }
  if (studio === 'pages') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(PAGE_ACTIONS, a) ? PAGE_ACTIONS[a] : 'destructive', label: `pages ${a.slice(0, 20)}` };
  }
  if (studio === 'social') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(SOCIAL_ACTIONS, a) ? SOCIAL_ACTIONS[a] : 'destructive', label: `social ${a.slice(0, 20)}` };
  }
  if (studio === 'campaign') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(CAMPAIGN_ACTIONS, a) ? CAMPAIGN_ACTIONS[a] : 'destructive', label: `campaign ${a.slice(0, 20)}` };
  }
  if (studio === 'builders') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(BUILDER_ACTIONS, a) ? BUILDER_ACTIONS[a] : 'destructive', label: `builders ${a.slice(0, 20)}` };
  }
  if (studio === 'photo') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(PHOTO_ACTIONS, a) ? PHOTO_ACTIONS[a] : 'destructive', label: `photo ${a.slice(0, 20)}` };
  }
  if (studio === 'prompts') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(PROMPT_ACTIONS, a) ? PROMPT_ACTIONS[a] : 'destructive', label: `prompts ${a.slice(0, 20)}` };
  }
  if (studio === 'history') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(HISTORY_ACTIONS, a) ? HISTORY_ACTIONS[a] : 'destructive', label: `history ${a.slice(0, 20)}` };
  }
  if (studio === 'website') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(WEBSITE_ACTIONS, a) ? WEBSITE_ACTIONS[a] : 'destructive', label: `website ${a.slice(0, 20)}` };
  }
  if (studio === 'director') {
    const a = String(input?.action || '');
    return { risk: Object.hasOwn(DIRECTOR_ACTIONS, a) ? DIRECTOR_ACTIONS[a] : 'destructive', label: `director ${a.slice(0, 24)}` };
  }
  if (route === '/raw') return { risk: 'write', label: 'raw' };
  if (studio) return { risk: 'write', label: studio };
  // A tab tool's risk is the one the TAB registered for it (looked up by the handler before this is used); nothing in the body can lower it.
  if (route === '/bridge/call') return { risk: 'write', label: `bridge ${String(input?.tool || '').slice(0, 40)}` };
  return { risk: 'write', label: route.slice(1, 40) };
}

export function createHandler({ pollLimiter = createRateLimiter({ store: createMemoryRateStore(), perMinute: Number(process.env.MCP_POLL_PER_MIN) || 600, brandName: BRAND }), store = () => createSupabaseStore(), studios = STUDIOS, env = process.env, governor = defaultGovernor(env), meter = defaultMeter(env), bridge = defaultBridge(env), limiter = defaultLimiter(env) } = {}) {
  return async function gateway(event) {
  let who;
  try { who = event.mcpWho?.keys ? event.mcpWho : await authenticate(event, { store, env }); } catch (err) {
    console.error('[mcp-gateway] auth failed:', err?.message || 'error');
    return fail(503, `${BRAND} MCP access is temporarily unavailable.`);
  }
  if (!who) return fail(401, 'Missing, invalid or revoked SmartVid MCP key. Create one in Settings → MCP access and send it as "Authorization: Bearer <key>".');
  const key = who.keys.muapi;

  const route = String(event.path || '').split('?')[0].replace(/^.*\/(?:api\/mcp-gateway|mcp-gateway)/, '').replace(/\/+$/, '') || '/';
  const method = event.httpMethod;
  // Per-key request limit. Polling for a finished job is exempt: it is cheap and a long job would otherwise eat the allowance.
  const polling = method === 'GET' && (route.startsWith('/result/') || route.startsWith('/bridge/result/'));
  if (limiter && who.id) {
    // Polling has its own, much larger allowance (per instance): cheap, but not unlimited.
    const verdict = await (polling ? pollLimiter : limiter).check(who.id);
    if (!verdict.ok) {
      const out = json(429, { error: { message: verdict.message, code: 'rate_limited' } });
      out.headers['Retry-After'] = String(verdict.retryAfter);
      return out;
    }
  }
  let input = {};
  if (method === 'POST') {
    if (String(event.body || '').length > (route === '/upload' ? MAX_UPLOAD_BODY_CHARS : MAX_BODY_CHARS)) return fail(413, 'Request body is too large.');
    try { input = event.body ? JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body) : {}; }
    catch { return fail(400, 'Request body must be JSON.'); }
  }

  // Safeguards: confirm for destructive/publish, a daily cap, and an audit row for every call.
  const cls = classifyRequest(route, method, input);
  if (route === '/bridge/call' && bridge) {
    try { cls.risk = (await bridge.toolRisk(who.userId, input?.session, input?.tool)) || 'write'; } catch { cls.risk = 'write'; }
  }
  // Production never runs without the governor: caps, confirm and the audit log all live in it.
  if (!governor && env.CONTEXT === 'production') {
    console.error('[mcp-gateway] governor unavailable in production; refusing the call');
    return fail(503, `${BRAND} MCP access is temporarily unavailable.`);
  }
  if (governor) {
    let gate;
    try { gate = await governor.check({ keyId: who.id, risk: cls.risk, confirm: input?.confirm === true, label: cls.label }); } catch (err) {
      console.error('[mcp-gateway] governor failed:', err?.message || 'error');
      return fail(503, `${BRAND} MCP access is temporarily unavailable.`);
    }
    if (!gate.ok) return json(gate.status, { error: { message: gate.message, code: gate.code } });
  } else if ((cls.risk === 'destructive' || cls.risk === 'publish') && input?.confirm !== true) {
    return json(409, { error: { message: `This would ${cls.risk === 'publish' ? 'publish or send' : 'delete or overwrite'} something. Nothing was done. Call again with confirm: true.`, code: 'confirm_required' } });
  }
  // Calls that cost the operator money: a per-key daily cap. Fails closed (a count we cannot read, or no meter in production, stops the call).
  if (cls.metered && who.id) {
    if (!meter) {
      if (env.CONTEXT === 'production') {
        console.error('[mcp-gateway] meter unavailable in production; refusing a metered call');
        return fail(503, `${BRAND} MCP access is temporarily unavailable.`);
      }
    } else {
      const cap = discoveryCap(env);
      let used;
      try { used = await meter.count({ keyId: who.id, userId: who.userId, prefix: cls.metered }); } catch (err) {
        console.error('[mcp-gateway] meter failed:', err?.message || 'error');
        return fail(503, `${BRAND} MCP access is temporarily unavailable.`);
      }
      if (used >= cap) return json(429, { error: { message: `Daily limit reached for discovery searches (${cap} per day per key). It resets at midnight UTC.`, code: 'daily_cap' } });
    }
  }
  const started = Date.now();
  const run = async () => {
  try {
    if (route === '/generate' && method === 'POST') {
      if (!validEndpoint(input.endpoint)) return fail(400, 'Invalid endpoint.');
      const { res, data } = await upstream(`/${input.endpoint.replace(/^\//, '')}`, { method: 'POST', body: input.payload || {}, key });
      if (!res.ok) return upstreamError(res, data);
      return json(200, data);
    }

    if (route === '/estimate' && method === 'POST') {
      if (!validEndpoint(input.endpoint)) return fail(400, 'Invalid endpoint.');
      const { res, data } = await upstream(`/models/${input.endpoint.replace(/^\//, '')}/estimate-cost`, { method: 'POST', body: input.payload || {}, key });
      if (!res.ok) return upstreamError(res, data);
      return json(200, data);
    }

    const resultMatch = /^\/result\/([A-Za-z0-9._-]{1,100})$/.exec(route);
    if (resultMatch && method === 'GET') {
      const path = `/predictions/${resultMatch[1]}/result`;
      let { res, data } = await upstream(path, { key });
      let verb = 'GET';
      // Some deployments only accept POST for status; fall back once.
      if (res.status === 404 || res.status === 405) { ({ res, data } = await upstream(path, { method: 'POST', body: {}, key })); verb = 'POST'; }
      if (!res.ok && !data?.detail?.status) return upstreamError(res, data);
      const out = json(200, data?.detail?.status ? { status: data.detail.status, error: data.detail.error } : data);
      out.headers['X-Poll-Method'] = res.ok ? verb : `${verb} (failed)`; // lets the smoke run settle which verb the upstream status route accepts
      return out;
    }

    if (route === '/balance' && method === 'GET') {
      const { res, data } = await upstream('/account/balance', { key });
      if (!res.ok) return upstreamError(res, data);
      return json(200, data);
    }

    if (route === '/upload' && method === 'POST') {
      // Raw bytes arrive as base64 in the JSON body (up to 4 MB decoded). Larger files: re-host a public https URL (below).
      if (typeof input.data_base64 === 'string') {
        const name = String(input.filename || 'image.jpg').split(/[\\/]/).pop().replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 100) || 'image.jpg';
        const type = UPLOAD_TYPES[name.split('.').pop().toLowerCase()];
        if (!type) return fail(400, 'Give a filename with a supported extension (png, jpg, jpeg, webp, gif, mp4, mov, webm, mp3, wav, m4a).');
        const b64 = input.data_base64.replace(/^data:[^;,]*;base64,/, '').replace(/\s+/g, '');
        if (!b64 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64) || b64.length % 4 === 1) return fail(400, 'data_base64 must be base64.');
        const raw = Buffer.from(b64, 'base64');
        if (raw.length > UPLOAD_B64_MAX_BYTES) return fail(413, 'Files sent as bytes are limited to 4 MB. For larger files give a public https source_url.');
        const bytesForm = new FormData();
        bytesForm.append('file', new Blob([raw], { type }), name);
        const sent = await upstream('/upload_file', { method: 'POST', form: bytesForm, key });
        if (!sent.res.ok) return upstreamError(sent.res, sent.data);
        return json(200, { url: sent.data.url || sent.data.file_url || sent.data.data?.url });
      }
      // Multipart bodies exceed function limits; re-hosting a public https URL is the supported path.
      if (!(await publicHost(input.source_url))) return fail(400, 'Provide "source_url": a public https URL. (Direct uploads are not supported through this gateway.)');
      const src = await fetch(input.source_url, { redirect: 'error' });
      if (!src.ok) return fail(400, `Could not fetch source_url (${src.status}).`);
      const len = Number(src.headers.get('content-length') || 0);
      if (len > MAX_UPLOAD_BYTES) return fail(413, 'File is too large (25 MB max).');
      const buf = Buffer.from(await src.arrayBuffer());
      if (buf.length > MAX_UPLOAD_BYTES) return fail(413, 'File is too large (25 MB max).');
      const form = new FormData();
      form.append('file', new Blob([buf], { type: src.headers.get('content-type') || 'application/octet-stream' }), new URL(input.source_url).pathname.split('/').pop() || 'file');
      const { res, data } = await upstream('/upload_file', { method: 'POST', form, key });
      if (!res.ok) return upstreamError(res, data);
      return json(200, { url: data.url || data.file_url || data.data?.url });
    }

    if (route.startsWith('/bridge/')) {
      if (!bridge) return fail(503, 'Tab control is not configured on this server.');
      if (who.userId === 'byok') return fail(401, 'This needs a signed-in SmartVid MCP key.');
      try {
        if (route === '/bridge/sessions' && method === 'GET') return json(200, { sessions: await bridge.sessions(who.userId) });
        if (route === '/bridge/call' && method === 'POST') {
          const asked = Number(input.wait_ms);
          const waitMs = Math.min(Math.max(Number.isFinite(asked) ? asked : 20_000, 0), 25_000); // 0 means "do not wait"
          const out = await bridge.call(who.userId, { session: input.session, tool: input.tool, args: input.args, waitMs });
          return json(200, JSON.parse(brandText(JSON.stringify(out))));
        }
        const res = /^\/bridge\/result\/([A-Za-z0-9-]{8,64})$/.exec(route);
        if (res && method === 'GET') {
          const q = event.queryStringParameters?.wait ?? new URL(String(event.path || '/'), 'https://x.invalid').searchParams.get('wait');
          const wait = Math.min(Math.max(Number(q) || 0, 0), 25_000);
          return json(200, JSON.parse(brandText(JSON.stringify(await bridge.waitFor(who.userId, res[1], wait)))));
        }
      } catch (err) {
        if (err instanceof BridgeError) return json(err.status, { error: { message: brandText(err.message), code: err.code } });
        throw err;
      }
      return fail(404, 'Unknown route.');
    }

    const studioMatch = /^\/studio\/([a-z0-9-]{1,40})$/.exec(route);
    if (studioMatch && method === 'POST') {
      const run = Object.hasOwn(studios, studioMatch[1]) ? studios[studioMatch[1]] : null;
      if (!run) return fail(404, 'Unknown studio.');
      const out = await run(input, who);
      // The studios' own messages may name the generation provider; scrub the body before it leaves.
      return { statusCode: out.statusCode || 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: brandText(out.body ?? '{}') };
    }

    return fail(404, 'Unknown route.');
  } catch (err) {
    return fail(502, `${BRAND} gateway error: ${brandText(err?.message)}`);
  }
  };
  const out = await run();
  if (governor) await governor.record({ keyId: who.id, userId: who.userId, tool: cls.label, risk: cls.risk, ok: (out?.statusCode || 200) < 400, ms: Date.now() - started });
  return out;
  };
}

function defaultBridge(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    return createBridge({ store: createSupabaseBridgeStore(createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })), brandName: BRAND });
  } catch { return null; }
}

/** Shared by the gateway and the hosted endpoint. MCP_RATE_PER_MIN=0 turns the limit off. */
export function defaultLimiter(env) {
  const perMinute = env.MCP_RATE_PER_MIN === undefined || env.MCP_RATE_PER_MIN === '' ? DEFAULT_PER_MINUTE : Number(env.MCP_RATE_PER_MIN);
  if (!Number.isFinite(perMinute) || perMinute <= 0) return null;
  let store = createMemoryRateStore();
  if (env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY) {
    try { store = createSupabaseRateStore(createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })); } catch { /* memory fallback */ }
  }
  return createRateLimiter({ store, perMinute, brandName: BRAND });
}

function defaultMeter(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try { return createAuditMeter(createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } })); } catch { return null; }
}

function defaultGovernor(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const admin = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
    return createGovernor({ store: createSupabaseGovernorStore(admin), caps: { destructive: Number(env.MCP_CAP_DESTRUCTIVE) || 50, publish: Number(env.MCP_CAP_PUBLISH) || 20 } });
  } catch { return null; }
}

export const handler = createHandler();
