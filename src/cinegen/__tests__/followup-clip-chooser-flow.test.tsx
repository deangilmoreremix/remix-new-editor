// @vitest-environment jsdom
// Create follow-up in the CineGen Analytics tab opens the clip chooser first; its choice reaches openCinegenFollowup.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';

const { open, orient, hooks } = vi.hoisted(() => ({ open: vi.fn(async () => ({ id: 'x' })), orient: vi.fn(async (): Promise<string | undefined> => 'landscape'), hooks: { openFollowup: null as null | ((a: unknown) => Promise<unknown>) } }));
vi.mock('@cinegen/components/workspace/workspace-shell', () => ({
  useWorkspace: () => ({ state: { timelines: [{ id: 'tl-1', aspect: '16:9' }], activeTimelineId: 'tl-1', assets: [], overlays: [] }, projectId: 'proj-1', dispatch: () => {} }),
}));
vi.mock('@cinegen/components/leads/use-publish', () => ({
  usePublished: () => ({ signedIn: true, loaded: true, info: { published: true }, id: 'vid-1', title: 'My video' }),
  getClient: async () => ({}),
}));
vi.mock('@cinegen/components/overview/published-overview', () => ({ PublishedOverview: () => null }));
vi.mock('@cinegen/lib/leads/publish-state', () => ({ buildPublishState: () => ({}) }));
vi.mock('@cinegen/lib/leads/thumbnail', () => ({ captureRowThumbnail: async () => undefined }));
vi.mock('@cinegen/lib/leads/followup-project', () => ({
  openCinegenFollowup: open,
  sourceOrientation: orient,
  cinegenSource: (o: { settings?: { cinegenProjectId?: string; timelineId?: string } }) => (o.settings?.cinegenProjectId && o.settings?.timelineId ? { cinegenProjectId: o.settings.cinegenProjectId, timelineId: o.settings.timelineId } : null),
}));
vi.mock('@cinegen/lib/leads/project-link', () => ({
  linkedProjectId: async () => 'row-1', rowName: async () => 'My video', ensureProjectRow: async () => undefined, linkVideoToProject: async () => undefined,
}));
vi.mock('../../lib/editor/projectLibrary/projectTabs.js', () => ({
  audienceTab: () => () => undefined, notificationsTab: () => () => undefined,
  retargetTab: (deps: { openFollowup: (a: unknown) => Promise<unknown> }) => (panel: HTMLElement) => { hooks.openFollowup = deps.openFollowup; panel.textContent = 'RETARGET VIEW'; },
}));
vi.mock('../../lib/editor/projectLibrary/analytics/mountAnalyticsTab.jsx', () => ({ mountAnalyticsTab: (panel: HTMLElement) => { panel.textContent = 'ANALYTICS VIEW'; return () => undefined; } }));

import { AnalyticsTab } from '@cinegen/components/analytics/analytics-tab';

const store = new Map<string, string>([['remix_open_projects', 'retarget']]);
const original = { id: 'row', settings: { interestMap: [], cinegenProjectId: 'proj-1', timelineId: 'tl-1' } };
const start = async () => {
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } });
  render(<AnalyticsTab />);
  await screen.findByText('RETARGET VIEW');
};
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); store.set('remix_open_projects', 'retarget'); });

describe('Create follow-up opens the clip chooser in the Analytics tab', () => {
  it('Create sends the chosen clip ids on to openCinegenFollowup', async () => {
    await start();
    const done = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    expect(await screen.findByTestId('followup-clip-chooser')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
    const shown = within(screen.getByTestId('followup-picks')).getAllByRole('listitem').map((li) => li.getAttribute('data-testid')!.replace('followup-pick-', ''));
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    await done;
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ clipIds: expect.any(Array) }));
    const ids = (open.mock.calls[0] as unknown as [{ clipIds: string[] }])[0].clipIds;
    expect(ids).toEqual(shown);
    expect(ids.length).toBeGreaterThanOrEqual(1);
    expect(ids.length).toBeLessThanOrEqual(3);
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
  });

  it('Use my own footage sends an empty list; Cancel rejects as cancelled and creates nothing', async () => {
    await start();
    const own = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    fireEvent.click(await screen.findByTestId('followup-own-footage'));
    await own;
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ clipIds: [] }));
    open.mockClear();
    const cancelled = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    fireEvent.click(await screen.findByTestId('followup-clips-cancel'));
    await expect(cancelled).rejects.toMatchObject({ cancelled: true });
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
  });

  it('a second open rejects the first as cancelled and shows the new brief\'s picks', async () => {
    await start();
    const first = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    const firstFailed = expect(first).rejects.toMatchObject({ cancelled: true });
    await screen.findByTestId('followup-clip-chooser');
    const picksOf = () => within(screen.getByTestId('followup-picks')).getAllByRole('listitem').map((li) => li.getAttribute('data-testid'));
    const firstPicks = picksOf();
    fireEvent.click(within(screen.getByTestId('followup-picks')).getAllByRole('button', { name: /^Remove / })[0]); // change the first brief's picks
    const edited = picksOf();
    expect(edited).not.toEqual(firstPicks);
    const second = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    await firstFailed;
    await waitFor(() => expect(picksOf()).toEqual(firstPicks)); // fresh chooser: the earlier edit is not inherited
    expect(screen.getAllByTestId('followup-clip-chooser')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    await second;
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('skips the chooser and creates as before when the library has nothing for the interest', async () => {
    await start();
    await hooks.openFollowup!({ client: {}, original, followup: { interest: 'Zqxvw' } });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
    expect((open.mock.calls[0] as unknown as [Record<string, unknown>])[0]).not.toHaveProperty('clipIds');
  });

  it('does not offer clips for a video that was not made in the CineGen editor; it fails at once as before', async () => {
    await start();
    open.mockRejectedValueOnce(new Error('not made in the CineGen editor'));
    const unsupported = { id: 'row', settings: { interestMap: [], cinegenProjectId: 'proj-1' } }; // project id but no timeline id
    await expect(hooks.openFollowup!({ client: {}, original: unsupported, followup: { interest: 'Pricing', interestType: 'pricing' } })).rejects.toThrow('not made in the CineGen editor');
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
    expect((open.mock.calls[0] as unknown as [Record<string, unknown>])[0]).not.toHaveProperty('clipIds');
  });

  it('ranks for the source timeline\'s shape, not the open timeline\'s', async () => {
    orient.mockResolvedValueOnce('portrait'); // the follow-up is copied from a portrait timeline while a 16:9 one is open
    await start();
    const done = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    expect(await screen.findByTestId('followup-clip-chooser')).toBeInTheDocument();
    expect(orient).toHaveBeenCalledWith(original);
    fireEvent.click(screen.getByTestId('followup-clips-cancel'));
    await expect(done).rejects.toMatchObject({ cancelled: true });
  });

  it('falls back to the open timeline\'s shape when the source cannot be read, and still offers the clips', async () => {
    orient.mockRejectedValueOnce(new Error('offline'));
    await start();
    const done = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    expect(await screen.findByTestId('followup-clip-chooser')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('followup-clips-cancel'));
    await expect(done).rejects.toMatchObject({ cancelled: true });
  });

  it('an older click whose source lookup finishes last does not replace the newer chooser', async () => {
    let releaseFirst: (v: string) => void = () => {};
    orient.mockImplementationOnce(() => new Promise<string>((r) => { releaseFirst = r; }));
    await start();
    const first = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    const firstFailed = expect(first).rejects.toMatchObject({ cancelled: true });
    const second = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Free quote', interestType: 'offer' } });
    expect(await screen.findByTestId('followup-clip-chooser')).toBeInTheDocument();
    await firstFailed; // the older request is cancelled as soon as the newer click arrives, before its lookup answers
    releaseFirst('landscape'); // a late answer then changes nothing
    expect(screen.getAllByTestId('followup-clip-chooser')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    await second;
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ followup: expect.objectContaining({ interest: 'Free quote' }) }));
  });

  it('a lookup still pending when the tab closes is cancelled at once, and opens no chooser or creation after it answers', async () => {
    let release: (v: string) => void = () => {};
    orient.mockImplementationOnce(() => new Promise<string>((r) => { release = r; }));
    await start();
    const pending = hooks.openFollowup!({ client: {}, original, followup: { interest: 'Pricing', interestType: 'pricing' } });
    const failed = expect(pending).rejects.toMatchObject({ cancelled: true });
    cleanup(); // the owner switched tabs: the Analytics tab unmounts
    await failed; // rejected at once, while the lookup is still pending
    release('landscape'); // a late answer then changes nothing
    expect(open).not.toHaveBeenCalled();
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
  });
});
