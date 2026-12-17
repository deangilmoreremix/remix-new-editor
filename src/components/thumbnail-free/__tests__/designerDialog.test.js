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
    expect(r).toEqual({ url: 'https://cdn.example/thumb.png', type: 'image/png', width: 1280, height: 720, project: { layers: [] }, context: { pageId: '', field: '', contactId: '' } });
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

describe('the animated cover (want: gif)', () => {
  it('offers a GIF hand-over only when asked, and echoes where the result belongs', async () => {
    const plain = fakeMount();
    const p1 = openThumbnailDesigner({}, { mount: plain.mount, upload: async () => ({ url: 'https://cdn.example/a.png' }) });
    await tick();
    expect(plain.calls.opts.onGifDone).toBeUndefined();
    document.querySelector('[data-designer-close]').click();
    await p1;

    const { mount, calls } = fakeMount();
    const upload = vi.fn(async (f) => ({ url: `https://cdn.example/${f.name}` }));
    const p = openThumbnailDesigner({ want: 'gif', pageId: 'page-1', field: 'viewerCover', contactId: 'c 9' }, { mount, upload });
    await tick();
    expect(typeof calls.opts.onGifDone).toBe('function');
    await calls.opts.onGifDone({ gif: new Blob(['GIF89a'], { type: 'image/gif' }), still: new Blob(['jpg'], { type: 'image/jpeg' }), width: 600, height: 338, project: { layers: [] } });
    const r = await p;
    expect(upload).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls[0][0].type).toBe('image/gif');
    expect(upload.mock.calls[1][0].type).toBe('image/jpeg');
    expect(r.gif).toBe(true);
    expect(r.url).toMatch(/^https:\/\/cdn\.example\/cover-\d+\.gif$/);
    expect(r.stillUrl).toMatch(/\.jpg$/);
    expect(r.context).toEqual({ pageId: 'page-1', field: 'viewerCover', contactId: 'c9' });
  });

  it('keeps the GIF when only the still fails to save, and stays open when the GIF cannot be saved', async () => {
    const a = fakeMount();
    const upA = vi.fn(async (f) => { if (f.type === 'image/jpeg') throw new Error('nope'); return { url: 'https://cdn.example/x.gif' }; });
    const pA = openThumbnailDesigner({ want: 'gif' }, { mount: a.mount, upload: upA });
    await tick();
    await a.calls.opts.onGifDone({ gif: new Blob(['g']), still: new Blob(['j']), width: 1, height: 1, project: {} });
    const rA = await pA;
    expect(rA.url).toBe('https://cdn.example/x.gif');
    expect(rA.stillUrl).toBe('');

    const b = fakeMount();
    const pB = openThumbnailDesigner({ want: 'gif' }, { mount: b.mount, upload: async () => { throw new Error('Sign in to save.'); } });
    await tick();
    await b.calls.opts.onGifDone({ gif: new Blob(['g']), still: new Blob(['j']), width: 1, height: 1, project: {} });
    expect(document.querySelector('[data-designer-status]').textContent).toBe('Sign in to save.');
    document.querySelector('[data-designer-close]').click();
    expect(await pB).toBeNull();
  });
});
