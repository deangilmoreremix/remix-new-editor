// Smart Video Scheduler: view helpers. The rendered calendar page is covered in scheduler-calendar-page.test.js.

import { describe, test, expect } from 'vitest';

import { groupPostsByDay, postLink, postTitle, safeHttpUrl, summarizePosts } from '../lib/scheduledPostsView.js';

const post = (over = {}) => ({
  id: 'p1', platform: 'youtube', status: 'scheduled', error: null, result: null,
  run_at: new Date(2026, 10, 26, 9, 0).toISOString(),
  payload: { title: 'Launch video' },
  ...over,
});

describe('view helpers', () => {
  test('postTitle falls back through title, caption, description and truncates', () => {
    expect(postTitle({ payload: { title: ' Hi ' } })).toBe('Hi');
    expect(postTitle({ payload: { caption: 'cap' } })).toBe('cap');
    expect(postTitle({ payload: {} })).toBe('Untitled post');
    expect(postTitle({})).toBe('Untitled post');
    const long = postTitle({ payload: { title: 'x'.repeat(200) } });
    expect(long.length).toBe(80);
    expect(long.endsWith('…')).toBe(true);
  });

  test('groupPostsByDay groups by local day and sorts ascending', () => {
    const groups = groupPostsByDay([
      post({ id: 'c', run_at: new Date(2026, 10, 27, 8, 0).toISOString() }),
      post({ id: 'b', run_at: new Date(2026, 10, 26, 15, 0).toISOString() }),
      post({ id: 'a', run_at: new Date(2026, 10, 26, 9, 0).toISOString() }),
    ], 'en-US');
    expect(groups.map((g) => g.key)).toEqual(['2026-11-26', '2026-11-27']);
    expect(groups[0].posts.map((p) => p.id)).toEqual(['a', 'b']);
    expect(groups[0].label).toContain('November 26');
  });

  test('groupPostsByDay skips unparseable dates', () => {
    expect(groupPostsByDay([post({ run_at: 'nope' })])).toEqual([]);
  });

  test('summarizePosts counts statuses and excludes cancelled from platform totals', () => {
    const s = summarizePosts([
      post({ status: 'scheduled' }), post({ status: 'processing' }), post({ status: 'published', platform: 'tiktok' }),
      post({ status: 'failed' }), post({ status: 'cancelled' }),
    ]);
    expect(s).toMatchObject({ total: 5, scheduled: 1, inFlight: 1, published: 1, failed: 1, cancelled: 1 });
    expect(s.byPlatform).toEqual({ youtube: 3, tiktok: 1 });
  });

  test('only http(s) links are ever returned', () => {
    expect(safeHttpUrl('https://youtube.com/watch?v=abc')).toBe('https://youtube.com/watch?v=abc');
    expect(safeHttpUrl('javascript:alert(1)')).toBeNull();
    expect(safeHttpUrl('data:text/html,<script>')).toBeNull();
    expect(safeHttpUrl(undefined)).toBeNull();
    expect(postLink({ result: { output: { url: 'javascript:alert(1)' } } })).toBeNull();
    expect(postLink({ result: { output: { url: 'https://youtube.com/watch?v=abc' } } })).toBe('https://youtube.com/watch?v=abc');
  });
});
