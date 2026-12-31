// @vitest-environment node
// The REAL video-response edge function (supabase/functions/video-response/index.ts), imported and driven through its request handler with a
// stand-in database, storage and Deno runtime. NOT a deployed function and NOT Supabase RLS. It proves how a visitor's reply is attributed:
// the `c` contact id of a personal link is kept as attribution.contactId (the same key the lead form stores in video_leads.source.contactId)
// only when it is one of the page owner's contacts, and a visitor can never write that key (or a lead id) themselves.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import * as S from '../../supabase/functions/video-response/logic.ts';

const URL_ = 'https://fake.supabase.test';
const ANON = 'anon-key'; const SERVICE = 'service-key';
const state = { pages: [], contacts: [], replies: [], uploads: [], n: 0 };
let handler;

function makeClient() {
  const table = (name) => {
    const rows = name === 'landing_pages' ? state.pages : name === 'landing_page_contacts' ? state.contacts : name === 'landing_page_video_responses' ? state.replies : [];
    const filters = [];
    const q = {
      select() { return q; },
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      insert(row) {
        const saved = { id: `00000000-0000-4000-8000-${String(++state.n).padStart(12, '0')}`, lead_id: null, ...row };
        state.replies.push(saved);
        const one = { select: () => ({ single: async () => ({ data: { id: saved.id }, error: null }) }) };
        return one;
      },
      maybeSingle() { return Promise.resolve({ data: rows.filter((r) => filters.every((f) => f(r)))[0] ?? null, error: null }); },
    };
    return q;
  };
  return {
    from: table,
    rpc: async (name) => (name === 'landing_page_is_live' ? { data: true, error: null } : { data: { allowed: true }, error: null }),
    storage: { from: () => ({ upload: async (path) => { state.uploads.push(path); return { error: null }; }, remove: async () => ({ error: null }) }) },
  };
}

beforeAll(async () => {
  const env = { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (fn) => { handler = fn; } };
  const dir = resolve(import.meta.dirname, '../../supabase/functions/video-response');
  const out = join(import.meta.dirname, '.tmp-video-response-attribution'); mkdirSync(out, { recursive: true });
  globalThis.__fakeCreateClient = makeClient;
  writeFileSync(join(out, 'client.js'), 'export const createClient = (...a) => globalThis.__fakeCreateClient(...a);');
  const src = readFileSync(join(dir, 'index.ts'), 'utf8')
    .replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";', '')
    .replace('from "npm:@supabase/supabase-js@2"', `from ${JSON.stringify(join(out, 'client.js'))}`)
    .replace('"./logic.ts"', JSON.stringify(join(dir, 'logic.ts')));
  const file = join(out, 'index.ts'); writeFileSync(file, src);
  await import(/* @vite-ignore */ file);
});
afterAll(() => { rmSync(join(import.meta.dirname, '.tmp-video-response-attribution'), { recursive: true, force: true }); });

beforeEach(() => {
  const cfg = { content: [{ type: 'VideoResponse', props: { maxSeconds: 60 } }], zones: {} };
  state.pages = [
    { id: 'pageAAAA01', clerk_user_id: 'user_A', published: true, go_live_at: null, expires_at: null, config: cfg },
    { id: 'pageBBBB01', clerk_user_id: 'user_B', published: true, go_live_at: null, expires_at: null, config: cfg },
  ];
  state.contacts = [
    { id: 'cSunshine1', page_id: 'pageAAAA01', clerk_user_id: 'user_A' },
    { id: 'cOtherOwner', page_id: 'pageBBBB01', clerk_user_id: 'user_B' },
  ];
  state.replies = []; state.uploads = []; state.n = 0;
});

let ip = 0;
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
async function reply(fields = {}) {
  const form = new FormData();
  const all = { pageId: 'pageAAAA01', durationS: '12', consent: 'true', consentText: 'I agree.', name: 'Ann', email: 'ann@prospect.example', ...fields };
  for (const [k, v] of Object.entries(all)) if (v !== undefined) form.set(k, typeof v === 'string' ? v : JSON.stringify(v));
  form.set('file', new Blob([WEBM], { type: 'video/webm' }), 'reply.webm');
  const res = await handler(new Request(`${URL_}/functions/v1/video-response`, { method: 'POST', headers: { authorization: `Bearer ${ANON}`, 'x-forwarded-for': `10.1.0.${++ip}` }, body: form }));
  const body = await res.json();
  return { status: res.status, body };
}

describe('video-response: a reply carries the same contact attribution as the lead form', () => {
  it('a valid ?c= contact of the page owner is stored as attribution.contactId (and contact_id); lead_id stays null', async () => {
    const r = await reply({ contactId: 'cSunshine1' });
    expect(r.status).toBe(200);
    expect(state.replies).toHaveLength(1);
    expect(state.replies[0].attribution).toEqual({ contactId: 'cSunshine1' });
    expect(state.replies[0].contact_id).toBe('cSunshine1');
    expect(state.replies[0].lead_id).toBeNull();   // the lead form writes video_leads, not landing_page_leads: nothing to link safely
  });
  it('keeps the visitor\'s UTM fields next to the contact', async () => {
    await reply({ contactId: 'cSunshine1', attribution: { utm_source: 'email', utm_campaign: 'spring' } });
    expect(state.replies[0].attribution).toEqual({ contactId: 'cSunshine1', utm_source: 'email', utm_campaign: 'spring' });
  });
  it('without a c param the reply is stored exactly as before: no contact, attribution null (or UTM only)', async () => {
    await reply();
    await reply({ attribution: { utm_source: 'email' } });
    expect(state.replies[0]).toMatchObject({ contact_id: null, attribution: null });
    expect(state.replies[1]).toMatchObject({ contact_id: null, attribution: { utm_source: 'email' } });
  });
  it('a c that is not one of the owner\'s contacts (made up, or another owner\'s page) is ignored: the reply is still stored, unattributed', async () => {
    expect((await reply({ contactId: 'inventedXYZ' })).status).toBe(200);
    expect((await reply({ contactId: 'cOtherOwner' })).status).toBe(200);   // a real contact, but of another page / owner
    expect(state.replies).toHaveLength(2);
    for (const row of state.replies) expect(row).toMatchObject({ clerk_user_id: 'user_A', page_id: 'pageAAAA01', contact_id: null, attribution: null });
  });
  it('a visitor cannot write contactId or a lead id into the attribution themselves', async () => {
    await reply({ attribution: { contactId: 'cOtherOwner', leadId: 99, lead_id: 99, utm_source: 'x' } });
    await reply({ contactId: 'cSunshine1', attribution: { contactId: 'cOtherOwner', ContactId: 'cOtherOwner', contact_id: 'cOtherOwner' } });
    expect(state.replies[0].attribution).toEqual({ utm_source: 'x' });
    expect(state.replies[1].attribution).toEqual({ contactId: 'cSunshine1' });
    expect(state.replies.every((r) => r.lead_id === null)).toBe(true);
  });
  it('"no lead yet": a reply sent before (or without) the lead form is attributed from the link alone', async () => {
    // no video_leads row exists in this run at all; the reply still carries the prospect
    await reply({ contactId: 'cSunshine1', submissionId: 'sub-0001' });
    expect(state.replies[0].attribution).toEqual({ contactId: 'cSunshine1' });
    expect(state.replies[0].lead_id).toBeNull();
  });
});

describe('replyAttribution (pure)', () => {
  it('puts the verified contact first and never drops it for size; the stored JSON stays inside the database limit', () => {
    const big = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`utm_k${i}`, 'v'.repeat(40)]));
    const out = S.replyAttribution(big, 'cSunshine1');
    expect(Object.keys(out)[0]).toBe('contactId');
    expect(JSON.stringify(out).length).toBeLessThanOrEqual(S.ATTRIBUTION_MAX);
  });
  it('returns null when there is nothing to keep, and ignores an unverified or malformed contact id', () => {
    expect(S.replyAttribution(null, null)).toBeNull();
    expect(S.replyAttribution({ contactId: 'x1234567' }, null)).toBeNull();
    expect(S.replyAttribution({ utm_source: 'a' }, 'bad id!')).toEqual({ utm_source: 'a' });
  });
});
