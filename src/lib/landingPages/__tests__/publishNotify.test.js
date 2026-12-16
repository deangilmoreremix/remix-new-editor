import { describe, it, expect, vi, beforeEach } from 'vitest';

const notify = vi.hoisted(() => vi.fn());
vi.mock('../../notifications/index.js', () => ({ notify }));
vi.mock('../retargetLink.js', () => ({ mirrorPublished: vi.fn(async () => {}), refreshPageVideo: vi.fn(async () => {}) }));

import { updatePage } from '../client.js';

const fake = (extra = {}) => {
  const seen = {};
  const q = { update: (row) => { seen.row = row; return q; }, eq: () => q, select: () => q, single: async () => ({ data: { id: 'pg_12345678', title: 'Spring promo', updated_at: '2026-12-03T10:00:00Z', ...seen.row, ...extra }, error: null }) };
  return { client: { from: () => q } };
};
beforeEach(() => { notify.mockReset(); });

describe('publishing a landing page', () => {
  it('records "Page published" with a same-site link to the page', async () => {
    const { client } = fake();
    await updatePage(client, 'pg_12345678', { published: true });
    expect(notify).toHaveBeenCalledTimes(1);
    const e = notify.mock.calls[0][0];
    expect(e).toMatchObject({ type: 'landing.published', category: 'personalization', title: 'Page published', message: 'Your page is live.', url: '/p/pg_12345678', resourceType: 'landing_page', resourceId: 'pg_12345678' });
    expect(e.awayOnly).toBe(true);                                             // the editor already shows it: recorded, not toasted on top of it
    expect(JSON.stringify(e)).not.toContain('Spring promo');                   // the page title (often a business name) stays out of the text
    expect(e.url).toMatch(/^\/[^/\\]/);                                       // never an absolute address: the bus would refuse it
    expect(e.dedupe).toBe(`landing.published:pg_12345678:${Date.parse('2026-12-03T10:00:00Z')}`);
  });
  it('a save, an unpublish or an unrelated change says nothing', async () => {
    await updatePage(fake().client, 'p', { title: 'New title' });
    await updatePage(fake().client, 'p', { published: false });
    await updatePage(fake().client, 'p', { config: {} });
    expect(notify).not.toHaveBeenCalled();
  });
  it('does not claim a publish the database did not make', async () => {
    await updatePage(fake({ published: false }).client, 'p', { published: true });
    expect(notify).not.toHaveBeenCalled();
  });
  it('publishing again later is a new record (the key includes the save time)', async () => {
    await updatePage(fake().client, 'p', { published: true });
    await updatePage(fake({ updated_at: '2026-12-10T10:00:00Z' }).client, 'p', { published: true });
    expect(notify.mock.calls[0][0].dedupe).not.toBe(notify.mock.calls[1][0].dedupe);
  });
  it('a notification problem never fails the publish', async () => {
    notify.mockImplementation(() => { throw new Error('boom'); });
    const page = await updatePage(fake().client, 'p', { published: true });   // would reject if the notification error escaped
    expect(page).toMatchObject({ published: true });
    expect(notify).toHaveBeenCalledTimes(1);
  });
});
