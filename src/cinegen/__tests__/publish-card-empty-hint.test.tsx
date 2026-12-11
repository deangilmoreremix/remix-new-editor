// [remix] Publish card: the "nothing to play yet" note shows for a project with no timeline too, not only an empty one.
import { describe, it, expect, vi } from 'vitest';
import { createRoot } from 'react-dom/client';
import { act } from 'react';

const ws = vi.hoisted(() => ({ timelines: [] as unknown[] }));
vi.mock('@cinegen/components/workspace/workspace-shell', () => ({ useWorkspace: () => ({ state: { overlays: [], assets: [], timelines: ws.timelines, activeTimelineId: 't' }, dispatch: vi.fn() }) }));
vi.mock('@cinegen/lib/leads/qr-end-card', () => ({ createQrEndCard: vi.fn(), mp4WatchLink: () => '' }));

import { PublishCard } from '../components/leads/publish-card';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const pub = { id: 'abcdefgh12', info: null, busy: false, error: '', loaded: true, publish: vi.fn(), setLive: vi.fn(), saveLink: vi.fn(), setDomain: vi.fn(), setPrivacy: vi.fn(), reload: vi.fn(), title: 'Intro', signedIn: true, guest: false };
const hint = (timelines: unknown[]) => {
  ws.timelines = timelines;
  const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host);
  act(() => { root.render(<PublishCard pub={pub as never} leadCount={0} />); });
  const found = !!host.querySelector('[data-testid="publish-empty-hint"]');
  act(() => root.unmount()); host.remove();
  return found;
};

describe('PublishCard empty note', () => {
  it('shows when the project has no timeline at all', () => { expect(hint([])).toBe(true); });
  it('shows when the timeline has no clips', () => { expect(hint([{ id: 't', duration: 0, tracks: [{ id: 'tv', kind: 'video' }], clips: [] }])).toBe(true); });
});
