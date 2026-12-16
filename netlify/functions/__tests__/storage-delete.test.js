// storage-delete: a signed-in user deletes only files inside smartvideo/<their verified Clerk id>/, via the service key.
import { describe, it, expect, vi } from 'vitest';

vi.mock('../_shared/clerkAuth.js', () => ({ withClerkAuth: (fn) => fn }));
const { handle, ownsPath, MAX_PATHS } = await import('../storage-delete.js');

const ENV = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-key' };
const ME = 'user_3MfT6NOVQzLHoTpgEs1zJZkaFmX';
const ev = (paths, userId = ME) => ({ httpMethod: 'POST', auth: userId ? { userId } : undefined, body: JSON.stringify({ paths }) });
const okFetch = () => vi.fn(async (_url, init) => new Response(JSON.stringify(JSON.parse(init.body).prefixes.map((name) => ({ name }))), { status: 200 }));

describe('storage-delete', () => {
  it('only treats files inside the caller\'s own folder as theirs', () => {
    expect(ownsPath(`smartvideo/${ME}/1_a_clip.mp4`, ME)).toBe(true);
    expect(ownsPath(`smartvideo/${ME}/sub/x.jpg`, ME)).toBe(true);
    expect(ownsPath(`smartvideo/user_other/1_a.mp4`, ME)).toBe(false);
    expect(ownsPath(`smartvideo/anonymous/1_a.mp4`, ME)).toBe(false);
    expect(ownsPath(`smartvideo/${ME}/../user_other/a.mp4`, ME)).toBe(false);
    expect(ownsPath(`smartvideo/${ME}/`, ME)).toBe(false);
    expect(ownsPath(`smartvideo/${ME}`, ME)).toBe(false);
    expect(ownsPath(`${ME}/a.mp4`, ME)).toBe(false);
    expect(ownsPath(`smartvideo/${ME}/a.mp4`, '')).toBe(false);
  });

  it('deletes the caller\'s own files with the service key and refuses the rest', async () => {
    const fetchImpl = okFetch();
    const mine = `smartvideo/${ME}/1_a_clip.mp4`;
    const theirs = 'smartvideo/user_other/1_b.mp4';
    const r = await handle(ev([mine, theirs]), { env: ENV, fetchImpl });
    expect(r.statusCode).toBe(200);
    expect(JSON.parse(r.body)).toMatchObject({ deleted: [mine], refused: [theirs] });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://x.supabase.co/storage/v1/object/uploads');
    expect(init.method).toBe('DELETE');
    expect(init.headers.Authorization).toBe('Bearer service-key');
    expect(JSON.parse(init.body)).toEqual({ prefixes: [mine] });
  });

  it('never calls storage when nothing requested is the caller\'s', async () => {
    const fetchImpl = okFetch();
    const r = await handle(ev(['smartvideo/user_other/1_b.mp4']), { env: ENV, fetchImpl });
    expect(r.statusCode).toBe(403);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects a missing identity, bad input and too many files', async () => {
    const fetchImpl = okFetch();
    expect((await handle(ev([`smartvideo/${ME}/a.mp4`], null), { env: ENV, fetchImpl })).statusCode).toBe(401);
    expect((await handle({ httpMethod: 'GET', auth: { userId: ME } }, { env: ENV, fetchImpl })).statusCode).toBe(405);
    expect((await handle({ httpMethod: 'POST', auth: { userId: ME }, body: '{bad' }, { env: ENV, fetchImpl })).statusCode).toBe(400);
    expect((await handle(ev([]), { env: ENV, fetchImpl })).statusCode).toBe(400);
    const many = Array.from({ length: MAX_PATHS + 1 }, (_, i) => `smartvideo/${ME}/${i}.mp4`);
    expect((await handle(ev(many), { env: ENV, fetchImpl })).statusCode).toBe(400);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed without the service key, and reports a storage failure', async () => {
    const mine = `smartvideo/${ME}/a.mp4`;
    expect((await handle(ev([mine]), { env: { SUPABASE_URL: 'https://x.supabase.co' }, fetchImpl: okFetch() })).statusCode).toBe(503);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = await handle(ev([mine]), { env: ENV, fetchImpl: async () => new Response('{}', { status: 500 }) });
    expect(r.statusCode).toBe(502);
  });
});
