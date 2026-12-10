// @vitest-environment jsdom
// The header's Retarget button on a video that cannot open Retarget yet (not published, or no account): the Analytics tab
// must say why, instead of looking like nothing happened.
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const { pubState } = vi.hoisted(() => ({ pubState: { current: {} as Record<string, unknown> } }));

vi.mock('@cinegen/components/workspace/workspace-shell', () => ({
  useWorkspace: () => ({ state: { timelines: [{ id: 'tl-1' }], activeTimelineId: 'tl-1', assets: [], overlays: [] }, projectId: 'proj-1', dispatch: () => {} }),
}));
vi.mock('@cinegen/components/leads/use-publish', () => ({
  usePublished: () => pubState.current,
  getClient: async () => ({}),
}));
vi.mock('@cinegen/components/overview/published-overview', () => ({ PublishedOverview: () => null }));
vi.mock('@cinegen/components/analytics/sample-analytics', () => ({ SampleAnalytics: () => null }));
vi.mock('@cinegen/components/analytics/account-alerts', () => ({ AccountAlerts: () => null }));
vi.mock('@cinegen/components/analytics/demo-videos', () => ({ DemoVideos: () => null, DemoRestore: () => null, useDemosHidden: () => [false] }));
vi.mock('@cinegen/lib/leads/publish-state', () => ({ buildPublishState: () => ({}) }));
vi.mock('@cinegen/lib/leads/thumbnail', () => ({ captureRowThumbnail: async () => undefined }));
vi.mock('@cinegen/lib/leads/followup-project', () => ({ openCinegenFollowup: async () => ({ id: 'x' }) }));
vi.mock('@cinegen/lib/leads/project-link', () => ({
  linkedProjectId: async () => 'row-1', rowName: async () => 'My video', ensureProjectRow: async () => undefined, linkVideoToProject: async () => undefined,
}));
vi.mock('../../lib/editor/projectLibrary/projectTabs.js', () => ({ audienceTab: () => () => undefined, retargetTab: () => () => undefined, notificationsTab: () => () => undefined }));
vi.mock('../../lib/editor/projectLibrary/analytics/mountAnalyticsTab.jsx', () => ({ mountAnalyticsTab: () => () => undefined }));

import { AnalyticsTab } from '@cinegen/components/analytics/analytics-tab';
import { requestRetarget } from '@cinegen/lib/leads/open-retarget';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Retarget requested when it cannot open yet', () => {
  it('unpublished video: explains Retarget needs a published video', () => {
    pubState.current = { signedIn: true, guest: false, loaded: true, info: null, id: null, title: 'My video' };
    requestRetarget();
    render(<AnalyticsTab />);
    expect(screen.getByTestId('retarget-needs-publish')).toHaveTextContent(/needs a published video/);
  });

  it('signed out: explains Retarget needs an account', () => {
    pubState.current = { signedIn: false, guest: false, loaded: true, info: null, id: null, title: 'My video' };
    requestRetarget();
    render(<AnalyticsTab />);
    expect(screen.getByTestId('retarget-needs-publish')).toHaveTextContent(/needs an account/);
  });

  it('a link failure on a published video is not reported as "publish first"', () => {
    pubState.current = { signedIn: true, guest: false, loaded: true, info: { published: true }, id: 'vid-1', title: 'My video' };
    requestRetarget();
    render(<AnalyticsTab />);
    expect(screen.queryByTestId('retarget-needs-publish')).not.toBeInTheDocument();
  });

  it('opening Analytics without pressing Retarget shows no such note', () => {
    pubState.current = { signedIn: true, guest: false, loaded: true, info: null, id: null, title: 'My video' };
    render(<AnalyticsTab />);
    expect(screen.queryByTestId('retarget-needs-publish')).not.toBeInTheDocument();
  });
});
