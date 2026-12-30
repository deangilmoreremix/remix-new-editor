// VO-10 slice C review fix: the page OWNER may read a held (link-revoked) personal variant to preview it; everyone else gets exactly the generic page.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { setContactVariant, setLinkRevoked } from '../server/contactVariantAdmin.js';
import { clearKnownContactCache } from '../server/knownContact.js';

vi.mock('../../../../netlify/functions/_shared/clerkAuth.js', () => ({
  verifyClerkToken: vi.fn(async (t) => (t === 'tok_a' ? { userId: 'user_a' } : t === 'tok_b' ? { userId: 'user_b' } : null)),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => globalThis.ownerPreviewDb }));
const { handle, handler } = await import('../../../../netlify/functions/landing-pages-server.js');

const PID = 'Page12345A'; const CID = 'contactABC1';
const page = (extra = {}) => ({ id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null, ...extra });
const contact = (fields) => ({ id: CID, page_id: PID, clerk_user_id: 'user_a', fields });
const GOOD = { headline: 'A video for Acme' };
const body = (r) => JSON.parse(r.body);
const EMPTY = { ok: true, tokens: {}, variant: null };
async function heldDb() {
  clearKnownContactCache();
  const db = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } });
  await setContactVariant(db, 'user_a', PID, CID, GOOD); await setLinkRevoked(db, 'user_a', PID, CID, true);
  return db;
}
const call = (b, token) => { process.env.SUPABASE_URL = 'https://x.supabase.co'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc'; return handler({ httpMethod: 'POST', body: JSON.stringify(b), headers: token ? { authorization: `Bearer ${token}` } : {} }); };

describe('contact action: owner preview of a held personal link', () => {
  beforeEach(() => { delete globalThis.ownerPreviewDb; });
  it('the verified owner asking for a preview gets the held variant and tokens', async () => {
    globalThis.ownerPreviewDb = await heldDb();
    const r = body(await call({ action: 'contact', pageId: PID, contactId: CID, preview: true }, 'tok_a'));
    expect(r.variant?.headline).toBe('A video for Acme'); expect(r.tokens.firstname).toBe('Ann');
  });
  it('without preview:true even the owner gets the public answer (generic page)', async () => {
    globalThis.ownerPreviewDb = await heldDb();
    expect(body(await call({ action: 'contact', pageId: PID, contactId: CID }, 'tok_a'))).toEqual({ ...EMPTY, held: true });
  });
  it('anonymous, another signed-in user, and a forged or unverifiable token still get the generic page', async () => {
    globalThis.ownerPreviewDb = await heldDb();
    for (const tok of [undefined, 'tok_b', 'forged.jwt.value']) expect(body(await call({ action: 'contact', pageId: PID, contactId: CID, preview: true }, tok)), String(tok)).toEqual({ ...EMPTY, held: true });
  });
  it('the owner cannot read another page\u2019s contact through their own page id, and an unpublished page gives nothing', async () => {
    const db = await heldDb(); globalThis.ownerPreviewDb = db;
    expect(body(await call({ action: 'contact', pageId: PID, contactId: 'otherContact1', preview: true }, 'tok_a'))).toEqual(EMPTY);
    db.tables.landing_pages[0].published = false;
    expect(body(await call({ action: 'contact', pageId: PID, contactId: CID, preview: true }, 'tok_a'))).toEqual(EMPTY);
  });
  it('handle() with no verified user ignores preview', async () => {
    const db = await heldDb();
    expect(body(await handle({ action: 'contact', pageId: PID, contactId: CID, preview: true }, { db, userId: null }))).toEqual({ ...EMPTY, held: true });
  });
});

describe('contact action: a turned-off link says so (so the page ignores the personalization in its address)', () => {
  it('held:true is added only for a revoked link answered to the public; a live link and the owner preview do not carry it', async () => {
    globalThis.ownerPreviewDb = await heldDb();
    expect(body(await call({ action: 'contact', pageId: PID, contactId: CID }))).toEqual({ ...EMPTY, held: true });
    expect(body(await call({ action: 'contact', pageId: PID, contactId: CID, preview: true }, 'tok_a')).held).toBeUndefined();
    const live = fakeDb({ tables: { landing_pages: [page()], landing_page_contacts: [contact({ firstname: 'Ann' })] } }); globalThis.ownerPreviewDb = live;
    expect(body(await call({ action: 'contact', pageId: PID, contactId: CID })).held).toBeUndefined();
    expect(body(await call({ action: 'contact', pageId: PID, contactId: 'nobody12345' }))).toEqual(EMPTY);   // unknown contact: unchanged
  });
});

describe('client: fetchContactPage owner preview', () => {
  it('sends the owner\u2019s sign-in and preview:true only when asked; a plain read sends neither', async () => {
    const { fetchContactPage } = await import('../client.js');
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, tokens: {}, variant: null }) }));
    await fetchContactPage(PID, CID, { fetchImpl, serverUrl: 'https://s.test/f', preview: true, getToken: async () => 'tok_a' });
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer tok_a'); expect(JSON.parse(fetchImpl.mock.calls[0][1].body).preview).toBe(true);
    await fetchContactPage(PID, CID, { fetchImpl, serverUrl: 'https://s.test/f', getToken: async () => 'tok_a' });
    expect(fetchImpl.mock.calls[1][1].headers.Authorization).toBeUndefined(); expect(JSON.parse(fetchImpl.mock.calls[1][1].body).preview).toBeUndefined();
    await fetchContactPage(PID, CID, { fetchImpl, serverUrl: 'https://s.test/f', preview: true, getToken: async () => null });   // signed out: asks as a visitor
    expect(JSON.parse(fetchImpl.mock.calls[2][1].body).preview).toBeUndefined();
  });
});
