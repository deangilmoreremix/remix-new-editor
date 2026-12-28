// Timeline AI tools. Request building is the app's own code (src/lib/muapi/frameModels.js, the same builders
// netlify/functions/timeline-ai.js uses), so these tools cannot drift from what the editor sends.
import directorAgents from './director-agents.json' with { type: 'json' };
import { z } from '../packages/studio-mcp-core/src/index.js';
import {
  FIRST_LAST_FRAME_MODELS, VIDEO_EXTEND_MODELS, MUSIC_MODELS, LAYER_MODELS, WATERMARK_MODELS,
  buildFirstLastFramePayload, buildVideoExtendPayload, buildExtendBeforePayload, buildMusicPayload, buildLayerPayload, buildWatermarkPayload,
} from '../src/lib/muapi/frameModels.js';
import { DATA_API_DOMAINS, findDataApi, searchDataApis } from './dataApis.js';

const keys = (t) => Object.keys(t);
const oneOf = (t) => z.enum(keys(t)).optional().describe(`One of: ${keys(t).join(', ')}`);
const url = (what) => z.string().url().describe(`${what} (public https URL; use upload_file for local files)`);

export const customTools = [
  {
    name: 'video_fill_gap', timeoutMs: 600_000,
    description: 'Generate a clip that bridges two frames (first + last frame to video). With only one frame, it is used for both ends.',
    input: { first_frame_url: url('First frame').optional(), last_frame_url: url('Last frame').optional(), prompt: z.string().optional(), duration: z.number().optional().describe('Seconds (clamped to the model range)'), resolution: z.string().optional(), model: oneOf(FIRST_LAST_FRAME_MODELS) },
    build: (a) => buildFirstLastFramePayload({ model: a.model, firstFrameUrl: a.first_frame_url, lastFrameUrl: a.last_frame_url, prompt: a.prompt, duration: a.duration, resolution: a.resolution }),
  },
  {
    name: 'video_extend', timeoutMs: 600_000,
    description: 'Extend a clip: direction "after" continues it from its own video; "before" animates a lead-in that ends on its first frame.',
    input: { direction: z.enum(['after', 'before']).describe('Extend after or before the clip'), video_url: url('Clip video (direction=after)').optional(), first_frame_url: url('Clip first frame (direction=before)').optional(), prompt: z.string().optional(), duration: z.number().optional(), model: z.string().optional().describe(`after: ${keys(VIDEO_EXTEND_MODELS).join(', ')}; before: ${keys(FIRST_LAST_FRAME_MODELS).join(', ')}`) },
    build: (a) => (a.direction === 'before'
      ? buildExtendBeforePayload({ model: a.model, firstFrameUrl: a.first_frame_url, prompt: a.prompt, duration: a.duration })
      : buildVideoExtendPayload({ model: a.model, videoUrl: a.video_url, prompt: a.prompt, duration: a.duration })),
  },
  {
    name: 'video_remove_watermark', timeoutMs: 600_000,
    description: 'Remove a watermark from a video.',
    input: { video_url: url('Video'), model: oneOf(WATERMARK_MODELS) },
    build: (a) => buildWatermarkPayload({ model: a.model, videoUrl: a.video_url }),
  },
  {
    name: 'image_layers', timeoutMs: 300_000,
    description: 'Split an image into separate transparent layers (foreground, mid-ground, background).',
    input: { image_url: url('Image'), prompt: z.string().optional(), model: oneOf(LAYER_MODELS) },
    build: (a) => buildLayerPayload({ model: a.model, imageUrl: a.image_url, prompt: a.prompt }),
  },
  {
    name: 'music_create', timeoutMs: 300_000,
    description: 'Create a music track. Instrumental from a description, or with vocals when lyrics are given (then style tags are used).',
    input: { prompt: z.string().optional().describe('Describe the music (instrumental)'), lyrics: z.string().optional(), style: z.string().optional().describe('Style tags, e.g. "cinematic orchestral"'), title: z.string().optional(), duration: z.number().optional().describe('Seconds, 10-180'), model: oneOf(MUSIC_MODELS) },
    build: (a) => buildMusicPayload({ model: a.model, prompt: a.prompt, lyrics: a.lyrics, style: a.style, title: a.title, duration: a.duration, instrumental: !a.lyrics }),
  },
];

// ── Video Agent studio (netlify/functions/video-agent.js: one model step on the owner's own OpenAI key) ──────────────
customTools.push({
  name: 'video_agent_step',
  timeoutMs: 150_000,
  description: 'One step of the Animation Agent: send the conversation and the tools you can run, get back the model\'s reply and any tool calls. Uses your own OpenAI key. You run the tools and send their results back in the next step; to edit a timeline use the timeline_* tools with a tab connected.',
  input: {
    messages: z.array(z.record(z.string(), z.any())).min(1).max(400).describe('[{ role: "user", text }, { role: "assistant", ... }, { role: "tool_results", results: [...] }], starting with a user message'),
    tools: z.array(z.record(z.string(), z.any())).max(40).describe('Tools the agent may call: [{ name, description, parameters }]'),
  },
  run: (a, client) => client.studio('video-agent', { messages: a.messages, tools: a.tools }),
});

// ── Website Builder (netlify/functions/_shared/mcpWebsite.js: the owner's own sites; keys, connects, migrations and admin stay in the app) ──
const SITE_ID = z.string().describe('Site id from website_builder_list');
customTools.push(
  { name: 'website_builder_list', risk: 'read', description: 'Your Website Builder sites with their preview and live links. Open Website Builder once in the app first so it has a profile for you.', input: { limit: z.number().int().min(1).max(100).optional() }, run: (a, client) => client.studio('website', { action: 'list', limit: a.limit }) },
  { name: 'website_builder_get', risk: 'read', description: 'One site: title, links, file names and the home page HTML (when it is small).', input: { id: SITE_ID }, run: (a, client) => client.studio('website', { action: 'get', id: a.id }) },
  {
    name: 'website_builder_deploy', risk: 'publish',
    description: 'Publish page HTML (up to 2 MB) for one of your sites to your own Cloudflare Pages account, and get its live link. Needs confirm: true. Your Cloudflare account must already be connected in the app; connecting it is never a tool.',
    input: { id: SITE_ID, html: z.string().min(1).max(2_000_000).describe('The full page HTML to publish') },
    run: (a, client) => client.studio('website', { action: 'deploy', id: a.id, html: a.html }),
  },
);

// ── Data APIs: read-only lookups (SEO, lead enrichment, scraping/social-read, market data, web research) on your own key ──────
const DATA_API_NAME = z.string().min(2).max(80).describe('api_name from data_api_search');
const badInput = (message) => Object.assign(new Error(message), { code: 'BAD_INPUT' });
const dataApi = (name, input) => {
  const api = findDataApi(name);
  if (!api) throw badInput('Unknown data API. Use data_api_search to find the names.');
  const missing = (api.required_fields || []).filter((f) => input == null || input[f] === undefined || input[f] === '');
  if (missing.length) throw badInput(`Missing required input: ${missing.join(', ')}. Fields: ${(api.input_fields || []).join(', ')}.`);
  return api;
};
customTools.push(
  {
    name: 'data_api_search', risk: 'read',
    description: 'Search the read-only data APIs: SEO (backlinks, rankings), lead enrichment (companies, people, emails), scraping and social reads, market data and web research. Returns each one\'s name, inputs and listed price. Free; nothing is called.',
    input: { query: z.string().max(200).optional().describe('e.g. "backlinks", "company enrichment", "public posts"'), domain: z.enum(DATA_API_DOMAINS).optional(), limit: z.number().int().min(1).max(50).optional() },
    run: async (a) => searchDataApis(a),
  },
  {
    name: 'data_api_estimate', risk: 'read',
    description: 'Get the current price quote for one data API and input before calling it. Free.',
    input: { api_name: DATA_API_NAME, input: z.record(z.string(), z.any()).describe('The JSON input for that API (see its input_fields)') },
    run: async (a, client) => { const api = dataApi(a.api_name, a.input); return { api_name: api.api_name, quote: await client.estimate(api.api_name, a.input) }; },
  },
  {
    name: 'data_api_call', timeoutMs: 300_000,
    description: 'Run one data API lookup on your own credits. max_cost_usd is required: a fresh quote is fetched first and the call is refused, with nothing spent, if the quote is higher. Waits for the result unless wait is false.',
    input: { api_name: DATA_API_NAME, input: z.record(z.string(), z.any()).describe('The JSON input for that API'), max_cost_usd: z.number().min(0).max(1000).describe('The most you accept to spend on this call, in USD'), wait: z.boolean().optional() },
    run: async (a, client) => {
      const api = dataApi(a.api_name, a.input);
      const quote = await client.estimate(api.api_name, a.input);
      const cost = Number(quote?.cost);
      if (!Number.isFinite(cost)) throw badInput('Could not get a price quote for this call, so nothing was run.');
      if (cost > a.max_cost_usd) return { status: 'refused', reason: 'quote_above_limit', quoted_cost_usd: cost, max_cost_usd: a.max_cost_usd, message: 'The current quote is higher than max_cost_usd. Nothing was run or charged.' };
      const submitted = await client.submit(api.api_name, a.input);
      const id = submitted.request_id || submitted.id;
      if (!id) return { status: 'completed', quoted_cost_usd: cost, outputs: submitted.outputs || [], result: submitted };
      if (a.wait === false) return { status: 'processing', request_id: id, quoted_cost_usd: cost };
      return { quoted_cost_usd: cost, ...(await client.wait(id, { timeoutMs: 300_000 })) };
    },
  },
);

// ── Zack D studio (netlify/functions/zackd.js, run as the key's owner) ──────────────────────────────
// The studio function speaks { action: 'trends' | 'script' | 'submit' | 'status' }; the gateway returns its own JSON.
async function zackdWait(client, requestId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const r = await client.studio('zackd', { action: 'status', requestId });
    if (r.status === 'done') return { status: 'completed', request_id: requestId, url: r.url };
    if (r.status === 'failed') return { status: 'failed', request_id: requestId, error: r.error };
    if (Date.now() >= deadline) return { status: 'processing', request_id: requestId };
    await client.sleep(4000);
  }
}

customTools.push(
  {
    name: 'zackd_trends',
    description: 'Zack D studio: suggest trending topics for a curiosity-loop short (needs your OpenAI key saved in Settings).',
    input: { query: z.string().max(200).optional().describe('Niche or keyword') },
    run: (a, client) => client.studio('zackd', { action: 'trends', query: a.query }),
  },
  {
    name: 'zackd_script',
    description: 'Zack D studio: turn a topic into a beat map (script with visual and narration per beat).',
    input: { topic: z.string().min(1).max(200), max_beats: z.number().int().min(2).max(12).optional() },
    run: (a, client) => client.studio('zackd', { action: 'script', topic: a.topic, maxBeats: a.max_beats }),
  },
  {
    name: 'zackd_submit',
    description: 'Zack D studio: make one media asset. kind=image (prompt), clip (image_url + prompt), tts (text), music (prompt or mood), captions (video_url). Waits for the result unless wait=false.',
    input: {
      kind: z.enum(['image', 'clip', 'tts', 'music', 'captions']),
      prompt: z.string().optional(), text: z.string().optional(), mood: z.string().optional(), voice: z.string().optional(),
      image_url: z.string().url().optional(), video_url: z.string().url().optional(),
      aspect: z.enum(['9:16', '16:9', '1:1']).optional(), duration: z.number().optional(), language: z.string().optional(), theme: z.string().optional(),
      wait: z.boolean().optional().describe('Wait for the result (default true)'),
    },
    run: async (a, client) => {
      const body = { action: 'submit', kind: a.kind, prompt: a.prompt, text: a.text, mood: a.mood, voice: a.voice, imageUrl: a.image_url, videoUrl: a.video_url, aspect: a.aspect, duration: a.duration, language: a.language, theme: a.theme };
      const r = await client.studio('zackd', body);
      if (r.status === 'done') return { status: 'completed', url: r.url };
      if (!r.requestId) return r;
      return a.wait === false ? { status: 'processing', request_id: r.requestId } : zackdWait(client, r.requestId, 600_000);
    },
  },
  {
    name: 'zackd_status',
    risk: 'read',
    description: 'Zack D studio: check a media job started with zackd_submit.',
    input: { request_id: z.string().min(4).max(128) },
    run: (a, client) => zackdWait(client, a.request_id, 0),
  },
);

// ── Brand Studio site scraper (netlify/functions/brand-scrape.mts) ───────────────────────────────────
// Returns the scraped brand data (text, colours, images). The base64 screenshot is dropped unless asked for.
customTools.push({
  name: 'brand_scrape',
  description: 'Scrape a public website for brand information (copy, colours, logos, images) to feed brand and campaign writing. Pair with text_generate or vision_describe to analyse it.',
  input: { url: z.string().url().describe('Public website address'), include_screenshot: z.boolean().optional().describe('Include the page screenshot as base64 (large)') },
  run: async (a, client) => {
    const r = await client.studio('brand-scrape', { url: a.url });
    if (r?.data && !a.include_screenshot) { const { screenshot, ...rest } = r.data; return { ok: r.ok, data: { ...rest, screenshot: screenshot ? '(omitted; pass include_screenshot=true)' : undefined } }; }
    return r;
  },
});

// ── Voiceover (netlify/functions/agent-audio.js, run as the key's owner) ─────────────────────────────
async function audioWait(client, requestId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const r = await client.studio('agent-audio', { action: 'status', requestId });
    if (r.status === 'done') return { status: 'completed', request_id: requestId, url: r.url };
    if (r.status === 'failed') return { status: 'failed', request_id: requestId, error: r.error };
    if (Date.now() >= deadline) return { status: 'processing', request_id: requestId };
    await client.sleep(3000);
  }
}

customTools.push({
  name: 'voiceover_create',
  description: 'Narrate text with a natural voice (MiniMax voices by default; provider "openai" uses your OpenAI key and returns the audio as a data URL). Max 3000 characters.',
  input: {
    text: z.string().min(1).max(3000),
    voice: z.string().optional().describe('e.g. Wise_Woman, Deep_Voice_Man, Calm_Woman (OpenAI: marin, alloy, nova...)'),
    speed: z.number().min(0.25).max(4).optional(), pitch: z.number().int().min(-12).max(12).optional(),
    provider: z.enum(['minimax', 'openai']).optional(), instructions: z.string().max(500).optional().describe('OpenAI only: how to speak'),
    wait: z.boolean().optional().describe('Wait for the result (default true)'),
  },
  run: async (a, client) => {
    const r = await client.studio('agent-audio', { action: 'submit', kind: 'tts', text: a.text, voice: a.voice, speed: a.speed, pitch: a.pitch, provider: a.provider === 'openai' ? 'openai' : undefined, instructions: a.instructions });
    if (r.status === 'done') return { status: 'completed', url: r.url };
    if (!r.requestId) return r;
    return a.wait === false ? { status: 'processing', request_id: r.requestId } : audioWait(client, r.requestId, 300_000);
  },
});

// ── Lead Finder and website discovery (netlify/functions/_shared/personalizationRun.mts) ───────────────
// The app's own route handlers run as the key's owner; the gateway allow-lists the paths (see ALLOWED_ROUTES there).
const pz = (client, method, path, extra = {}) => client.studio('personalization', { method, path, ...extra });
const STAGES = ['New', 'Qualified', 'Shortlisted', 'Demo Created', 'Contacted', 'Responded', 'Converted', 'Not Interested'];
const ID80 = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/);

async function discoverWait(client, jobId, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const r = await pz(client, 'GET', '/discover-assets/status', { query: { jobId } });
    const st = String(r.status || '').toLowerCase();
    if (['complete', 'completed', 'done', 'error', 'failed'].includes(st) || r.error) return { job_id: jobId, ...r };
    if (Date.now() >= deadline) return { status: 'processing', job_id: jobId };
    await client.sleep(3000);
  }
}

customTools.push(
  {
    name: 'leads_list',
    risk: 'read',
    description: 'List your saved Lead Finder leads (business, pipeline stage, notes, starred).',
    input: {},
    run: (a, client) => pz(client, 'GET', '/leads'),
  },
  {
    name: 'leads_save',
    description: 'Save a business as a lead. `business` is a record from businesses_find (needs at least id and name).',
    input: { business: z.record(z.string(), z.any()).describe('A business record from businesses_find'), stage: z.enum(STAGES).optional(), notes: z.string().max(5000).optional() },
    run: (a, client) => pz(client, 'POST', '/leads', { body: { business: a.business, stage: a.stage, notes: a.notes } }),
  },
  {
    name: 'leads_update',
    description: 'Change a lead\'s pipeline stage, notes or starred flag (at least one).',
    input: { lead_id: ID80, stage: z.enum(STAGES).optional(), notes: z.string().max(5000).optional(), starred: z.boolean().optional() },
    run: (a, client) => pz(client, 'PATCH', `/leads/${a.lead_id}`, { body: { stage: a.stage, notes: a.notes, starred: a.starred } }),
  },
  {
    name: 'leads_delete',
    risk: 'destructive',
    description: 'Delete a saved lead.',
    input: { lead_id: ID80 },
    run: (a, client) => pz(client, 'DELETE', `/leads/${a.lead_id}`),
  },
  {
    name: 'businesses_find',
    description: 'Find local businesses of one niche near a location (Lead Finder search). If the niche is not supported the error lists the supported ones.',
    input: { niche: z.string().min(1).max(60), location: z.string().min(2).max(120).describe('e.g. "Austin, TX"'), radius_miles: z.number().min(1).max(100).optional(), limit: z.number().int().min(1).max(50).optional(), include_chains: z.boolean().optional() },
    run: (a, client) => pz(client, 'POST', '/find-businesses', { body: { niche: a.niche, location: a.location, radiusMiles: a.radius_miles, limit: a.limit, includeChains: a.include_chains } }),
  },
  {
    name: 'business_research',
    description: 'Research a business from its website: what it does, offers and contact details.',
    input: { website_url: z.string().url() },
    run: (a, client) => pz(client, 'POST', '/research-business', { body: { websiteUrl: a.website_url } }),
  },
  {
    name: 'business_contact_enrich',
    description: 'Find contact details for a business from its own website, or (with no website) find its website from its name and place.',
    input: {
      website_url: z.string().url().optional(),
      name: z.string().max(200).optional().describe('Business name (to find its website)'), city: z.string().max(100).optional(), region: z.string().max(100).optional(),
      postal_code: z.string().max(20).optional(), phone: z.string().max(40).optional(), email: z.string().max(200).optional(),
    },
    run: async (a, client) => {
      if (a.website_url) return pz(client, 'POST', '/enrich-business', { body: { websiteUrl: a.website_url } });
      if (!a.name) throw Object.assign(new Error('Provide website_url, or a business name to find its website.'), { code: 'BAD_INPUT' });
      return pz(client, 'POST', '/resolve-website', { body: { name: a.name, city: a.city, region: a.region, postalCode: a.postal_code, phone: a.phone, email: a.email } });
    },
  },
  {
    name: 'brand_assets_discover',
    description: 'Find a website\'s logo, brand colours, images and avatar (Brand discovery). Starts a job and waits for it unless wait=false.',
    input: { website_url: z.string().url(), wait: z.boolean().optional().describe('Wait for the result (default true)') },
    run: async (a, client) => {
      const r = await pz(client, 'POST', '/discover-assets', { body: { websiteUrl: a.website_url } });
      const id = r.jobId || r.job_id;
      if (String(r.status).toLowerCase() === 'complete' || !id) return r;
      return a.wait === false ? { status: 'processing', job_id: id } : discoverWait(client, id, 120_000);
    },
  },
  {
    name: 'brand_assets_status',
    risk: 'read',
    description: 'Check a brand discovery job started with brand_assets_discover.',
    input: { job_id: ID80 },
    run: (a, client) => discoverWait(client, a.job_id, 0),
  },
  {
    name: 'find_my_brand',
    description: 'Free brand discovery sample for a website (logo, colours, images). Lower limits than brand_assets_discover.',
    input: { website_url: z.string().url() },
    run: (a, client) => pz(client, 'POST', '/demo/discover', { body: { websiteUrl: a.website_url } }),
  },
);

// ── Video Pages (the app's landing-page data layer, run as the key's owner) ─────────────────────────
const PAGE_ID = z.string().regex(/^[A-Za-z0-9_-]{8,32}$/).describe('Page id from video_pages_list');
const pg = (client, body) => client.studio('pages', body);
customTools.push(
  { name: 'video_pages_templates', description: 'List the Video Page templates.', input: {}, run: (a, client) => pg(client, { action: 'templates' }) },
  { name: 'video_pages_list', description: 'List your Video Pages with their public links.', input: {}, run: (a, client) => pg(client, { action: 'list' }) },
  { name: 'video_pages_get', description: 'One Video Page with its link and embed code.', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'get', id: a.id }) },
  {
    name: 'video_pages_create',
    description: 'Create a draft Video Page around a video (https link). It is not public until video_pages_publish.',
    input: { title: z.string().max(200).optional(), video_url: url('Video'), poster_url: z.string().url().optional(), duration: z.number().optional(), template: z.string().optional().describe('Template id from video_pages_templates'), config: z.record(z.string(), z.unknown()).optional().describe('Page settings (sanitized by the app)') },
    run: (a, client) => pg(client, { action: 'create', ...a }),
  },
  { name: 'video_pages_update', description: 'Change a page title, poster or settings.', input: { id: PAGE_ID, title: z.string().max(200).optional(), poster_url: z.string().url().optional(), config: z.record(z.string(), z.unknown()).optional() }, run: (a, client) => pg(client, { action: 'update', ...a }) },
  { name: 'video_pages_publish', risk: 'publish', description: 'Make a Video Page public at its link.', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'publish', id: a.id }) },
  { name: 'video_pages_unpublish', description: 'Take a Video Page offline (it stays saved).', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'unpublish', id: a.id }) },
  { name: 'video_pages_delete', risk: 'destructive', description: 'Delete a Video Page and its stats.', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'delete', id: a.id }) },
  { name: 'video_pages_stats', description: 'Views, plays, completions, clicks and leads for a page, plus per-contact activity.', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'stats', id: a.id }) },
  { name: 'video_pages_contacts', description: 'Recipients of personalized links for a page.', input: { id: PAGE_ID }, run: (a, client) => pg(client, { action: 'contacts', id: a.id }) },
  { name: 'video_pages_add_contacts', description: 'Add recipients (up to 500 per call) for personalized links. Each contact is an object like { firstname, company, city }.', input: { id: PAGE_ID, contacts: z.array(z.record(z.string(), z.string())).min(1).max(500) }, run: (a, client) => pg(client, { action: 'add_contacts', id: a.id, contacts: a.contacts }) },
  { name: 'video_pages_remove_contact', risk: 'destructive', description: 'Remove a recipient.', input: { contact_id: z.string().min(6).max(40) }, run: (a, client) => pg(client, { action: 'remove_contact', contact_id: a.contact_id }) },
);

customTools.push({
  name: 'usage_info',
  description: 'Your SmartVid account at a glance: generation credit balance.',
  input: {},
  run: async (a, client) => ({ balance: await client.balance() }),
});

// ── Generation history (the app's history, scoped to the key's owner) ─────────────────────────────────
customTools.push(
  { name: 'history_list', description: 'Your recent generations (newest first): link, prompt, model, studio, time. Optionally filter by studio.', input: { studio: z.string().max(40).optional(), limit: z.number().int().min(1).max(200).optional() }, run: (a, client) => client.studio('history', { action: 'list', studio: a.studio, limit: a.limit }) },
  { name: 'history_delete', risk: 'destructive', description: 'Remove one item from your generation history, by its link. This deletes the history record (confirm required).', input: { url: z.string().url().max(2000) }, run: (a, client) => client.studio('history', { action: 'delete', url: a.url }) },
);

// ── Prompt helpers (GTM Boost): uses your own OpenAI key ───────────────────────────────────────────
customTools.push(
  {
    name: 'prompt_variants', timeoutMs: 90_000,
    description: 'Rewrite a rough prompt into up to 4 studio-ready variants (the app\'s GTM Boost). Uses your own OpenAI key. Pick the studio theme (e.g. image-studio, video-studio, cinema-studio, character-studio) and optional audience details. Returns variants with a response_id for prompt_refine.',
    input: { prompt: z.string().min(1).max(4000), studio: z.string().max(40).optional(), role: z.string().max(80).optional(), industry: z.string().max(80).optional(), methodology: z.string().max(80).optional(), tonality: z.string().max(80).optional(), angle: z.string().max(80).optional(), focus: z.array(z.string().max(60)).max(6).optional(), count: z.number().int().min(1).max(4).optional(), model: z.string().max(60).optional() },
    run: (a, client) => client.studio('prompts', { action: 'variants', ...a }),
  },
  {
    name: 'prompt_refine', timeoutMs: 90_000,
    description: 'Refine a prompt_variants result with a plain instruction (e.g. "make it moodier"). Pass the response_id of the variant you want to change. Uses your own OpenAI key.',
    input: { response_id: z.string().min(1).max(120), instruction: z.string().min(1).max(1000), studio: z.string().max(40).optional(), model: z.string().max(60).optional() },
    run: (a, client) => client.studio('prompts', { action: 'refine', ...a }),
  },
);

// ── Photo Studio (30 product-photo presets) ────────────────────────────────────────────────────────
customTools.push(
  { name: 'photo_presets', description: 'Photo Studio\'s product-photo looks: 6 categories x 5 styles, each with its default aspect ratio.', input: {}, run: (a, client) => client.studio('photo', { action: 'presets' }) },
  {
    name: 'photo_prompt',
    description: 'Build a Photo Studio shoot for a product photo: returns the studio\'s prompt and the exact image_edit call to make (model nano-banana-2-edit, product and logo as references). Free; run image_edit with the returned inputs to generate (estimate_cost first).',
    input: { category: z.string().max(30), style: z.string().max(40), product_image_url: z.string().url().max(2000), logo_url: z.string().url().max(2000).optional(), brand_colors: z.array(z.string().max(40)).max(8).optional(), imagery_style: z.string().max(200).optional(), direction: z.string().max(500).optional(), resolution: z.enum(['1k', '2k', '4k']).optional(), aspect: z.string().max(8).optional() },
    run: (a, client) => client.studio('photo', { action: 'prompt', ...a }),
  },
);

// ── Studio prompt builders (free): Cinema, starters, Animate, Effects ──────────────────────────────────
const builder = (action) => (a, client) => client.studio('builders', { action, ...a });
customTools.push(
  { name: 'cinema_options', description: 'Cinema Studio\'s camera bodies, lenses, focal lengths (mm) and apertures.', input: {}, run: builder('cinema_options') },
  { name: 'cinema_prompt', description: 'Cinema Studio\'s camera and lens prompt: turns a scene description plus a camera, lens, focal length and aperture (from cinema_options) into the prompt the studio sends. Free; use the result with image_generate or video_generate.', input: { prompt: z.string().min(1).max(4000), camera: z.string().max(60), lens: z.string().max(60), focal_length: z.union([z.string(), z.number()]), aperture: z.string().max(10) }, run: builder('cinema_prompt') },
  { name: 'prompt_starters', description: 'The Image and Video studios\' quick-start prompts and the enhancer tags (quality, lighting, mood, style) you can add to a prompt.', input: {}, run: builder('enhancers') },
  { name: 'animate_prompts', description: 'Animate studio\'s default motion prompts, and the one it uses per source (asset, photoshoot, image).', input: {}, run: builder('animate_prompts') },
  { name: 'effects_params', description: 'The parameter rules the Effects studio enforces (type, limits, defaults) for effect generation.', input: {}, run: builder('effect_params') },
  { name: 'effects_validate', description: 'Check effect parameters against the Effects studio\'s own rules before generating; returns errors and the cleaned values. Free.', input: { params: z.record(z.string(), z.unknown()) }, run: builder('effect_validate') },
);

// ── Campaign and brand DNA (the app's prompts; the text step runs on your own generation credit) ──────
const TEXT_MODEL = 'gpt-5-nano';
async function llm(client, prompt) {
  const submitted = await client.submit(TEXT_MODEL, { prompt });
  const id = submitted.request_id || submitted.id;
  const r = id ? await client.wait(id, { timeoutMs: 90_000 }) : submitted;
  if (r.status === 'failed') throw new Error(r.error || 'The text step failed.');
  if (r.status === 'processing') throw new Error(`The text step is still running (request ${id}). Try again shortly.`);
  const out = r.text ?? (typeof r.output === 'string' ? r.output : undefined) ?? (Array.isArray(r.outputs) ? r.outputs.find((x) => typeof x === 'string') : undefined);
  if (typeof out !== 'string' || !out) throw new Error('The text step returned nothing.');
  return out;
}
const brandObj = z.record(z.string(), z.unknown()).describe('A brand: { brandName, toneOfVoice[], brandPersonality[], primaryColors[], secondaryColors[], imageryStyle, layoutStyle, logoUrl, ... } (brand_analyze makes one)');
customTools.push(
  { name: 'campaign_options', description: 'Campaign goals and the platforms (with aspect ratios) that campaign_concepts and campaign_asset accept.', input: {}, run: (a, client) => client.studio('campaign', { action: 'options' }) },
  {
    name: 'campaign_concepts', timeoutMs: 120_000,
    description: 'Brand Studio\'s campaign step: turns a brand and a goal into 4 on-brand campaign concepts (title, theme, hook, key message, CTA, visual direction). One small text generation on your own credit.',
    input: { brand: brandObj, goal: z.string().max(40).describe('One of the goals from campaign_options'), direction: z.string().max(1000).optional() },
    run: async (a, client) => {
      const { prompt } = await client.studio('campaign', { action: 'concepts_prompt', brand: a.brand, goal: a.goal, direction: a.direction });
      return client.studio('campaign', { action: 'concepts_parse', text: await llm(client, prompt) });
    },
  },
  {
    name: 'campaign_asset', timeoutMs: 120_000,
    description: 'Brand Studio\'s asset step for one concept and platform: writes the headline, body and CTA within the platform\'s word caps (one small text generation) and returns the text-free background prompt plus the exact image_generate call to make for the picture. The picture is not generated here, so you can estimate it first.',
    input: { brand: brandObj, concept: z.record(z.string(), z.unknown()).describe('One concept from campaign_concepts'), platform: z.string().max(30).describe('A platform id from campaign_options') },
    run: async (a, client) => {
      const { prompt } = await client.studio('campaign', { action: 'copy_prompt', brand: a.brand, concept: a.concept, platform: a.platform });
      const copy = await client.studio('campaign', { action: 'copy_parse', text: await llm(client, prompt), platform: a.platform });
      const img = await client.studio('campaign', { action: 'image_prompt', brand: a.brand, concept: a.concept, platform: a.platform, headline: copy.headline });
      return { ...copy, image: { tool: 'image_generate', model: 'nano-banana', inputs: { prompt: img.prompt, aspect_ratio: img.aspect } } };
    },
  },
  {
    name: 'brand_analyze', timeoutMs: 150_000,
    description: 'Brand DNA from a website: scrapes the site (brand_scrape), then runs the Brand Studio\'s text analysis (one small text generation on your own credit) and returns the brand record. The screenshot-based colour/vibe pass of the app is not run here; colours come from the page itself.',
    input: { url: z.string().url().max(2000) },
    run: async (a, client) => {
      const scraped = await client.studio('brand-scrape', { url: a.url });
      const { screenshot, ...site } = scraped?.data || scraped || {};
      if (!site.title && !site.bodyText) throw new Error('That page could not be read. Check the address and try again.');
      const { prompt } = await client.studio('campaign', { action: 'brand_prompt', site });
      return client.studio('campaign', { action: 'brand_assemble', url: a.url, site, text: await llm(client, prompt) });
    },
  },
);

// ── Writing tasks from the Timeline editor's text AI (your own OpenAI key) ──────────────────────────────
const SCRIPT_TASKS = ['storyboard', 'breakdown', 'shotlist', 'beatsheet', 'rewrite', 'lookbible', 'composition'];
customTools.push({
  name: 'script_tool', timeoutMs: 120_000,
  description: 'The Timeline editor\'s writing assistant, without opening the editor. Tasks: storyboard (idea/script to 3-12 shots; optional style, shots), breakdown (script to scenes with characters, locations, props), shotlist (one scene to shots), beatsheet (script to story beats), rewrite (a shot plus a director\'s note to a revised prompt and camera), lookbible (genre, references, notes to a look bible), composition (video description to a music plan). Uses your own OpenAI key. Put the source text in `text`.',
  input: { task: z.enum(SCRIPT_TASKS), text: z.string().min(1).max(60_000), style: z.string().max(300).optional(), shots: z.number().int().min(3).max(12).optional() },
  run: (a, client) => client.studio('script', { task: a.task, input: { text: a.text, ...(a.style ? { style: a.style } : {}), ...(a.shots ? { shots: a.shots } : {}) } }),
});

// ── Social publishing (upstream publish routes, run as the key's owner) ─────────────────────────────
const PLATFORM = z.enum(['youtube', 'tiktok', 'instagram']);
customTools.push(
  { name: 'social_accounts_list', description: 'Social accounts you have connected in SmartVid (connecting or removing accounts is done in the app).', input: {}, run: (a, client) => client.studio('social', { action: 'accounts' }) },
  {
    name: 'social_publish', risk: 'publish', timeoutMs: 120_000,
    description: 'Publish a video or image to one of your connected accounts. This posts publicly. The payload is the platform\'s post details (account id, media link, title or caption); see social_accounts_list for account ids. Returns a request id for social_publish_status.',
    input: { platform: PLATFORM, payload: z.record(z.string(), z.unknown()).describe('Post details, e.g. { account_id, video_url, title, caption }') },
    run: (a, client) => client.studio('social', { action: 'publish', platform: a.platform, payload: a.payload }),
  },
  { name: 'social_publish_status', description: 'Check a publish started with social_publish.', input: { request_id: z.string().min(6).max(80) }, run: (a, client) => client.studio('social', { action: 'status', request_id: a.request_id }) },
);

// ── Director (separately deployed backend; the gateway scopes its shared collections and sessions to the key's owner) ─────
const dir = (client, body) => client.studio('director', body);
const COLLECTION = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).describe('Collection id from director_collections_list');
const MEDIA_KIND = z.enum(['video', 'audio', 'image']);
const DIRECTOR_SESSION = z.string().regex(/^[A-Za-z0-9_-]{1,80}$/).describe('Session id returned by director_chat');
const DIRECTOR_RENDER_AGENTS = ['subtitle', 'scenes', 'highlight_reel', 'voiceover', 'dubbing', 'social'];

customTools.push(
  { name: 'director_health', description: 'Is the Director backend set up and reachable? Says "not configured" plainly when this deployment has none.', input: {}, run: (a, client) => dir(client, { action: 'health' }) },
  { name: 'director_config_check', description: 'Which Director features the backend has what it needs for (no secret values).', input: {}, run: (a, client) => dir(client, { action: 'config_check' }) },
  {
    name: 'director_agents_list',
    description: 'The Director studio\'s agents as the app lists them, plus the ones that can be run directly (render_agents). Listing an agent does not mean it can be run here: only render_agents run through director_run_agent; the rest are reachable by name through director_chat.',
    input: {},
    run: async () => ({ render_agents: DIRECTOR_RENDER_AGENTS, agents: directorAgents }),
  },
  {
    name: 'director_run_agent', timeoutMs: 300_000,
    description: 'Run one finishing agent directly on a video in one of your collections: subtitle, scenes, highlight_reel, voiceover, dubbing, social. Params are the agent\'s own options.',
    input: { agent: z.enum(DIRECTOR_RENDER_AGENTS), collection_id: COLLECTION, video_id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/), params: z.record(z.string(), z.unknown()).optional() },
    run: (a, client) => dir(client, { action: 'render_agent', agent: a.agent, collection_id: a.collection_id, video_id: a.video_id, params: a.params }),
  },
  {
    name: 'director_chat', timeoutMs: 300_000,
    description: 'Ask Director in plain language to work on media in one of your collections. Returns a session_id; pass it back to continue the conversation. Optionally restrict which agents may be used.',
    input: { text: z.string().min(1).max(4000), collection_id: COLLECTION, session_id: DIRECTOR_SESSION.optional(), agents: z.array(z.string().regex(/^[a-z0-9_]{1,40}$/)).max(10).optional() },
    run: (a, client) => dir(client, { action: 'agent_chat', text: a.text, collection_id: a.collection_id, session_id: a.session_id, agents: a.agents }),
  },
  {
    name: 'director_workflow',
    description: 'Send a list of steps ({ agent, params }) to Director\'s workflow endpoint. The backend records the steps; it does not run them for you.',
    input: { steps: z.array(z.object({ agent: z.string().max(40), params: z.record(z.string(), z.unknown()).optional() })).min(1).max(20), command: z.string().max(500).optional() },
    run: (a, client) => dir(client, { action: 'workflow', steps: a.steps, command: a.command }),
  },
  { name: 'director_collections_list', description: 'Your Director media collections (other people\'s are never shown).', input: {}, run: (a, client) => dir(client, { action: 'collections_list' }) },
  { name: 'director_collection_get', description: 'One of your collections.', input: { collection_id: COLLECTION }, run: (a, client) => dir(client, { action: 'collection_get', collection_id: a.collection_id }) },
  { name: 'director_collection_create', description: 'Create a media collection for Director.', input: { name: z.string().min(1).max(80), description: z.string().min(1).max(300) }, run: (a, client) => dir(client, { action: 'collection_create', name: a.name, description: a.description }) },
  { name: 'director_collection_delete', risk: 'destructive', description: 'Delete one of your collections and everything in it.', input: { collection_id: COLLECTION }, run: (a, client) => dir(client, { action: 'collection_delete', collection_id: a.collection_id }) },
  { name: 'director_media_list', description: 'List the videos, audio or images in one of your collections.', input: { collection_id: COLLECTION, kind: MEDIA_KIND }, run: (a, client) => dir(client, { action: 'media_list', collection_id: a.collection_id, kind: a.kind }) },
  { name: 'director_media_get', description: 'One item in a collection.', input: { collection_id: COLLECTION, kind: MEDIA_KIND, media_id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/) }, run: (a, client) => dir(client, { action: 'media_get', collection_id: a.collection_id, kind: a.kind, media_id: a.media_id }) },
  { name: 'director_media_url', description: 'A fresh link for an image or audio item.', input: { collection_id: COLLECTION, kind: z.enum(['audio', 'image']), media_id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/) }, run: (a, client) => dir(client, { action: 'media_url', collection_id: a.collection_id, kind: a.kind, media_id: a.media_id }) },
  { name: 'director_media_delete', risk: 'destructive', description: 'Delete one item from one of your collections.', input: { collection_id: COLLECTION, kind: MEDIA_KIND, media_id: z.string().regex(/^[A-Za-z0-9_-]{1,80}$/) }, run: (a, client) => dir(client, { action: 'media_delete', collection_id: a.collection_id, kind: a.kind, media_id: a.media_id }) },
  { name: 'director_upload', timeoutMs: 300_000, description: 'Add a video, audio or image to one of your collections from a public https link.', input: { collection_id: COLLECTION, source_url: url('Media') }, run: (a, client) => dir(client, { action: 'upload', collection_id: a.collection_id, source_url: a.source_url }) },
  { name: 'director_sessions_list', description: 'Your Director conversations.', input: {}, run: (a, client) => dir(client, { action: 'sessions_list' }) },
  { name: 'director_session_get', description: 'One Director conversation with its messages.', input: { session_id: DIRECTOR_SESSION }, run: (a, client) => dir(client, { action: 'session_get', session_id: a.session_id }) },
  { name: 'director_session_delete', risk: 'destructive', description: 'Delete one of your Director conversations.', input: { session_id: DIRECTOR_SESSION }, run: (a, client) => dir(client, { action: 'session_delete', session_id: a.session_id }) },
);
