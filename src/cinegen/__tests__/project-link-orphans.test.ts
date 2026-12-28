import { describe, it, expect } from 'vitest';
import { listOrphanedPublished, unpublishOrphanedVideo, unpublishVideo } from '@cinegen/lib/leads/project-link';

type Row = Record<string, any>;
/** In-memory stand-in for the supabase-js query builder: supports the filters these two functions use. */
function fake(tables: Record<string, Row[]>, failOn = '') {
  const calls: string[] = [];
  return {
    tables, calls,
    from(t: string) {
      let op = 'select'; let patch: Row | null = null; let rng: [number, number] | null = null; let cap: number | null = null;
      const filters: ((r: Row) => boolean)[] = [];
      const api: any = {
        select: () => api,
        update: (p: Row) => { op = 'update'; patch = p; return api; },
        eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return api; },
        not: (c: string, _is: string, v: unknown) => { filters.push((r) => r[c] !== v); return api; },
        is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return api; },
        in: (c: string, vs: unknown[]) => { filters.push((r) => vs.includes(r[c])); return api; },
        maybeSingle: () => { op = 'one'; return api; },
        order: () => api, limit: (n: number) => { cap = n; return api; },
        range: (a: number, b: number) => { rng = [a, b]; return api; },
        then: (res: any, rej: any) => {
          calls.push(`${op === 'one' ? 'select' : op}:${t}`);
          if (failOn === `${op === 'one' ? 'select' : op}:${t}`) return Promise.resolve({ data: null, error: { message: 'boom' } }).then(res, rej);
          let hit = tables[t].filter((r) => filters.every((f) => f(r)));
          if (rng) hit = hit.slice(rng[0], rng[1] + 1);
          else if (cap !== null) hit = hit.slice(0, cap);
          if (op === 'update') hit.forEach((r) => Object.assign(r, patch));
          if (op === 'one') return Promise.resolve({ data: hit[0] ? { ...hit[0] } : null, error: null }).then(res, rej);
          return Promise.resolve({ data: op === 'select' ? hit.map((r) => ({ ...r })) : null, error: null }).then(res, rej);
        },
      };
      return api;
    },
  };
}

const videos = (): Row[] => [
  { id: 'v-live', title: 'Has a project', clerk_user_id: 'me', published: true, project_id: 'p-live' },
  { id: 'v-soft', title: 'Project deleted', clerk_user_id: 'me', published: true, project_id: 'p-soft' },
  { id: 'v-gone', title: null, clerk_user_id: 'me', published: true, project_id: 'p-gone' },
  { id: 'v-off', title: 'Already unpublished', clerk_user_id: 'me', published: false, project_id: 'p-soft' },
  { id: 'v-null', title: 'Not linked yet', clerk_user_id: 'me', published: true, project_id: null },
  { id: 'v-other', title: 'Someone else', clerk_user_id: 'you', published: true, project_id: 'p-soft' },
];
const projects = (): Row[] => [
  { id: 'p-live', deleted_at: null },
  { id: 'p-soft', deleted_at: '2026-11-30T03:37:10Z' },
];

describe('listOrphanedPublished', () => {
  it('lists only my videos that are still published and whose project is deleted or missing', async () => {
    const c = fake({ published_videos: videos(), timeline_projects: projects() });
    const out = (await listOrphanedPublished(c, 'me')).items;
    expect(out).toEqual([{ id: 'v-soft', title: 'Project deleted' }, { id: 'v-gone', title: 'Untitled video' }]);
  });
  it('is empty (and checks no projects) when there is nothing published', async () => {
    const c = fake({ published_videos: [{ id: 'x', title: 't', clerk_user_id: 'me', published: false, project_id: 'p-soft' }], timeline_projects: projects() });
    expect((await listOrphanedPublished(c, 'me')).items).toEqual([]);
    expect(c.calls).toEqual(['select:published_videos']);
  });
  it('finds an old orphan hidden behind more than a page of newer videos whose projects are fine', async () => {
    const live = Array.from({ length: 100 }, (_, i) => ({ id: `v${i}`, title: `Live ${i}`, clerk_user_id: 'me', published: true, project_id: 'p-live' }));
    const old = { id: 'v-old', title: 'Old orphan', clerk_user_id: 'me', published: true, project_id: 'p-soft' };
    const c = fake({ published_videos: [...live, old], timeline_projects: projects() });
    expect((await listOrphanedPublished(c, 'me')).items).toEqual([{ id: 'v-old', title: 'Old orphan' }]);
  });
  it('says the scan was capped when there are more published videos than it will read', async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({ id: `v${i}`, title: `Live ${i}`, clerk_user_id: 'me', published: true, project_id: 'p-live' }));
    const out = await listOrphanedPublished(fake({ published_videos: many, timeline_projects: projects() }), 'me');
    expect(out.capped).toBe(true);
    expect(out.items).toEqual([]);
  });
  it('does not say capped when it read every video, even with exactly a full last page', async () => {
    const exact = Array.from({ length: 1000 }, (_, i) => ({ id: `v${i}`, title: `Live ${i}`, clerk_user_id: 'me', published: true, project_id: 'p-live' }));
    expect((await listOrphanedPublished(fake({ published_videos: exact, timeline_projects: projects() }), 'me')).capped).toBe(false);
    expect((await listOrphanedPublished(fake({ published_videos: videos(), timeline_projects: projects() }), 'me')).capped).toBe(false);
  });
  it('stops after a bounded number of pages', async () => {
    const many = Array.from({ length: 1500 }, (_, i) => ({ id: `v${i}`, title: `Live ${i}`, clerk_user_id: 'me', published: true, project_id: 'p-live' }));
    const c = fake({ published_videos: many, timeline_projects: projects() });
    await listOrphanedPublished(c, 'me');
    expect(c.calls.filter((x) => x === 'select:published_videos')).toHaveLength(11); // 10 pages + one probe past the cap
  });
  it('says so when it cannot read', async () => {
    await expect(listOrphanedPublished(fake({ published_videos: videos(), timeline_projects: projects() }, 'select:published_videos'), 'me')).rejects.toThrow('boom');
    await expect(listOrphanedPublished(fake({ published_videos: videos(), timeline_projects: projects() }, 'select:timeline_projects'), 'me')).rejects.toThrow('boom');
  });
});

describe('unpublishVideo', () => {
  it('takes just that video offline', async () => {
    const c = fake({ published_videos: videos(), timeline_projects: projects() });
    await unpublishVideo(c, 'v-soft');
    expect(c.tables.published_videos.find((r) => r.id === 'v-soft')?.published).toBe(false);
    expect(c.tables.published_videos.find((r) => r.id === 'v-live')?.published).toBe(true);
  });
  it('says so when it fails', async () => {
    await expect(unpublishVideo(fake({ published_videos: videos(), timeline_projects: [] }, 'update:published_videos'), 'v-soft')).rejects.toThrow('boom');
  });
});

describe('unpublishOrphanedVideo', () => {
  it('takes the video offline when its project is still deleted', async () => {
    const c = fake({ published_videos: videos(), timeline_projects: projects() });
    await unpublishOrphanedVideo(c, 'v-soft');
    expect(c.tables.published_videos.find((r) => r.id === 'v-soft')!.published).toBe(false);
  });
  it('leaves it live, and says why, when the project was restored after the list loaded', async () => {
    const restored = projects().map((p) => (p.id === 'p-soft' ? { ...p, deleted_at: null } : p));
    const c = fake({ published_videos: videos(), timeline_projects: restored });
    await expect(unpublishOrphanedVideo(c, 'v-soft')).rejects.toThrow('was restored');
    expect(c.tables.published_videos.find((r) => r.id === 'v-soft')!.published).toBe(true);
  });
  it('refuses a video that has no project link: that kind is live on purpose, not an orphan', async () => {
    const c = fake({ published_videos: videos(), timeline_projects: projects() });
    await expect(unpublishOrphanedVideo(c, 'v-null')).rejects.toThrow('not linked to a deleted project');
    expect(c.tables.published_videos.find((r) => r.id === 'v-null')!.published).toBe(true);
    expect(c.calls).not.toContain('update:published_videos');
  });
  it('does nothing when the video is already gone', async () => {
    const c = fake({ published_videos: videos(), timeline_projects: projects() });
    await unpublishOrphanedVideo(c, 'missing');
    expect(c.calls).toEqual(['select:published_videos']);
  });
  it('says so when it cannot read', async () => {
    await expect(unpublishOrphanedVideo(fake({ published_videos: videos(), timeline_projects: projects() }, 'select:published_videos'), 'v-soft')).rejects.toThrow('boom');
  });
});
