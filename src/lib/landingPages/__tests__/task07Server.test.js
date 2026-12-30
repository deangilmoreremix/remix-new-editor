// Task 07: the server side of "the owner is not a visitor". Stand-in database; not production.
import { describe, it, expect } from 'vitest';
import { fakeDb } from './helpers/fakeLandingDb.js';
import { handle } from '../../../../netlify/functions/landing-pages-server.js';
import { clearKnownContactCache } from '../server/knownContact.js';

const PID = 'Page12345A';
const page = { id: PID, clerk_user_id: 'user_a', published: true, title: 'T', video_url: 'https://x.io/v.mp4', poster_url: null, duration: null, source: {}, config: {}, go_live_at: null, expires_at: null };
const rpc = { record_page_interaction: ({ p_events }) => ({ data: p_events.map((e) => e.eventId || 'x'), error: null }), rate_limit_check: () => ({ data: { allowed: true }, error: null }) };
const ev = { action: 'events', pageId: PID, session: 'visit-abc123', events: [{ kind: 'view', eventId: 'event00001' }] };
const body = (r) => JSON.parse(r.body);

describe('owner action', () => {
  it('needs a sign-in, says true only for the page owner', async () => {
    const db = fakeDb({ tables: { landing_pages: [page] }, rpc });
    expect((await handle({ action: 'owner', pageId: PID }, { db, userId: null })).statusCode).toBe(401);
    expect(body(await handle({ action: 'owner', pageId: PID }, { db, userId: 'user_a' }))).toMatchObject({ ok: true, owner: true });
    expect(body(await handle({ action: 'owner', pageId: PID }, { db, userId: 'user_b' }))).toMatchObject({ ok: true, owner: false });
  });
});

describe('events from the page owner', () => {
  it('a signed-in owner sending events to their own page stores nothing; a visitor or another user is stored', async () => {
    clearKnownContactCache();
    const db = fakeDb({ tables: { landing_pages: [page] }, rpc });
    const own = body(await handle(ev, { db, userId: 'user_a' }));
    expect(own).toMatchObject({ ok: true, ignored: 'owner', accepted: 0 });
    expect(db.rpcCalls.filter(([n]) => n === 'record_page_interaction')).toHaveLength(0);
    expect(body(await handle(ev, { db, userId: null }))).toMatchObject({ ok: true, accepted: 1, stored: true });
    expect(body(await handle({ ...ev, events: [{ kind: 'view', eventId: 'event00002' }] }, { db, userId: 'user_b' }))).toMatchObject({ accepted: 1 });
  });
});
