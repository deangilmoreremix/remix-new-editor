// The REAL lead-capture edge function (supabase/functions/lead-capture/index.ts), imported and driven through its request handler with a stand-in
// database and stand-in Deno runtime. NOT a deployed function and NOT Supabase RLS: the stand-in database applies the owner rule itself, so what
// this proves is that the handler stores for the page's owner, validates, de-duplicates, and reads only through the caller's own session.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const URL_ = 'https://fake.supabase.test';
const ANON = 'anon-key'; const SERVICE = 'service-key';
const tok = (sub) => `h.${Buffer.from(JSON.stringify({ sub })).toString('base64url')}.s`;
const state = { pages: [], leads: [], settings: [], contacts: [], events: [], coarse: [], n: 0 };
let handler;

function makeClient(_url, key, opts) {
  const auth = opts?.global?.headers?.Authorization || '';
  const sub = key === ANON && auth.startsWith('Bearer ') ? JSON.parse(Buffer.from(auth.slice(7).split('.')[1], 'base64url').toString()).sub : null;
  const service = key === SERVICE;
  const table = (name) => {
    const rows = name === 'landing_pages' ? state.pages : name === 'video_leads' ? state.leads : name === 'landing_page_form_settings' ? state.settings : name === 'landing_page_contacts' ? state.contacts : name === 'landing_page_events' ? state.events : [];
    const filters = []; let order = null; let max = 1e9; 
    const q = {
      select() { return q; },
      eq(c, v) { filters.push((r) => r[c] === v); return q; },
      gte(c, v) { filters.push((r) => String(r[c]) >= String(v)); return q; },
      order(c, o) { order = [c, o?.ascending !== false]; return q; },
      limit(n) { max = n; return q; },
      insert(row) {
        if (name === 'landing_page_interactions') { state.events.push(row); return Promise.resolve({ error: null }); }
        if (name === 'landing_page_events') { state.coarse.push({ ...row }); return Promise.resolve({ error: null }); }
        if (name === 'video_leads' && row.email_key && state.leads.some((r) => r.project_id === row.project_id && r.email_key === row.email_key)) return Promise.resolve({ error: { code: '23505' } });
        state.leads.push({ id: `l${++state.n}`, created_at: new Date().toISOString(), ...row });
        return Promise.resolve({ error: null });
      },
      maybeSingle() { return Promise.resolve({ data: run()[0] ?? null, error: null }); },
      then(res, rej) { return Promise.resolve({ data: run(), error: null }).then(res, rej); },
    };
    function run() {
      let out = rows.filter((r) => filters.every((f) => f(r)));
      if (name === 'video_leads' && !service) out = sub ? out.filter((r) => r.clerk_user_id === sub) : [];   // the owner rule (RLS) for a non-service client
      if (order) out = [...out].sort((a, b) => (a[order[0]] < b[order[0]] ? 1 : -1) * (order[1] ? -1 : 1));
      return out.slice(0, max);
    }
    return q;
  };
  return { from: table, rpc: async () => ({ data: { allowed: true }, error: null }) };
}


beforeAll(async () => {
  const env = { SUPABASE_URL: URL_, SUPABASE_ANON_KEY: ANON, SUPABASE_SERVICE_ROLE_KEY: SERVICE };
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (fn) => { handler = fn; } };
  // The function is imported unchanged except for its two Deno-only import lines (jsr: / npm:), which are pointed at a stand-in client.
  const dir = resolve(import.meta.dirname, '../../supabase/functions/lead-capture');
  const out = join(import.meta.dirname, '.tmp-lead-capture-handler'); mkdirSync(out, { recursive: true });
  globalThis.__fakeCreateClient = makeClient;
  writeFileSync(join(out, 'client.js'), 'export const createClient = (...a) => globalThis.__fakeCreateClient(...a);');
  const src = readFileSync(join(dir, 'index.ts'), 'utf8')
    .replace('import "jsr:@supabase/functions-js/edge-runtime.d.ts";', '')
    .replace('from "npm:@supabase/supabase-js@2"', `from ${JSON.stringify(join(out, 'client.js'))}`)
    .replace('type SupabaseClient', 'type SupabaseClient')
    .replace('"./logic.ts"', JSON.stringify(join(dir, 'logic.ts')));
  const file = join(out, 'index.ts'); writeFileSync(file, src);
  await import(/* @vite-ignore */ file);
});

afterAll(() => { rmSync(join(import.meta.dirname, '.tmp-lead-capture-handler'), { recursive: true, force: true }); });

const editor = (extra = {}) => ({ content: [{ type: 'Hero', props: { showForm: 'yes', formFields: [
  { key: 'name', label: 'Your Name', type: 'text', required: true }, { key: 'email', label: 'Your Email', type: 'email', required: true },
  { key: 'phone', label: 'Phone', type: 'tel', required: false }, { key: 'company', label: 'Business', type: 'text', required: false }, { key: 'message', label: 'Message', type: 'textarea', required: false }], ...extra } }], zones: {} });
let ip = 0;
const post = (body, { auth = ANON } = {}) => handler(new Request(`${URL_}/functions/v1/lead-capture`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${auth}`, 'x-forwarded-for': `10.0.0.${++ip}` }, body: JSON.stringify(body) }));
const send = async (body, o) => { const r = await post(body, o); return { status: r.status, body: await r.json() }; };

beforeEach(() => {
  state.pages = [
    { id: 'pageAAAA01', clerk_user_id: 'user_A', published: true, go_live_at: null, expires_at: null, config: { editor: editor() } },
    { id: 'pageBBBB01', clerk_user_id: 'user_B', published: true, go_live_at: null, expires_at: null, config: { editor: editor() } },
    { id: 'pageDRAFT1', clerk_user_id: 'user_A', published: false, go_live_at: null, expires_at: null, config: { editor: editor() } },
  ];
  state.leads = []; state.settings = []; state.events = []; state.coarse = []; state.n = 0;
  state.contacts = [{ id: 'cSunshine1', page_id: 'pageAAAA01', clerk_user_id: 'user_A', fields: { firstname: 'Sarah' } }];
});

const GOOD = { 'YOUR NAME': 'Sarah Lee', 'YOUR EMAIL': 'sarah@sunshine.test', PHONE: '555-0100', BUSINESS: 'Sunshine Dental', MESSAGE: 'Please call' };

describe('lead-capture page branch (handler level)', () => {
  it('stores the lead for the PAGE OWNER and the right page, with name, email, phone, business and message', async () => {
    const r = await send({ pageId: 'pageAAAA01', contactId: 'cSunshine1', kind: 'lead-form', data: GOOD, source: { page: 'https://x.test/p/pageAAAA01', userAgent: 'UA' } });
    expect(r).toEqual({ status: 200, body: { ok: true, stored: true } });
    expect(state.leads).toHaveLength(1);
    expect(state.leads[0]).toMatchObject({ clerk_user_id: 'user_A', project_id: 'pageAAAA01', kind: 'lead-form', data: GOOD });
    expect(state.leads[0].source.contactId).toBe('cSunshine1');
  });
  it('the visit\'s server-only `lead` event is written once, only after the lead was stored, and only with a valid visit id', async () => {
    const r = await send({ pageId: 'pageAAAA01', contactId: 'cSunshine1', session: 'visit-abc123', data: GOOD });
    expect(r.body).toEqual({ ok: true, stored: true });
    expect(state.events).toEqual([{ page_id: 'pageAAAA01', session_id: 'visit-abc123', contact_id: 'cSunshine1', kind: 'lead', detail: {} }]);
    // with a submission id the event id is derived from it, so the database's unique (page, event id) makes a resend idempotent
    await send({ pageId: 'pageAAAA01', session: 'visit-def456', data: { ...GOOD, 'YOUR EMAIL': 'sub@x.test' }, source: { submissionId: 'sub_abc12345' } });
    expect(state.events.at(-1)).toMatchObject({ kind: 'lead', event_id: 'lead-sub_abc12345', session_id: 'visit-def456' });
    state.events.pop();
    // the same person sending again is a duplicate: stored once, no second lead event
    expect((await send({ pageId: 'pageAAAA01', session: 'visit-abc123', data: GOOD })).body).toMatchObject({ stored: true, duplicate: true });
    expect(state.events).toHaveLength(1);
    // a refused submission, a bad visit id and no visit id write nothing
    expect((await send({ pageId: 'pageAAAA01', session: 'visit-zzz999', data: { 'YOUR EMAIL': 'a@b.co' } })).status).toBe(400);
    await send({ pageId: 'pageAAAA01', session: 'no spaces!', data: { ...GOOD, 'YOUR EMAIL': 'two@x.test' } });
    await send({ pageId: 'pageAAAA01', data: { ...GOOD, 'YOUR EMAIL': 'three@x.test' } });
    expect(state.events).toHaveLength(1);
    expect(state.leads).toHaveLength(4);
  });
  it('Task 07 security: a made-up contact id is not stored, another page\'s contact id is not stored, a real one is; the lead event carries only a real contact', async () => {
    await send({ pageId: 'pageAAAA01', contactId: 'inventedXYZ', data: GOOD });
    expect(state.leads[0].source.contactId).toBeNull();
    await send({ pageId: 'pageBBBB01', contactId: 'cSunshine1', data: GOOD });   // A's contact on B's page
    expect(state.leads[1].source.contactId).toBeNull();
    await send({ pageId: 'pageAAAA01', contactId: 'cSunshine1', data: { ...GOOD, 'YOUR EMAIL': 'real@sunshine.test' } });
    expect(state.leads[2].source.contactId).toBe('cSunshine1');
    expect(state.coarse.map((e) => [e.page_id, e.contact_id, e.kind])).toEqual([['pageAAAA01', null, 'lead'], ['pageBBBB01', null, 'lead'], ['pageAAAA01', 'cSunshine1', 'lead']]);
  });
  it('Task 07 security: a private page takes no submissions (404, nothing stored, no lead event); a duplicate or refused submission writes no lead event', async () => {
    state.pages[0].config = { editor: editor(), publish: { visibility: 'private' } };
    const r = await send({ pageId: 'pageAAAA01', data: GOOD });
    expect(r.status).toBe(404); expect(state.leads).toHaveLength(0); expect(state.events).toHaveLength(0); expect(state.coarse).toHaveLength(0);
    expect((await send({ pageId: 'pageDRAFT1', data: GOOD })).status).toBe(404);
    expect((await send({ pageId: 'pageBBBB01', data: { 'YOUR EMAIL': 'x@y.co' } })).status).toBe(400);
    await send({ pageId: 'pageBBBB01', data: GOOD }); await send({ pageId: 'pageBBBB01', data: GOOD });   // identical resend
    expect(state.leads).toHaveLength(1); expect(state.coarse).toHaveLength(1);
  });
  it('consent: a page with a consent notice refuses consent:false, accepts true and an old client that sends none; a page without a notice ignores it', async () => {
    state.pages[0].config = { editor: editor(), consent: { notice: 'I agree to be contacted.' } };
    const no = await send({ pageId: 'pageAAAA01', data: GOOD, consent: false });
    expect(no.status).toBe(400); expect(no.body).toMatchObject({ ok: false, code: 'CONSENT' }); expect(state.leads).toHaveLength(0);
    expect((await send({ pageId: 'pageAAAA01', data: GOOD, consent: true })).status).toBe(200);
    expect((await send({ pageId: 'pageAAAA01', data: { ...GOOD, 'YOUR EMAIL': 'old@client.test' } })).status).toBe(200);   // no consent field: still accepted
    expect(state.leads).toHaveLength(2);
    expect((await send({ pageId: 'pageBBBB01', data: GOOD, consent: false })).status).toBe(200);   // page B has no notice
  });
  it('a lead on page B belongs to B, never to A (two owners stay isolated)', async () => {
    await send({ pageId: 'pageAAAA01', data: GOOD });
    await send({ pageId: 'pageBBBB01', data: { ...GOOD, 'YOUR EMAIL': 'omar@dune.test' } });
    expect(state.leads.map((l) => [l.project_id, l.clerk_user_id])).toEqual([['pageAAAA01', 'user_A'], ['pageBBBB01', 'user_B']]);
  });
  it('server-side required validation: a missing required name or email is refused with a message, nothing stored', async () => {
    const a = await send({ pageId: 'pageAAAA01', data: { 'YOUR EMAIL': 'a@b.co' } });
    expect(a.status).toBe(400); expect(a.body.error).toBe('Please fill in: Name.');
    const b = await send({ pageId: 'pageAAAA01', data: { 'YOUR NAME': 'Ann', PHONE: '555-0100' } });
    expect(b.status).toBe(400); expect(b.body.error).toBe('Please fill in: Email.');
    const c = await send({ pageId: 'pageAAAA01', data: { 'YOUR NAME': 'Ann', 'YOUR EMAIL': 'not-an-email' } });
    expect(c.status).toBe(400); expect(c.body.error).toMatch(/valid email/i);
    expect(state.leads).toHaveLength(0);
  });
  it('an answer that is not this page\'s form (a question answer) is not judged by the form\'s required boxes', async () => {
    const r = await send({ pageId: 'pageAAAA01', data: { 'WHAT IS YOUR BIGGEST GOAL?': 'More leads' } });
    expect(r.body).toEqual({ ok: true, stored: true });
  });
  it('a form-style post that uses the field KEYS (NAME / EMAIL) is judged by the same required boxes; a sign-up or question answer still is not', async () => {
    const a = await send({ pageId: 'pageAAAA01', data: { NAME: 'Ann' } });
    expect(a.status).toBe(400); expect(a.body.error).toBe('Please fill in: Email.');
    const b = await send({ pageId: 'pageAAAA01', data: { name: 'Ann', email: 'ann@x.test' } });
    expect(b.body).toEqual({ ok: true, stored: true });
    expect((await send({ pageId: 'pageAAAA01', data: { 'I WANT TO SIGN UP': 'yes' } })).body).toEqual({ ok: true, stored: true });
    expect(state.leads).toHaveLength(2);
  });
  it('honeypot, consent and a malformed submission id apply to an unmatched submission too (and old clients without them stay accepted)', async () => {
    state.pages[0].config = { editor: editor(), consent: { notice: 'I agree.' } };
    const q = { 'WHAT IS YOUR BIGGEST GOAL?': 'More leads' };
    expect((await send({ pageId: 'pageAAAA01', data: q, consent: false })).body).toMatchObject({ ok: false, code: 'CONSENT' });
    const hp = await send({ pageId: 'pageAAAA01', data: q, signals: { hp: 'x' } });
    expect(hp.body).toEqual({ ok: true, stored: true }); expect(state.leads).toHaveLength(0);
    expect((await send({ pageId: 'pageAAAA01', data: q, source: { submissionId: 'bad id!' } })).body).toEqual({ ok: true, stored: true });
    expect(state.leads[0].source.submissionId).toBeUndefined();
    expect((await send({ pageId: 'pageAAAA01', data: { Q2: 'a' } })).body).toEqual({ ok: true, stored: true });   // old client: no consent, no signals
  });
  it('a hidden-field (honeypot) submission looks stored but is dropped', async () => {
    const r = await send({ pageId: 'pageAAAA01', data: GOOD, signals: { hp: 'http://spam.test' } });
    expect(r.body).toEqual({ ok: true, stored: true });
    expect(state.leads).toHaveLength(0);
  });
  it('a double submit and a retry with the same submission id are stored once (no migration needed)', async () => {
    const body = { pageId: 'pageAAAA01', data: { ...GOOD, 'YOUR EMAIL': '' , PHONE: '555-0101' }, source: { userAgent: 'UA', submissionId: 'sub-00000001' } };
    delete body.data['YOUR EMAIL'];
    // a form with required email cannot be sent without it, so use a page whose email is optional for the no-email path
    state.pages[0].config.editor = editor();
    state.pages[0].config.editor.content[0].props.formFields[1].required = false;
    const a = await send(body); const b = await send(body);
    const c = await send({ ...body, data: { ...body.data, MESSAGE: 'edited and retried' } });
    expect(a.body).toEqual({ ok: true, stored: true });
    expect(b.body).toEqual({ ok: true, stored: true, duplicate: true });
    expect(c.body.duplicate).toBe(true);
    expect(state.leads).toHaveLength(1);
    // the same email again is also stored once (the email_key rule)
    const d = await send({ pageId: 'pageBBBB01', data: GOOD }); const e = await send({ pageId: 'pageBBBB01', data: { ...GOOD, MESSAGE: 'again' } });
    expect(d.body.duplicate).toBeUndefined(); expect(e.body.duplicate).toBe(true);
  });
  it('an unpublished page, an unknown page and an expired page take no leads', async () => {
    expect((await send({ pageId: 'pageDRAFT1', data: GOOD })).status).toBe(404);
    expect((await send({ pageId: 'nopage0001', data: GOOD })).status).toBe(404);
    state.pages[1].expires_at = new Date(Date.now() - 1000).toISOString();
    expect((await send({ pageId: 'pageBBBB01', data: GOOD })).status).toBe(404);
    expect(state.leads).toHaveLength(0);
  });
  it('the owner list is the caller\'s own leads only; anonymous and another owner see none', async () => {
    await send({ pageId: 'pageAAAA01', data: GOOD });
    await send({ pageId: 'pageBBBB01', data: { ...GOOD, 'YOUR EMAIL': 'o@d.test' } });
    const mine = await send({ action: 'list' }, { auth: tok('user_A') });
    expect(mine.body.leads.map((l) => l.id)).toHaveLength(1);
    expect(JSON.stringify(mine.body)).toContain('sarah@sunshine.test'); expect(JSON.stringify(mine.body)).not.toContain('o@d.test');
    const anon = await send({ action: 'list' });
    expect(anon.body).toEqual({ ok: true, leads: [] });
    const other = await send({ action: 'list', projectId: 'pageAAAA01' }, { auth: tok('user_C') });
    expect(other.body.leads).toEqual([]);
  });
});
