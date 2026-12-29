import { describe, it, expect } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { resolvePublicContact } from '../server/contactVariant.js';
import { setContactVariant, setLinkRevoked, regenerateContactLink } from '../server/contactVariantAdmin.js';
import { handle } from '../../../../netlify/functions/landing-pages-server.js';

const PID = 'Page12345A';
const page = { id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null };
const row = (id, fields) => ({ id, page_id: PID, clerk_user_id: 'user_a', fields });
const GOOD = { headline: 'A video for Acme', heroImage: 'https://img.test/a.png', services: [{ name: 'Cakes', description: 'Fresh' }] };

describe('regenerate one personal link', () => {
  it('moves the prospect and approved page to a new id, kills the old id, leaves others and other owners alone', async () => {
    const db = fakeDb({ tables: { landing_pages: [page], landing_page_contacts: [row('contactAAA1', { firstname: 'Ann', company: 'Acme' }), row('contactBBB1', { firstname: 'Bob', company: 'Beta' })] } });
    await setContactVariant(db, 'user_a', PID, 'contactAAA1', GOOD);
    const fresh = await regenerateContactLink(db, 'user_a', PID, 'contactAAA1');
    expect(fresh.id).not.toBe('contactAAA1'); expect(fresh.id).toMatch(/^[A-Za-z0-9_-]{6,40}$/);
    expect(await resolvePublicContact(db, PID, 'contactAAA1')).toEqual({ tokens: {}, variant: null });
    const again = await resolvePublicContact(db, PID, fresh.id);
    expect(again.tokens.firstname).toBe('Ann'); expect(again.variant.headline).toBe('A video for Acme');
    expect((await resolvePublicContact(db, PID, 'contactBBB1')).tokens.firstname).toBe('Bob');
    expect(db.tables.landing_page_contacts.length).toBe(2);
    await expect(regenerateContactLink(db, 'user_b', PID, fresh.id)).rejects.toMatchObject({ status: 404 });
  });
  it('a turned-off link stays off after a new link; the server action needs sign-in and returns only the id', async () => {
    const db = fakeDb({ tables: { landing_pages: [page], landing_page_contacts: [row('contactAAA1', { firstname: 'Ann' })] } });
    await setLinkRevoked(db, 'user_a', PID, 'contactAAA1', true);
    const anon = await handle({ action: 'regenerate', pageId: PID, contactId: 'contactAAA1' }, { db, userId: null });
    expect(anon.statusCode).toBe(401);
    const ok = await handle({ action: 'regenerate', pageId: PID, contactId: 'contactAAA1' }, { db, userId: 'user_a' });
    const b = JSON.parse(ok.body);
    expect(b.ok).toBe(true); expect(Object.keys(b).sort()).toEqual(['contactId', 'ok']);
    expect(await resolvePublicContact(db, PID, b.contactId)).toEqual({ tokens: {}, variant: null });
  });
});
