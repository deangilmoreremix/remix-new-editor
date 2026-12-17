import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const projects = vi.hoisted(() => ({
  loadAvailableProject: vi.fn(),
  peekAvailableProject: vi.fn(),
  createAvailableProject: vi.fn(),
  saveAvailableProject: vi.fn(),
}));
const store = vi.hoisted(() => ({ createFollowupProject: vi.fn() }));
vi.mock('@cinegen/lib/cloud/projects', () => projects);
vi.mock('../../lib/editor/projectLibrary/projectStore.js', () => store);
vi.mock('@cinegen/lib/leads/overview-deps', () => ({ OPEN_PROJECT_EVENT: 'remix:cinegen-open-project' })); // the real module drags in the whole app

import { cinegenSource, openCinegenFollowup, sourceOrientation } from '@cinegen/lib/leads/followup-project';
import { OPEN_PROJECT_EVENT } from '@cinegen/lib/leads/overview-deps';
import { linkedProjectId } from '@cinegen/lib/leads/project-link';
import { matchTemplateClips, rankTemplateClips } from '@cinegen/lib/leads/followup-templates';
import { buildPublishState, countScenes } from '@cinegen/lib/leads/publish-state';

const original = { id: 'row-orig', name: 'Roof promo — Timeline 1', settings: { source: 'cinegen', cinegenProjectId: 'cloud_orig', timelineId: 'tl-1', interestMap: [{ id: 's1' }] } };
const saved = {
  project: { id: 'cloud_orig', name: 'Roof promo', created_at: 'old', updated_at: 'old' },
  assets: [{ id: 'a1' }],
  timelines: [{ id: 'tl-1', project_id: 'cloud_orig', name: 'Timeline 1', clips: [{ id: 'c1' }] }],
  exports: [{ id: 'old-export' }],
  overlays: [{ id: 'o1', type: 'overlay-text' }],
};

describe('Create follow-up in CineGen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    projects.loadAvailableProject.mockResolvedValue(saved);
    projects.createAvailableProject.mockResolvedValue({ project: { id: 'cloud_new' } });
    projects.saveAvailableProject.mockResolvedValue(undefined);
    store.createFollowupProject.mockResolvedValue({ id: 'row-new' });
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('knows which CineGen project and timeline a published row came from', () => {
    expect(cinegenSource(original)).toEqual({ cinegenProjectId: 'cloud_orig', timelineId: 'tl-1' });
    expect(cinegenSource({ id: 'x', settings: {} })).toBeNull();
    expect(cinegenSource({ id: 'x', settings: null })).toBeNull();
  });

  it('copies the project under a new id, links the follow-up row to it, and opens it', async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_PROJECT_EVENT, opened as EventListener);
    const out = await openCinegenFollowup({ client: {}, original, followup: { interest: 'Pricing' } });
    window.removeEventListener(OPEN_PROJECT_EVENT, opened as EventListener);

    expect(out).toEqual({ id: 'cloud_new' });
    expect(projects.createAvailableProject).toHaveBeenCalledWith('Roof promo: Pricing follow-up');

    const [savedId, copy] = projects.saveAvailableProject.mock.calls[0];
    expect(savedId).toBe('cloud_new');
    expect(copy.project).toMatchObject({ id: 'cloud_new', name: 'Roof promo: Pricing follow-up' });
    expect(copy.timelines[0]).toMatchObject({ id: 'tl-1', project_id: 'cloud_new', clips: [{ id: 'c1' }] }); // same timeline and clips, new owner
    expect(copy.assets).toEqual([{ id: 'a1' }]);
    expect(copy.overlays).toEqual([{ id: 'o1', type: 'overlay-text' }]);
    expect(copy.exports).toEqual([]);                                  // nothing rendered or published yet
    expect(saved.timelines[0].project_id).toBe('cloud_orig');          // the original is never modified
    expect(saved.exports).toHaveLength(1);

    const rowId = await linkedProjectId('cloud_new', 'tl-1');
    expect(store.createFollowupProject).toHaveBeenCalledWith({}, 'row-orig', { interest: 'Pricing' }, {
      id: rowId,
      settings: expect.objectContaining({ source: 'cinegen', cinegenProjectId: 'cloud_new', timelineId: 'tl-1' }),
    });
    expect(opened).toHaveBeenCalledTimes(1);
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toEqual({ id: 'cloud_new' });
  });

  it('refuses a video that was not made in CineGen, and creates nothing', async () => {
    await expect(openCinegenFollowup({ client: {}, original: { id: 'x', settings: {} }, followup: { interest: 'Pricing' } })).rejects.toThrow(/not made in the CineGen editor/);
    expect(projects.createAvailableProject).not.toHaveBeenCalled();
    expect(store.createFollowupProject).not.toHaveBeenCalled();
  });

  it('does not open anything when saving the copy fails', async () => {
    projects.saveAvailableProject.mockRejectedValueOnce(new Error('disk full'));
    const opened = vi.fn();
    window.addEventListener(OPEN_PROJECT_EVENT, opened as EventListener);
    await expect(openCinegenFollowup({ client: {}, original, followup: { interest: 'Pricing' } })).rejects.toThrow('disk full');
    window.removeEventListener(OPEN_PROJECT_EVENT, opened as EventListener);
    expect(store.createFollowupProject).not.toHaveBeenCalled();
    expect(opened).not.toHaveBeenCalled();
  });
});

describe('Create follow-up from the editor\'s real saved state (database rows)', () => {
  // What persistWorkspace writes: snake_case clip rows, markers as a JSON string, overlays under workflow.
  const clipRow = (id: string, start: number, dur: number, trimStart = 0) => ({
    id, timeline_id: 'tl-1', track_id: 'trk-v', asset_id: 'a1', name: id, start_time: start, duration: dur, trim_start: trimStart, trim_end: 0,
    speed: 1, opacity: 1, volume: 1, flip_h: 0, flip_v: 0, linked_clip_id: null, created_at: '', keyframes: [],
  });
  const rowSaved = () => ({
    project: { id: 'cloud_orig', name: 'Roof promo' },
    assets: [{ id: 'a1' }],
    timelines: [{
      id: 'tl-1', project_id: 'cloud_orig', name: 'Timeline 1', duration: 40, markers: '[]', master_volume: null, range_in: null, range_out: null,
      tracks: [{ id: 'trk-v', timeline_id: 'tl-1', kind: 'video', name: 'V1', color: '#fff', muted: 0, solo: 0, locked: 0, visible: 1, volume: 1, sort_order: 0 }, { id: 'trk-a', timeline_id: 'tl-1', kind: 'audio', name: 'A1', color: '#fff', muted: 0, solo: 0, locked: 0, visible: 1, volume: 1, sort_order: 1 }],
      clips: [clipRow('c1', 0, 10), clipRow('c2', 10, 10), clipRow('c3', 20, 20)],
      transitions: [],
    }],
    workflow: { overlays: [{ id: 'old-o', type: 'overlay-text', name: 'Old title' }, { id: 'wall', type: 'list-builder', name: 'Sign-up wall' }] },
    exports: [],
  });
  const withMap = { ...original, settings: { ...original.settings, interestMap: [
    { id: 's1', title: 'Intro', start: 0, end: 10, interest: { type: 'topic', label: 'Intro' } },
    { id: 's2', title: 'Pricing', start: 10, end: 20, interest: { type: 'pricing', label: 'Pricing' } },
  ] } };

  beforeEach(() => {
    vi.clearAllMocks();
    projects.loadAvailableProject.mockResolvedValue(rowSaved());
    projects.createAvailableProject.mockResolvedValue({ project: { id: 'cloud_new' } });
    projects.saveAvailableProject.mockResolvedValue(undefined);
    store.createFollowupProject.mockResolvedValue({ id: 'row-new' });
  });

  it('replaces the footage with template library clips for the interest, adds the call-to-action card and the brief marker', async () => {
    await openCinegenFollowup({ client: {}, original: withMap, followup: { interest: 'Pricing', interestType: 'pricing', ctaPurpose: 'request_quote', suggestedMessage: 'Explain pricing' } });
    const [, copy] = projects.saveAvailableProject.mock.calls[0];
    const tl = copy.timelines[0];
    const video = tl.clips.filter((c: { track_id: string }) => c.track_id === 'trk-v');
    expect(video.length).toBeGreaterThan(0);
    expect(video.length).toBeLessThanOrEqual(3);
    expect(tl.clips.some((c: { id: string }) => ['c1', 'c2', 'c3'].includes(c.id))).toBe(false);          // none of the original footage is left
    expect(tl.clips.filter((c: { track_id: string }) => c.track_id === 'trk-a')).toHaveLength(video.length); // each clip brings its audio
    expect(tl.duration).toBeGreaterThan(0);
    expect(tl.duration).toBeLessThanOrEqual(18);                                                           // at most three clips of six seconds
    expect(tl.project_id).toBe('cloud_new');
    expect(tl.tracks).toHaveLength(2);
    const markers = JSON.parse(tl.markers);
    expect(markers[0]).toMatchObject({ time: 0 });
    expect(markers[0].label).toContain('Pricing');
    const names = copy.workflow.overlays.map((o: { name?: string }) => o.name);
    expect(names).toContain('Follow-up call to action');
    expect(names).not.toContain('Old title');                                                             // overlays of the old footage are cleared
    expect(names).toContain('Sign-up wall');                                                               // the registration wall covers the whole video, so it stays
    const added = copy.assets.filter((a: { metadata?: string }) => String(a.metadata).includes('template-videos'));
    expect(added.length).toBe(video.length);                                                              // the library clips are in the project's media
    expect(copy.overlays).toBeUndefined();
  });

  it('keeps the owner\'s own footage cut to the mapped section when the library has nothing for the interest', async () => {
    const odd = { ...original, settings: { ...original.settings, interestMap: [{ id: 's2', title: 'Odd', start: 10, end: 20, interest: { type: 'topic', label: 'Zqxv' } }] } };
    await openCinegenFollowup({ client: {}, original: odd, followup: { interest: 'Zqxv', interestType: 'topic', ctaPurpose: 'learn_more' } });
    const [, copy] = projects.saveAvailableProject.mock.calls[0];
    const tl = copy.timelines[0];
    expect(tl.clips).toHaveLength(1);
    expect(tl.clips[0]).toMatchObject({ start_time: 0, duration: 10, trim_start: 0, track_id: 'trk-v', timeline_id: 'tl-1' });
    expect(tl.duration).toBe(10);
    expect(JSON.parse(tl.markers)[0].label).toContain('Zqxv');
    expect(copy.workflow.overlays.length).toBeGreaterThan(0);
  });

  it('keeps the whole video (still with the card and marker) when no section is mapped to the interest', async () => {
    await openCinegenFollowup({ client: {}, original: withMap, followup: { interest: 'Zqxv', ctaPurpose: 'request_quote' } });
    const [, copy] = projects.saveAvailableProject.mock.calls[0];
    expect(copy.timelines[0].clips).toHaveLength(3);
    expect(copy.timelines[0].duration).toBe(40);
    expect(copy.workflow.overlays.length).toBeGreaterThan(0);
  });
});

describe('Create follow-up with clips chosen in the clip chooser', () => {
  const clipRow = (id: string, start: number, dur: number) => ({
    id, timeline_id: 'tl-1', track_id: 'trk-v', asset_id: 'a1', name: id, start_time: start, duration: dur, trim_start: 0, trim_end: 0,
    speed: 1, opacity: 1, volume: 1, flip_h: 0, flip_v: 0, linked_clip_id: null, created_at: '', keyframes: [],
  });
  const rowSaved = () => ({
    project: { id: 'cloud_orig', name: 'Roof promo' }, assets: [{ id: 'a1' }],
    timelines: [{
      id: 'tl-1', project_id: 'cloud_orig', name: 'Timeline 1', duration: 40, markers: '[]', master_volume: null, range_in: null, range_out: null,
      tracks: [{ id: 'trk-v', timeline_id: 'tl-1', kind: 'video', name: 'V1', color: '#fff', muted: 0, solo: 0, locked: 0, visible: 1, volume: 1, sort_order: 0 }, { id: 'trk-a', timeline_id: 'tl-1', kind: 'audio', name: 'A1', color: '#fff', muted: 0, solo: 0, locked: 0, visible: 1, volume: 1, sort_order: 1 }],
      clips: [clipRow('c1', 0, 10), clipRow('c2', 10, 10)], transitions: [],
    }],
    workflow: { overlays: [] }, exports: [],
  });
  const withMap = { ...original, settings: { ...original.settings, interestMap: [{ id: 's2', title: 'Pricing', start: 10, end: 20, interest: { type: 'pricing', label: 'Pricing' } }] } };
  const brief = { interest: 'Pricing', interestType: 'pricing', ctaPurpose: 'request_quote' };
  const templateIds = (copy: { assets: Array<{ metadata?: string }> }) => copy.assets.filter((a) => String(a.metadata).includes('template-videos')).map((a) => JSON.parse(String(a.metadata)).templateId);
  beforeEach(() => {
    vi.clearAllMocks();
    projects.loadAvailableProject.mockResolvedValue(rowSaved());
    projects.createAvailableProject.mockResolvedValue({ project: { id: 'cloud_new' } });
    projects.saveAvailableProject.mockResolvedValue(undefined);
    store.createFollowupProject.mockResolvedValue({ id: 'row-new' });
  });

  it('builds the timeline from exactly the chosen clips, in that order', async () => {
    const ranked = rankTemplateClips(brief, withMap.settings.interestMap, { orientation: 'landscape' });
    expect(ranked.length).toBeGreaterThan(4);
    const chosen = [ranked[4].id, ranked[0].id];
    await openCinegenFollowup({ client: {}, original: withMap, followup: brief, clipIds: chosen });
    const [, copy] = projects.saveAvailableProject.mock.calls[0];
    expect(templateIds(copy)).toEqual(chosen);
    const video = copy.timelines[0].clips.filter((c: { track_id: string }) => c.track_id === 'trk-v');
    expect(video).toHaveLength(2);
    expect(copy.timelines[0].duration).toBeLessThanOrEqual(12);
  });

  it('uses at most three chosen clips', async () => {
    const ranked = rankTemplateClips(brief, withMap.settings.interestMap);
    await openCinegenFollowup({ client: {}, original: withMap, followup: brief, clipIds: ranked.slice(0, 5).map((c) => c.id) });
    expect(templateIds(projects.saveAvailableProject.mock.calls[0][1])).toHaveLength(3);
  });

  it('with no clipIds behaves as before (the automatic pick)', async () => {
    await openCinegenFollowup({ client: {}, original: withMap, followup: brief });
    const auto = matchTemplateClips(brief, withMap.settings.interestMap, { orientation: 'landscape' }).map((c) => c.id);
    expect(templateIds(projects.saveAvailableProject.mock.calls[0][1])).toEqual(auto);
  });

  it('a non-empty list of only stale ids falls back to the automatic pick', async () => {
    await openCinegenFollowup({ client: {}, original: withMap, followup: brief, clipIds: ['gone-1', 'gone-2'] });
    const auto = matchTemplateClips(brief, withMap.settings.interestMap, { orientation: 'landscape' }).map((c) => c.id);
    expect(auto.length).toBeGreaterThan(0);
    expect(templateIds(projects.saveAvailableProject.mock.calls[0][1])).toEqual(auto);
  });

  it('an empty list keeps the owner\'s own footage, cut to the mapped section', async () => {
    await openCinegenFollowup({ client: {}, original: withMap, followup: brief, clipIds: [] });
    const [, copy] = projects.saveAvailableProject.mock.calls[0];
    expect(templateIds(copy)).toEqual([]);
    expect(copy.timelines[0].clips).toHaveLength(1);
    expect(copy.timelines[0]).toMatchObject({ duration: 10 });
  });
});

describe('Create follow-up for a video made elsewhere', () => {
  const external = { id: 'row-ext', name: 'Webinar', settings: { source: 'external' }, data: { timelineSeconds: 90, tracks: [{ id: 'v', items: [{ src: 'https://cdn/webinar.mp4' }] }] } };
  const fresh = () => ({ project: { id: 'cloud_new' }, assets: [], timelines: [{ id: 'tl-new', project_id: 'cloud_new', clips: [], duration: 0, tracks: [{ id: 'trk-a', kind: 'audio' }, { id: 'trk-v', kind: 'video' }] }] });
  beforeEach(() => {
    vi.clearAllMocks();
    projects.createAvailableProject.mockResolvedValue({ project: { id: 'cloud_new' } });
    projects.loadAvailableProject.mockResolvedValue(fresh());
    projects.saveAvailableProject.mockResolvedValue(undefined);
    store.createFollowupProject.mockResolvedValue({ id: 'row-new' });
  });

  it('starts a new project with the original video as one clip, and links the follow-up to it as a normal CineGen video', async () => {
    const opened = vi.fn();
    window.addEventListener(OPEN_PROJECT_EVENT, opened as EventListener);
    const out = await openCinegenFollowup({ client: {}, original: external, followup: { interest: 'Pricing' } });
    window.removeEventListener(OPEN_PROJECT_EVENT, opened as EventListener);
    expect(out).toEqual({ id: 'cloud_new' });
    const [, state] = projects.saveAvailableProject.mock.calls[0];
    expect(state.assets[0]).toMatchObject({ type: 'video', url: 'https://cdn/webinar.mp4', duration: 90 });
    expect(state.timelines[0].duration).toBe(90);
    expect(state.timelines[0].clips[0]).toMatchObject({ assetId: state.assets[0].id, trackId: 'trk-v', startTime: 0, duration: 90, trimStart: 0, trimEnd: 0, speed: 1 });
    expect(store.createFollowupProject).toHaveBeenCalledWith({}, 'row-ext', { interest: 'Pricing' }, {
      id: await linkedProjectId('cloud_new', 'tl-new'),
      settings: { source: 'cinegen', cinegenProjectId: 'cloud_new', timelineId: 'tl-new' },
    });
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it('says so when the stored video has no media, and creates nothing', async () => {
    await expect(openCinegenFollowup({ client: {}, original: { ...external, data: { timelineSeconds: 0, tracks: [] } }, followup: { interest: 'Pricing' } })).rejects.toThrow(/no media/);
    expect(projects.createAvailableProject).not.toHaveBeenCalled();
  });
});

describe('interest-map sections for a CineGen video', () => {
  it('carry the clip names, so the mapping reads "Opening" and "Offer" instead of Scene 1 and Scene 2', () => {
    const clip = (id: string, name: string, startTime: number) => ({ id, assetId: 'a', trackId: 'tv', name, startTime, duration: 5, trimStart: 0, trimEnd: 0, speed: 1, opacity: 1, volume: 1, flipH: false, flipV: false, keyframes: [] });
    const tl = { id: 't', tracks: [{ id: 'tv', kind: 'video' }], clips: [clip('c1', 'Opening', 0), clip('c2', 'Offer', 5)], duration: 10 } as never;
    const built = buildPublishState(tl, [{ id: 'a', type: 'video', url: 'https://cdn/v.mp4' }] as never, [], 'Roof promo');
    const items = built.tracks[0].items as Array<{ name?: string; start: number }>;
    expect(items.map((i) => i.name)).toEqual(['Opening', 'Offer']);
    expect(items.map((i) => i.start)).toEqual([0, 5]);
  });
});

describe('countScenes', () => {
  const tl = (clips: Array<{ id: string; trackId: string }>) => ({ tracks: [{ id: 'tv', kind: 'video' }, { id: 'ta', kind: 'audio' }], clips }) as never;
  it('counts video clips only', () => {
    expect(countScenes(tl([{ id: 'a', trackId: 'tv' }, { id: 'b', trackId: 'tv' }, { id: 'c', trackId: 'ta' }]))).toBe(2);
    expect(countScenes(tl([]))).toBe(0);
    expect(countScenes(undefined)).toBe(0);
  });
});

describe('sourceOrientation', () => {
  const original = { id: 'row', settings: { source: 'cinegen', cinegenProjectId: 'proj-1', timelineId: 'tl-1' } } as Parameters<typeof sourceOrientation>[0];

  it('reads the source timeline\'s shape without loading the project into the workspace (no cloud revision or state change)', async () => {
    projects.peekAvailableProject.mockResolvedValue({ timelines: [{ id: 'tl-1', aspect: '9:16' }, { id: 'tl-2', aspect: '16:9' }] });
    expect(await sourceOrientation(original)).toBe('portrait');
    expect(projects.peekAvailableProject).toHaveBeenCalledWith('proj-1', true);
    expect(projects.loadAvailableProject).not.toHaveBeenCalled();
  });

  it('is undefined when the timeline has no readable shape', async () => {
    projects.peekAvailableProject.mockResolvedValue({ timelines: [{ id: 'tl-1' }] });
    expect(await sourceOrientation(original)).toBeUndefined();
  });
});
