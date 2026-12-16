// @vitest-environment jsdom
// Create follow-up in the CineGen Analytics tab opens the clip chooser first; its choice reaches openCinegenFollowup.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const { open, hooks } = vi.hoisted(() => ({ open: vi.fn(async () => ({ id: 'x' })), hooks: { openFollowup: null as null | ((a: unknown) => Promise<unknown>) } }));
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
  cinegenSource: (o: { settings?: { cinegenProjectId?: string; timelineId?: string } }) => (o.settings?.cinegenProjectId ? { cinegenProjectId: o.settings.cinegenProjectId, timelineId: o.settings.timelineId ?? 'tl-1' } : null),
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
    fireEvent.click(screen.getByTestId('followup-clips-create'));
    await done;
    expect(open).toHaveBeenCalledWith(expect.objectContaining({ clipIds: expect.any(Array) }));
    const ids = (open.mock.calls[0] as unknown as [{ clipIds: string[] }])[0].clipIds;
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
    await hooks.openFollowup!({ client: {}, original: { id: 'row', settings: { interestMap: [] } }, followup: { interest: 'Pricing', interestType: 'pricing' } });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(screen.queryByTestId('followup-clip-chooser')).not.toBeInTheDocument();
    expect((open.mock.calls[0] as unknown as [Record<string, unknown>])[0]).not.toHaveProperty('clipIds');
  });
});
