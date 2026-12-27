// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const opened = vi.hoisted(() => ({ calls: [] }));
vi.mock('../personalizeDemo.js', () => ({ personalizeDemoAsset: vi.fn(async (asset, opts) => { opened.calls.push({ asset, opts }); }) }));
vi.mock('../../../data/minimaxH3Demos.js', () => ({
  getDemoBySlug: (slug) => ({ slug, title: 'Demo', videoSrc: '/v.mp4', posterSrc: '/p.webp', duration: 10, aspectRatio: '16:9' }),
}));

const { openPreviewAndApprove } = await import('../personalizeHandoff.js');
const { buildPracticeInput } = await import('../../../features/personalization/practice/practiceInput.js');

const frame = () => { const f = document.createElement('div'); f.dataset.demoSlug = 'demo-1'; document.body.appendChild(f); return f; };
const state = { inputs: { firstName: 'Dana', company: 'Globex' }, website: '', brand: { accent: '#12ab34' } };

describe('hand-off from the practice studio', () => {
  beforeEach(() => { opened.calls.length = 0; document.body.innerHTML = ''; });

  it('passes the studio\'s settings to the modal opener with the typed details', async () => {
    const clip = { videoUrl: '/v.mp4', title: 'Demo', width: 1920, height: 1080, duration: 10 };
    const { settings } = buildPracticeInput(clip, state, { headline: 'Big news', trimStart: 2, length: 4, rate: 2, look: 'none' });
    expect(await openPreviewAndApprove(frame(), state, null, { previewSettings: settings })).toBe(true);
    const { opts } = opened.calls[0];
    expect(opts.initialPreviewSettings).toBe(settings);
    expect(opts.initialPreviewSettings.videoTrimStart).toBe(2);
    expect(opts.initialPreviewSettings.videoRate).toBe(2);
    expect(opts.initialPreviewSettings.layers.find((l) => l.kind === 'headline').text).toBe('Big news');
    expect(opts).toMatchObject({ initialGuidedStep: 4, initialClient: { name: 'Dana', businessName: 'Globex' } });
  });

  it('with no studio state, hands over no preview settings at all (rail path unchanged)', async () => {
    expect(await openPreviewAndApprove(frame(), state, null)).toBe(true);
    const { opts } = opened.calls[0];
    expect('initialPreviewSettings' in opts).toBe(false);
    expect(Object.keys(opts).sort()).toEqual(['access', 'initialAssets', 'initialClient', 'initialGuidedStep', 'source', 'trigger']);
    expect(opts).toMatchObject({ initialGuidedStep: 4, access: 'anonymous', initialClient: { name: 'Dana' } });
  });
  it('never opens the modal when the studio was closed while the hand-off was pending', async () => {
    const clip = { videoUrl: '/v.mp4', title: 'Demo', width: 1920, height: 1080, duration: 10 };
    const { settings } = buildPracticeInput(clip, state, { headline: 'Hi' });
    let closed = false;
    const studio = { previewSettings: settings, isCancelled: () => closed };
    const pending = openPreviewAndApprove(frame(), state, null, studio);
    closed = true;
    expect(await pending).toBe(false);
    expect(opened.calls).toHaveLength(0);
  });
});
