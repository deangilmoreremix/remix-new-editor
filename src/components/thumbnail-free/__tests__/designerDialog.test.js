import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanContext, openThumbnailDesigner } from '../designerDialog.js';
import { rememberThumbProject, thumbProjectFor } from '../thumbProjects.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
afterEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });

function fakeMount() {
  const calls = { opts: null, unmounted: 0 };
  const mount = vi.fn(async (_host, opts) => { calls.opts = opts; return { unmount: () => { calls.unmounted += 1; } }; });
  return { mount, calls };
}

describe('cleanContext', () => {
  it('keeps https links and short text only', () => {
    const c = cleanContext({ source: 'video-pages', videoUrl: 'http://x/v.mp4', backgroundImageUrl: 'https://x/bg.png', headline: '  A   video\nfor  you ', aspectRatio: 'wide' });
    expect(c.videoUrl).toBe('');
    expect(c.backgroundImageUrl).toBe('https://x/bg.png');
    expect(c.headline).toBe('A video for you');
    expect(c.aspectRatio).toBe('16:9');
  });
});

describe('openThumbnailDesigner', () => {
  it('opens a dialog, saves the exported picture and returns its https address and design', async () => {
    const { mount, calls } = fakeMount();
    const upload = vi.fn(async () => ({ url: 'https://cdn.example/thumb.png' }));
    const p = openThumbnailDesigner({ source: 'video-pages', headline: 'Hi Priya' }, { mount, upload });
    await tick();
    expect(document.querySelector('[data-thumbnail-designer-dialog]')).toBeTruthy();
    expect(calls.opts.headline).toBe('Hi Priya');
    const file = new File(['x'], 't.png', { type: 'image/png' });
    await calls.opts.onDone({ file, type: 'image/png', width: 1280, height: 720, project: { layers: [] } });
    const r = await p;
    expect(upload).toHaveBeenCalledWith(file);
    expect(r).toEqual({ url: 'https://cdn.example/thumb.png', type: 'image/png', width: 1280, height: 720, project: { layers: [] } });
    expect(document.querySelector('[data-thumbnail-designer-dialog]')).toBeNull();
    expect(calls.unmounted).toBe(1);
    expect(document.body.style.overflow).toBe('');
  });

  it('stays open with a message when the picture cannot be saved, so nothing is lost', async () => {
    const { mount, calls } = fakeMount();
    const upload = vi.fn(async () => { throw new Error('Sign in to save.'); });
    const p = openThumbnailDesigner({}, { mount, upload });
    await tick();
    await calls.opts.onDone({ file: new File(['x'], 't.png'), type: 'image/png', width: 1, height: 1, project: {} });
    expect(document.querySelector('[data-designer-status]').textContent).toBe('Sign in to save.');
    expect(document.querySelector('[data-thumbnail-designer-dialog]')).toBeTruthy();
    document.querySelector('[data-designer-close]').click();
    expect(await p).toBeNull();
  });

  it('refuses a saved address that is not https', async () => {
    const { mount, calls } = fakeMount();
    const p = openThumbnailDesigner({}, { mount, upload: async () => ({ url: 'blob:abc' }) });
    await tick();
    await calls.opts.onDone({ file: new File(['x'], 't.png'), type: 'image/png', width: 1, height: 1, project: {} });
    expect(document.querySelector('[data-designer-status]').textContent).toMatch(/could not be saved/);
    document.querySelector('[data-designer-close]').click();
    await p;
  });

  it('closes on Escape and opens only one designer at a time', async () => {
    const { mount } = fakeMount();
    const a = openThumbnailDesigner({}, { mount, upload: vi.fn() });
    const b = openThumbnailDesigner({}, { mount, upload: vi.fn() });
    expect(b).toBe(a);
    await tick();
    expect(document.querySelectorAll('[data-thumbnail-designer-dialog]')).toHaveLength(1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(await a).toBeNull();
    expect(document.querySelector('[data-thumbnail-designer-dialog]')).toBeNull();
  });

  it('shows a clear message when the designer fails to load', async () => {
    const p = openThumbnailDesigner({}, { mount: async () => { throw new Error('chunk failed'); }, upload: vi.fn() });
    await tick();
    expect(document.querySelector('[data-designer-status]').textContent).toMatch(/could not open \(chunk failed\)/);
    document.querySelector('[data-designer-close]').click();
    await p;
  });
});

describe('thumbProjects', () => {
  it('remembers the editable design by its saved address', () => {
    const store = new Map();
    const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
    expect(rememberThumbProject('https://x/a.png', { layers: [1] }, storage)).toBe(true);
    expect(thumbProjectFor('https://x/a.png', storage)).toEqual({ layers: [1] });
    expect(thumbProjectFor('https://x/other.png', storage)).toBeNull();
    expect(rememberThumbProject('blob:nope', { layers: [] }, storage)).toBe(false);
    for (let i = 0; i < 20; i += 1) rememberThumbProject(`https://x/${i}.png`, { i }, storage);
    expect(JSON.parse(store.get('smartvideo-thumb-projects-v1'))).toHaveLength(12);
  });
});
