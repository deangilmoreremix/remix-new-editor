import { describe, it, expect, vi } from 'vitest';
import { normalizeServerHistory, mergeServerHistory, fetchServerHistory, fetchAllServerHistory, nextHistoryCursor, rememberDeletedUrl, loadDeletedUrls } from '../lib/serverHistory.js';

describe('server history', () => {
  it('normalizes the common response shapes and skips unusable rows', () => {
    const rows = normalizeServerHistory({ data: [
      { request_id: 'a', outputs: ['https://cdn.example.com/a.mp4'], prompt: 'p', created_at: '2026-01-02' },
      { id: 'b', url: 'https://cdn.example.com/b.png' },
      { id: 'c', outputs: [] },
    ] });
    expect(rows.map((r) => [r.id, r.type])).toEqual([['a', 'video'], ['b', 'image']]);
    expect(normalizeServerHistory(null)).toEqual([]);
  });

  it('merges without duplicating local urls, newest first', () => {
    const local = [{ url: 'https://x/1.png', timestamp: '2026-01-01' }];
    const server = [{ url: 'https://x/1.png' }, { url: 'https://x/2.png', timestamp: '2026-02-01' }];
    expect(mergeServerHistory(local, server).map((i) => i.url)).toEqual(['https://x/2.png', 'https://x/1.png']);
  });

  it('returns nothing when the endpoint fails', async () => {
    expect(await fetchServerHistory({ getHistory: vi.fn().mockRejectedValue(new Error('404')) })).toEqual([]);
  });

  it('does not bring back a generation the user deleted', () => {
    try { localStorage.removeItem('library_deleted_urls'); } catch { /* ignore */ }
    const server = [{ url: 'https://cdn.example.com/gone.png', timestamp: 2 }, { url: 'https://cdn.example.com/keep.png', timestamp: 1 }];
    rememberDeletedUrl('https://cdn.example.com/gone.png');
    expect(loadDeletedUrls().has('https://cdn.example.com/gone.png')).toBe(true);
    const merged = mergeServerHistory([], server);
    expect(merged.map((i) => i.url)).toEqual(['https://cdn.example.com/keep.png']);
  });

  it('reads the real history row: links in output.outputs, prompt in output.inputs, completed only', () => {
    const rows = normalizeServerHistory({ items: [
      { request_id: 'a', status: 'completed', model: 'nano-banana', created_at: '2026-03-01', output: { outputs: ['https://cdn.example.com/a.jpg'], inputs: { prompt: 'a red apple' } } },
      { request_id: 'b', status: 'completed', output: { outputs: ['https://cdn.example.com/b.mp4?x=1'] } },
      { request_id: 'c', status: 'completed', output: { outputs: ['https://cdn.example.com/c.mp3'] } },
      { request_id: 'd', status: 'failed', output: { outputs: ['https://cdn.example.com/d.png'] } },
      { request_id: 'e', status: 'processing', output: { outputs: [] } },
    ] });
    expect(rows.map((r) => [r.id, r.type])).toEqual([['a', 'image'], ['b', 'video'], ['c', 'audio']]);
    expect(rows[0]).toMatchObject({ prompt: 'a red apple', model: 'nano-banana', timestamp: '2026-03-01' });
  });

  it('reads the next cursor', () => {
    expect(nextHistoryCursor({ next_cursor: 'abc' })).toBe('abc');
    expect(nextHistoryCursor({ next_cursor: null })).toBeNull();
  });

  it('pages through the whole history, dedupes, and stops at the cap or a failed page', async () => {
    const row = (n) => ({ request_id: `r${n}`, status: 'completed', output: { outputs: [`https://cdn.example.com/${n}.png`] } });
    const pages = { undefined: { items: [row(1), row(2)], next_cursor: 'p2' }, p2: { items: [row(2), row(3)], next_cursor: 'p3' }, p3: { items: [row(4)], next_cursor: null } };
    const client = { getHistory: vi.fn(async ({ cursor }) => pages[cursor]) };
    const all = await fetchAllServerHistory(client, { pageSize: 2 });
    expect(all.map((i) => i.id)).toEqual(['r1', 'r2', 'r3', 'r4']);
    expect(client.getHistory).toHaveBeenCalledTimes(3);
    expect((await fetchAllServerHistory(client, { pageSize: 2, maxItems: 3 })).length).toBe(3);
    const failing = { getHistory: vi.fn().mockResolvedValueOnce(pages.undefined).mockRejectedValue(new Error('boom')) };
    expect((await fetchAllServerHistory(failing)).map((i) => i.id)).toEqual(['r1', 'r2']);
  });
});
