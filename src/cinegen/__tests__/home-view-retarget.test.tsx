// @vitest-environment jsdom
// A studio's Retarget button sends people to the Timeline page with a project to open. The page must land on the
// "Published & analytics" view (where that project's Retarget view is opened), not on "All projects".
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

vi.mock('@cinegen/lib/cloud/projects', () => ({
  createAvailableProject: vi.fn(), deleteAvailableProject: vi.fn(), listAvailableProjects: vi.fn().mockResolvedValue([]),
}));
vi.mock('@cinegen/components/overview/published-overview', () => ({ PublishedOverview: () => <div data-testid="published-overview" /> }));
vi.mock('../components/home/project-card', () => ({ ProjectCard: () => null }));

import { HomeView } from '@cinegen/components/home/home-view';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, String(v)); }, removeItem: (k: string) => { store.delete(k); } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe('Home view opened from a studio\'s Retarget button', () => {
  it('shows Published & analytics when a studio left a project to open', () => {
    store.set('remix_open_retarget_project', 'row-uuid');
    render(<HomeView onOpenProject={() => {}} />);
    expect(screen.getByTestId('published-overview')).toBeInTheDocument();
    expect(screen.getByTestId('home-view-videos')).toHaveAttribute('aria-selected', 'true');
  });
  it('still opens on All projects when nothing asked for the overview', () => {
    render(<HomeView onOpenProject={() => {}} />);
    expect(screen.queryByTestId('published-overview')).toBeNull();
    expect(screen.getByTestId('home-view-videos')).toHaveAttribute('aria-selected', 'false');
  });
});
