// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { openVideoPages } = vi.hoisted(() => ({ openVideoPages: vi.fn() }));
vi.mock('../../VideoPagesButton.js', async (orig) => ({ ...(await orig()), openVideoPages }));
import { createStudioVideoPagesButton, localResult } from '../studioVideoPagesButton.js';
import { WORKBENCH_GENERATION_EVENT } from '../../../lib/workbench.js';

describe('createStudioVideoPagesButton (Edit, Upscale, Product Shot, Animate, Photo Studio)', () => {
  beforeEach(() => { openVideoPages.mockClear(); });

  it('opens with the studio result and its output type', async () => {
    const btn = createStudioVideoPagesButton({ studioId: 'animate', getResult: () => 'https://cdn.test/a.mp4', getAsset: () => ({ type: 'video' }) });
    expect(btn.hasAttribute('data-studio-video-pages')).toBe(true);
    btn.click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][0]).toMatchObject({ url: 'https://cdn.test/a.mp4', type: 'video', studio: 'animate' });
  });

  it('with no result yet it falls back to your newest creation', async () => {
    createStudioVideoPagesButton({ studioId: 'edit', getResult: () => '', getAsset: () => ({ type: 'image' }) }).click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][0]).toBeNull();
  });

  it('a free on-device result (a blob: link, never saved to the history) still goes to Video Pages', async () => {
    const blob = 'blob:https://smartvid.app/768ba66b-62f5-4f3e-9a52-0c1f5d3a1111';
    createStudioVideoPagesButton({ studioId: 'edit', getResult: () => blob, getAsset: () => ({ type: 'image' }) }).click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][0]).toMatchObject({ url: blob, type: 'image', studio: 'edit' });
  });

  it('localResult only accepts blob: links (an https link goes the normal way, anything else is dropped)', () => {
    expect(localResult({ url: 'blob:https://x/1', type: 'video' })).toMatchObject({ type: 'video' });
    expect(localResult({ url: 'blob:https://x/1' })).toMatchObject({ type: 'image' });
    expect(localResult({ url: 'https://cdn.test/a.png' })).toBeNull();
    expect(localResult({ url: 'data:image/png;base64,AAAA' })).toBeNull();
    expect(localResult(null)).toBeNull();
  });

  it('a studio that does not know its result still opens with what it just saved', async () => {
    window.dispatchEvent(new CustomEvent(WORKBENCH_GENERATION_EVENT, { detail: { entry: { type: 'video', url: 'https://cdn.test/new.mp4', studio: 'lipsync', prompt: 'Hi' } } }));
    createStudioVideoPagesButton({ studioId: 'lipsync' }).click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][0]).toMatchObject({ url: 'https://cdn.test/new.mp4', type: 'video' });
  });

  it('passes the studio extra picker options (Outreach sends its contacts) and waits for them', async () => {
    const customers = [{ id: 'c1', tokens: { firstname: 'Ana' } }];
    createStudioVideoPagesButton({ studioId: 'outreach', getResult: () => 'https://cdn.test/campaign.mp4', getAsset: () => ({ type: 'video' }), getExtra: async () => ({ customers }) }).click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][0]).toMatchObject({ url: 'https://cdn.test/campaign.mp4', studio: 'outreach' });
    expect(openVideoPages.mock.calls[0][1]).toEqual({ customers });
  });

  it('a failing getExtra never stops the window from opening', async () => {
    createStudioVideoPagesButton({ studioId: 'outreach', getResult: () => 'https://cdn.test/campaign.mp4', getAsset: () => ({ type: 'video' }), getExtra: () => { throw new Error('boom'); } }).click();
    await vi.waitFor(() => expect(openVideoPages).toHaveBeenCalled());
    expect(openVideoPages.mock.calls[0][1]).toEqual({});
  });
});
