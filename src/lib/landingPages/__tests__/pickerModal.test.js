// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../supabase.js', () => ({ supabase: {}, primeSupabaseIdentity: vi.fn(async () => {}), getClerkUserId: () => 'u1' }));
vi.mock('../../uploadService.js', () => ({ uploadFileToSupabase: vi.fn() }));
vi.mock('../../brandStore.js', () => ({ listBrands: () => [] }));
vi.mock('../../loading.js', () => ({ showToast: vi.fn() }));
const mountPage = vi.hoisted(() => vi.fn(() => ({ destroy: vi.fn() })));
vi.mock('../editor/mount.jsx', () => ({ mountEditablePage: mountPage, mountPageEditor: vi.fn(() => ({ destroy() {} })) }));
import { openLandingPagePicker, filterTemplates, toPickerVideo, CHIPS, CUSTOMER_LOAD_LIMIT_MS } from '../pickerModal.js';
import { TEMPLATES } from '../templates.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const VIDEO = { url: 'https://cdn.test/a.mp4', title: 'Hello', studio: 'video' };

describe('toPickerVideo', () => {
  it('accepts https and blob videos, drops everything else', () => {
    expect(toPickerVideo(VIDEO)).toMatchObject({ url: VIDEO.url, title: 'Hello', source: { studio: 'video' } });
    expect(toPickerVideo({ url: 'blob:abc' }).permanent).toBe(false);
    expect(toPickerVideo({ url: 'http://x/a.mp4' })).toBeNull();
    expect(toPickerVideo({ url: 'javascript:alert(1)' })).toBeNull();
    expect(toPickerVideo(null)).toBeNull();
  });
  it('keeps a poster only when it is a different https url', () => {
    expect(toPickerVideo({ ...VIDEO, thumbnail_url: 'https://cdn.test/p.jpg' }).posterUrl).toBe('https://cdn.test/p.jpg');
    expect(toPickerVideo({ ...VIDEO, thumbnail_url: VIDEO.url }).posterUrl).toBeNull();
  });
});

describe('filterTemplates / chips', () => {
  const all = TEMPLATES.filter((t) => t.editable);
  it('searches name and description', () => {
    const r = filterTemplates(all, { q: 'spa' });
    expect(r.length).toBeGreaterThan(0);
    expect(r.length).toBeLessThan(all.length);
  });
  it('every design is in at least one category chip', () => {
    const seen = new Set();
    CHIPS.filter((c) => c.id !== 'all').forEach((c) => filterTemplates(all, { chip: c.id }).forEach((t) => seen.add(t.id)));
    expect(all.filter((t) => !seen.has(t.id)).map((t) => t.id)).toEqual([]);
  });
});

describe('openLandingPagePicker', () => {
  beforeEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });
  const grid = () => document.querySelector('[data-design-grid]');

  it('draws a live page preview for every design card and removes them on close', async () => {
    mountPage.mockClear();
    const p = openLandingPagePicker({ video: VIDEO, deps: { mountEditablePage: mountPage } });
    const n = TEMPLATES.filter((t) => t.editable).length;
    await vi.waitFor(() => expect(mountPage).toHaveBeenCalledTimes(n));
    expect(mountPage.mock.calls[0][1].preview).toBe(true);
    const handles = mountPage.mock.results.map((r) => r.value.destroy);
    p.close();
    handles.forEach((d) => expect(d).toHaveBeenCalled());
  });

  it('shows every design, locks scroll and restores it on close', () => {
    const onClose = vi.fn();
    const p = openLandingPagePicker({ video: VIDEO, onClose });
    expect(grid().querySelectorAll('button').length).toBe(TEMPLATES.filter((t) => t.editable).length);
    expect(document.body.style.overflow).toBe('hidden');
    p.close();
    expect(document.querySelector('[data-landing-picker]')).toBeNull();
    expect(document.body.style.overflow).toBe('');
    expect(onClose).toHaveBeenCalledTimes(1);
    p.close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('stacks at 2000 by default, and above a full-screen caller (the Template Generator, 9999) when given a higher zIndex', () => {
    let p = openLandingPagePicker({ video: VIDEO });
    expect(document.querySelector('[data-landing-picker]').style.zIndex).toBe('2000');
    p.close();
    p = openLandingPagePicker({ video: VIDEO, zIndex: 10050 });
    expect(document.querySelector('[data-landing-picker]').style.zIndex).toBe('10050');
    p.close();
  });

  it('click a design -> editor with the video; save creates the page and returns the link', async () => {
    const mountPageEditor = vi.fn(() => ({ destroy: vi.fn() }));
    const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'abcd123456', config: { template: o.template }, video_url: v.url }));
    const updatePage = vi.fn(async (_c, id) => ({ id, published: false, config: {} }));
    const onPick = vi.fn();
    openLandingPagePicker({ video: VIDEO, onPick, deps: { mountPageEditor, createPageFromVideo, updatePage } });
    const first = grid().querySelector('button');
    first.click();
    await tick();
    expect(mountPageEditor).toHaveBeenCalledTimes(1);
    expect(mountPageEditor.mock.calls[0][1].page.video_url).toBe(VIDEO.url);
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page');
    save.click();
    await tick(); await tick();
    expect(createPageFromVideo.mock.calls[0][1].url).toBe(VIDEO.url);
    expect(createPageFromVideo.mock.calls[0][2].template).toBe(first.dataset.template);
    expect(onPick).toHaveBeenCalledWith(expect.objectContaining({ id: 'abcd123456', published: false, url: expect.stringContaining('/p/abcd123456') }));
    expect(document.body.textContent).toContain('Saved to Video Pages');
  });

  it('shows the error and keeps the editor when saving fails', async () => {
    const createPageFromVideo = vi.fn(async () => { throw new Error('Upload failed. Sign in and try again.'); });
    openLandingPagePicker({ video: VIDEO, deps: { mountPageEditor: () => ({ destroy() {} }), createPageFromVideo } });
    grid().querySelector('button').click();
    await tick();
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page').click();
    await tick(); await tick();
    expect(document.body.textContent).toContain('Upload failed');
    expect([...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page').disabled).toBe(false);
  });

  describe("the editor's own Publish button", () => {
    const setup = (opts = {}) => {
      let editorOpts;
      const mountPageEditor = vi.fn((_h, o) => { editorOpts = o; return { destroy: vi.fn() }; });
      const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }));
      const updatePage = vi.fn(async (_c, id, patch) => ({ id, published: !!patch.published, config: patch.config ?? { editor: {} } }));
      openLandingPagePicker({ video: opts.video, deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage } });
      return { createPageFromVideo, updatePage, editor: () => editorOpts };
    };

    it('with no video chosen, says so instead of doing nothing', async () => {
      const { createPageFromVideo, updatePage, editor } = setup();
      grid().querySelector('button').click();
      await tick(); await tick();
      editor().onPublish();
      await tick();
      expect(document.body.textContent).toContain('Choose a video first');
      expect(createPageFromVideo).not.toHaveBeenCalled();
      expect(updatePage).not.toHaveBeenCalled();
    });

    it('with a video, saves the page and then publishes it', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { createPageFromVideo, updatePage, editor } = setup({ video: VIDEO });
      grid().querySelector('button').click();
      await tick();
      editor().onPublish();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(createPageFromVideo).toHaveBeenCalledTimes(1);
      expect(updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(true);
      expect(document.body.textContent).toContain('and published');
    });

    it('keeps the page as a draft when the sample-content warning is declined', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      const { updatePage, editor } = setup({ video: VIDEO });
      grid().querySelector('button').click();
      await tick();
      editor().onPublish();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(window.confirm).toHaveBeenCalled();
      expect(updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(false);
      expect(document.body.textContent).toContain('as a draft');
    });

    it('cannot go back and pick another design while a save is running, so the page keeps its own design and warning', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      let release; const gate = new Promise((r) => { release = r; });
      let editorOpts;
      const mountPageEditor = vi.fn((_h, o) => { editorOpts = o; return { destroy: vi.fn() }; });
      const createPageFromVideo = vi.fn(async (_c, v, o) => { await gate; return { id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }; });
      const updatePage = vi.fn(async (_c, id, patch) => ({ id, published: !!patch.published, config: patch.config ?? { editor: {} } }));
      openLandingPagePicker({ video: VIDEO, deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage } });
      grid().querySelector('button').click(); await tick();
      editorOpts.onPublish(); await tick();                              // saving the first design (held open)
      [...document.querySelectorAll('button')].find((b) => b.textContent === '← All pages').click(); await tick();
      expect(grid()).toBeNull();                                         // still in the editor: going back did nothing
      expect(mountPageEditor).toHaveBeenCalledTimes(1);
      release();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(window.confirm).toHaveBeenCalled();                         // still warned about that design's sample content
      expect(updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(false);
    });
  });

  describe('leaving while a save is running', () => {
    // Holds the first save open, with the editor showing the design's own sample content.
    const holdSave = () => {
      let release; const gate = new Promise((r) => { release = r; });
      let editorOpts;
      const mountPageEditor = vi.fn((_h, o) => { editorOpts = o; return { destroy: vi.fn() }; });
      const createPageFromVideo = vi.fn(async (_c, v, o) => { await gate; return { id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }; });
      const updatePage = vi.fn(async (_c, id, patch) => ({ id, published: !!patch.published, config: patch.config ?? { editor: {} } }));
      const onClose = vi.fn();
      openLandingPagePicker({ video: VIDEO, onClose, deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage } });
      grid().querySelector('button').click();
      return { release, editor: () => editorOpts, createPageFromVideo, updatePage, onClose };
    };
    const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    it('Escape does not close the window mid-save, so the warning and the publish still have somewhere to land', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(true);
      const { release, editor, onClose, updatePage } = holdSave();
      await tick(); editor().onPublish(); await tick();
      esc(); await tick();
      expect(document.querySelector('[data-editor-host]')).not.toBeNull();   // still open
      expect(onClose).not.toHaveBeenCalled();
      release();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(window.confirm).toHaveBeenCalled();
      expect(updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(true);
    });

    it('the close button does nothing mid-save either, and works again afterwards', async () => {
      vi.spyOn(window, 'confirm').mockReturnValue(false);
      const { release, editor, onClose } = holdSave();
      await tick(); editor().onPublish(); await tick();
      document.querySelector('button[aria-label="Close"]').click(); await tick();
      expect(onClose).not.toHaveBeenCalled();
      release();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      document.querySelector('button[aria-label="Close"]').click();
      expect(onClose).toHaveBeenCalled();
    });

    it('Escape still goes back to the designs when nothing is saving, and closes the window from there', async () => {
      const { onClose } = holdSave();
      await tick();
      esc();
      expect(document.querySelector('[data-editor-host]')).toBeNull();       // back at the designs
      expect(grid()).not.toBeNull();
      expect(onClose).not.toHaveBeenCalled();
      esc();
      expect(onClose).toHaveBeenCalledTimes(1);                              // from the designs it closes
    });

    it('Escape, the close button, the backdrop, Done and Open all wait for "Publish and copy link" on the saved screen', async () => {
      const confirm = vi.spyOn(window, 'confirm').mockClear().mockReturnValue(false);   // decline: the page is saved as a draft
      let releasePublish; const publishGate = new Promise((r) => { releasePublish = r; });
      const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }));
      const updatePage = vi.fn(async (_c, id, patch) => { if (patch.published) await publishGate; return { id, published: !!patch.published, config: patch.config ?? { editor: {} } }; });
      let editorOpts; const onClose = vi.fn(); const onPick = vi.fn();
      openLandingPagePicker({ video: VIDEO, onClose, onPick, deps: { loadVideoSources: async () => [], mountPageEditor: (_h, o) => { editorOpts = o; return { destroy() {} }; }, createPageFromVideo, updatePage } });
      grid().querySelector('button').click(); await tick();
      editorOpts.onPublish();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(confirm).toHaveBeenCalled();
      confirm.mockReturnValue(true);                                         // now accept it
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Publish and copy link').click();
      await tick();
      esc(); document.querySelector('button[aria-label="Close"]').click(); await tick();
      const overlay = document.querySelector('[role="dialog"]')?.parentElement;
      overlay?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));  // click on the backdrop
      [...document.querySelectorAll('button')].filter((b) => b.textContent === 'Done' || b.textContent === 'Open in Video Pages').forEach((b) => b.click());
      await tick();
      expect(onClose).not.toHaveBeenCalled();                                // still open while the publish runs
      releasePublish();
      await vi.waitFor(() => expect(onPick).toHaveBeenCalled());
      await vi.waitFor(() => expect([...document.querySelectorAll('button')].some((b) => b.textContent === 'Copy link')).toBe(true));   // the saved screen has redrawn as published
      document.querySelector('button[aria-label="Close"]').click();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('a save that fails does not leave Publish armed: the next plain Save only saves', async () => {
      vi.spyOn(window, 'confirm').mockClear().mockReturnValue(true);
      let editorOpts; let calls = 0;
      const mountPageEditor = vi.fn((_h, o) => { editorOpts = o; return { destroy: vi.fn() }; });
      const createPageFromVideo = vi.fn(async (_c, v, o) => { calls += 1; if (calls === 1) throw new Error('Upload failed'); return { id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }; });
      const updatePage = vi.fn(async (_c, id, patch) => ({ id, published: !!patch.published, config: patch.config ?? { editor: {} } }));
      openLandingPagePicker({ video: VIDEO, deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage } });
      grid().querySelector('button').click(); await tick();
      editorOpts.onPublish();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Upload failed'));
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page').click();
      await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
      expect(window.confirm).not.toHaveBeenCalled();
      expect(updatePage.mock.calls.some((c) => c[2]?.published === true)).toBe(false);
    });
  });

  const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);
  const LIB = [{ key: 'gen:1', url: 'https://cdn.test/made.mp4', posterUrl: null, title: 'Made in Video', duration: 8, source: { kind: 'generation', studio: 'video' }, permanent: false }];

  it('without a usable video the designs still load and open in the editor; a link must be https', async () => {
    openLandingPagePicker({ video: { url: 'http://x/a.mp4' }, deps: { loadVideoSources: async () => [], mountPageEditor: vi.fn(() => ({ destroy() {} })) } });
    expect(grid(), 'designs show even with no video').not.toBeNull();
    expect(document.querySelector('[data-my-pages]'), 'My pages stays reachable').not.toBeNull();
    grid().querySelector('button').click();
    await tick();
    expect(document.querySelector('[data-editor-host]'), 'the editor opens without a video').not.toBeNull();
    expect(btn('Save as my page').disabled).toBe(true);
    btn('Choose a video').click();
    expect(document.body.textContent).toContain('Choose a video first');
    const input = document.querySelector('input[aria-label="Video link"]');
    input.value = 'http://nope/a.mp4';
    btn('Use link').click();
    expect(document.body.textContent).toContain('full https://');
    input.value = 'https://cdn.test/ok.mp4';
    btn('Use link').click();
    expect(document.querySelector('[data-video-chooser]')).toBeNull();
    expect(document.querySelector('[data-editor-host]')).not.toBeNull();
    expect(btn('Save as my page').disabled).toBe(false);
  });

  it('pick a video you already made, then save: that video goes on the page', async () => {
    const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'abcd123456', config: { template: o.template }, video_url: v.url }));
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ deps: { loadVideoSources: async () => LIB, mountPageEditor, createPageFromVideo, updatePage: async (_c, id) => ({ id, published: false }) } });
    grid().querySelector('button').click();
    await tick();
    btn('Choose a video').click();
    await vi.waitFor(() => expect(document.querySelector('[data-video-source="gen:1"]')).not.toBeNull());
    expect(document.body.textContent).toContain('will be copied');
    document.querySelector('[data-video-source="gen:1"]').click();
    await tick();
    expect(mountPageEditor.mock.calls.at(-1)[1].page.video_url).toBe('https://cdn.test/made.mp4');
    btn('Save as my page').click();
    await tick(); await tick();
    expect(createPageFromVideo.mock.calls[0][1]).toMatchObject({ url: 'https://cdn.test/made.mp4', title: 'Made in Video' });
  });

  it('an uploaded file is previewed from the computer and handed to save as a file (it is uploaded then)', async () => {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:local-1');
    const createPageFromVideo = vi.fn(async () => ({ id: 'abcd123456', config: {} }));
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage: async (_c, id) => ({ id }) } });
    const f = new File(['x'], 'My pitch.mp4', { type: 'video/mp4' });
    grid().querySelector('button').click();
    await tick();
    btn('Choose a video').click();
    const input = document.querySelector('input[type="file"]');
    Object.defineProperty(input, 'files', { value: [f] });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(mountPageEditor.mock.calls.at(-1)[1].page.video_url).toBe('blob:local-1');
    btn('Save as my page').click();
    await tick(); await tick();
    expect(createPageFromVideo.mock.calls[0][1].file).toBe(f);
  });

  it('a picture file is accepted from the computer and shows as a picture; an oversize one is refused', async () => {
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:pic-1');
    openLandingPagePicker({ deps: { loadVideoSources: async () => [], mountPageEditor: vi.fn(() => ({ destroy() {} })) } });
    grid().querySelector('button').click();
    await tick();
    btn('Choose a video').click();
    const input = document.querySelector('input[type="file"]');
    expect(input.accept).toContain('image/*');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'Sunset.png', { type: 'image/png' })], configurable: true });
    input.dispatchEvent(new Event('change'));
    await tick();
    expect(document.querySelector('[data-editor-host]')).not.toBeNull();
    expect(toPickerVideo({ url: 'blob:pic-1', type: 'image', title: 'Sunset' }).isPicture).toBe(true);
  });

  it('your studio pictures are listed too and stay pictures (a signed link has no file extension)', async () => {
    const pic = { key: 'gen:2', url: 'https://cdn.test/signed?token=abc', posterUrl: null, title: 'Made in Image', source: { kind: 'generation', studio: 'image' }, permanent: false, isPicture: true };
    expect(toPickerVideo(pic).isPicture).toBe(true);
    openLandingPagePicker({ deps: { loadVideoSources: async () => [pic], mountPageEditor: vi.fn(() => ({ destroy() {} })) } });
    grid().querySelector('button').click();
    await tick();
    btn('Choose a video').click();
    await vi.waitFor(() => expect(document.querySelector('[data-video-source="gen:2"]')).not.toBeNull());
    expect(document.querySelector('[data-video-source="gen:2"] img')?.getAttribute('src')).toBe('https://cdn.test/signed?token=abc');
  });

  it('Change video in the editor keeps the edits and shows the new video', async () => {
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ video: VIDEO, deps: { loadVideoSources: async () => LIB, mountPageEditor } });
    grid().querySelector('button').click();
    await tick();
    const edited = { content: [{ type: 'Hero', props: { id: 'h', headline: 'My own words' } }], root: { props: {} } };
    mountPageEditor.mock.calls[0][1].onChange(edited);
    btn('Change video').click();
    expect(document.querySelector('[data-video-chooser]')).not.toBeNull();
    await vi.waitFor(() => expect(document.querySelector('[data-video-source="gen:1"]')).not.toBeNull());
    document.querySelector('[data-video-source="gen:1"]').click();
    await tick();
    const last = mountPageEditor.mock.calls.at(-1)[1];
    expect(last.page.video_url).toBe('https://cdn.test/made.mp4');
    expect(JSON.stringify(last.data)).toContain('My own words');
  });

  it('`doneLabel` adds a closing button on the saved screen', async () => {
    const onClose = vi.fn();
    openLandingPagePicker({ video: VIDEO, doneLabel: 'Use this page', onClose, deps: { mountPageEditor: () => ({ destroy() {} }), createPageFromVideo: async () => ({ id: 'abcd123456', config: {} }), updatePage: async (_c, id) => ({ id, published: false }) } });
    grid().querySelector('button').click();
    await tick();
    btn('Save as my page').click();
    await tick(); await tick();
    btn('Use this page').click();
    expect(onClose).toHaveBeenCalled();
  });

  it('opens straight on a chosen design when `template` is given', async () => {
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    const id = TEMPLATES.find((t) => t.editable).id;
    openLandingPagePicker({ video: VIDEO, template: id, deps: { mountPageEditor } });
    await tick();
    expect(grid()).toBeNull();
    expect(mountPageEditor).toHaveBeenCalledTimes(1);
  });

  it('opens the chosen design after at most 5 s even if the customers request never answers', async () => {
    vi.useFakeTimers();
    try {
      const mountPageEditor = vi.fn(() => ({ destroy() {} }));
      const id = TEMPLATES.find((t) => t.editable).id;
      openLandingPagePicker({ video: VIDEO, template: id, deps: { mountPageEditor, loadCustomers: () => new Promise(() => {}) } });
      await vi.advanceTimersByTimeAsync(CUSTOMER_LOAD_LIMIT_MS - 100);
      expect(mountPageEditor).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(200);
      expect(mountPageEditor).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });

  it('Escape goes back from the editor first, then closes', async () => {
    const onClose = vi.fn();
    openLandingPagePicker({ video: VIDEO, onClose, deps: { mountPageEditor: () => ({ destroy() {} }) } });
    grid().querySelector('button').click();
    await tick();
    expect(grid()).toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(grid()).not.toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('openLandingPagePicker: edit only (Video Outreach, the page belongs to the video)', () => {
  beforeEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });
  const btn = (text) => [...document.querySelectorAll('button')].find((b) => b.textContent === text);

  it('opens in the editor with your page; Save page hands back the edits and saves nothing in Video Pages', async () => {
    const id = TEMPLATES.find((t) => t.editable).id;
    const start = { content: [{ type: 'Hero', props: { id: 'h', headline: 'Before' } }], root: { props: {} } };
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    const createPageFromVideo = vi.fn();
    const onEdit = vi.fn();
    openLandingPagePicker({ video: VIDEO, template: id, data: start, onEdit, deps: { mountPageEditor, createPageFromVideo } });
    await tick();
    expect(document.querySelector('[data-design-grid]')).toBeNull();
    expect(mountPageEditor.mock.calls[0][1].data.content[0].props.headline).toBe('Before');
    expect(mountPageEditor.mock.calls[0][1].page.video_url).toBe(VIDEO.url);
    expect(btn('Change video')).toBeUndefined();
    expect(btn('← All pages')).toBeUndefined();
    mountPageEditor.mock.calls[0][1].onChange({ content: [{ type: 'Hero', props: { id: 'h', headline: 'After' } }], root: { props: {} } });
    btn('Save page').click();
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onEdit.mock.calls[0][0])).toContain('After');
    expect(createPageFromVideo).not.toHaveBeenCalled();
    expect(document.querySelector('[data-landing-picker]')).toBeNull();
    expect(start.content[0].props.headline).toBe('Before');
  });

  it('works before there is a recording', async () => {
    const id = TEMPLATES.find((t) => t.editable).id;
    openLandingPagePicker({ template: id, onEdit: vi.fn(), deps: { mountPageEditor: () => ({ destroy() {} }), loadVideoSources: async () => [] } });
    await tick();
    expect(document.querySelector('[data-video-chooser]')).toBeNull();
    expect(btn('Save page').disabled).toBe(false);
  });
});

describe('personalizing for a customer', () => {
  beforeEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });
  const CUSTOMERS = [
    { id: 'c1', label: 'Riverside Plumbing', source: 'client', tokens: { firstname: 'Dana', lastname: 'Whitfield', company: 'Riverside Plumbing', city: 'Austin', companylogo: 'https://cdn.test/logo.png', role: '' }, email: 'dana@rp.test', business: { name: 'Riverside Plumbing', website: 'https://rp.test', phone: '512 555 0142' }, brand: { accent: '#ff8a1f', logoUrl: 'https://cdn.test/logo.png' } },
    { id: 'c2', label: 'Acme Roofing', source: 'client', tokens: { firstname: 'Sam', lastname: 'Lee', company: 'Acme Roofing', city: 'Denver', companylogo: '', role: '' }, email: '', business: { name: 'Acme Roofing' }, brand: { accent: '', logoUrl: '' } },
  ];
  const loadCustomers = async () => ({ customers: CUSTOMERS, activeId: 'c1' });
  const flushAll = async () => { for (let i = 0; i < 6; i += 1) await tick(); };
  const open = (extra = {}) => {
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    const addContacts = vi.fn(async (_c, _id, rows) => rows.map((r, i) => ({ id: `ct${i}abcdef`, fields: r.fields })));
    const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'pg12345678', config: { template: o.template, theme: o.brand }, video_url: v.url }));
    const updatePage = vi.fn(async (_c, id) => ({ id, published: false, config: {} }));
    const p = openLandingPagePicker({ video: VIDEO, deps: { loadCustomers, mountPageEditor, addContacts, createPageFromVideo, updatePage, mountEditablePage: () => ({ destroy() {} }) }, ...extra });
    return { p, mountPageEditor, addContacts, createPageFromVideo, updatePage };
  };
  const pickDesign = () => document.querySelector('[data-design-grid] button').click();
  const save = () => [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page').click();

  it('lists the customers with the active one selected and the brand option on', async () => {
    open(); await flushAll();
    const boxes = [...document.querySelectorAll('[data-customer-id]')];
    expect(boxes.map((b) => b.dataset.customerId)).toEqual(['c1', 'c2']);
    expect(boxes.find((b) => b.dataset.customerId === 'c1').checked).toBe(true);
    expect(document.querySelector('[data-customer-brand]').checked).toBe(true);
  });

  it('one customer: their brand is written into the page, the preview uses their tokens, and a personal link is made', async () => {
    const { mountPageEditor, addContacts, createPageFromVideo } = open(); await flushAll();
    pickDesign(); await flushAll();
    const args = mountPageEditor.mock.calls[0][1];
    expect(args.tokens).toMatchObject({ firstname: 'Dana', company: 'Riverside Plumbing' });
    expect(args.data.root.props.accent).toBe('#ff8a1f');
    expect(document.querySelector('[data-personalized-note]').textContent).toContain('Personalized for Riverside Plumbing');
    save(); await flushAll();
    expect(createPageFromVideo.mock.calls[0][2].brand).toMatchObject({ accent: '#ff8a1f', logoUrl: 'https://cdn.test/logo.png', name: 'Riverside Plumbing' });
    expect(addContacts).toHaveBeenCalledTimes(1);
    expect(addContacts.mock.calls[0][2]).toEqual([{ fields: expect.objectContaining({ firstname: 'Dana', company: 'Riverside Plumbing', email: 'dana@rp.test' }) }]);
    expect(document.querySelector('[data-personal-links]').textContent).toContain('/p/pg12345678?c=ct0abcdef');
  });

  it('several customers: one generic page, one personal link each, no brand written', async () => {
    const { mountPageEditor, addContacts } = open(); await flushAll();
    document.querySelector('[data-customer-id="c2"]').click(); await flushAll();
    expect(document.querySelector('[data-customer-brand]').disabled).toBe(true);
    pickDesign(); await flushAll();
    expect(mountPageEditor.mock.calls[0][1].data.root.props.accent).not.toBe('#ff8a1f');
    save(); await flushAll();
    expect(addContacts.mock.calls[0][2].length).toBe(2);
    expect(document.querySelector('[data-personal-links]').textContent).toContain('2 personal links');
  });

  it('nobody selected: the plain design and no contacts', async () => {
    const { addContacts, mountPageEditor } = open(); await flushAll();
    document.querySelector('[data-customer-none]').click(); await flushAll();
    pickDesign(); await flushAll();
    expect(mountPageEditor.mock.calls[0][1].tokens).toEqual({ firstname: 'Ann', company: 'Acme' });
    expect(document.querySelector('[data-personalized-note]')).toBeNull();
    save(); await flushAll();
    expect(addContacts).not.toHaveBeenCalled();
  });

  it('while a publish is still pending, a second editor cannot save a different page over it', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let release; const gate = new Promise((r) => { release = r; });
    let editorOpts;
    const mountPageEditor = vi.fn((_h, o) => { editorOpts = o; return { destroy() {} }; });
    const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: `pg${createPageFromVideo.mock.calls.length}12345678`, config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }));
    const updatePage = vi.fn(async (_c, id, patch) => { if (patch.published) await gate; return { id, published: !!patch.published, config: patch.config ?? { editor: {} } }; });
    openLandingPagePicker({ video: VIDEO, deps: { loadCustomers, mountPageEditor, addContacts: vi.fn(async () => []), createPageFromVideo, updatePage, mountEditablePage: () => ({ destroy() {} }) } });
    await flushAll();
    pickDesign(); await flushAll();
    editorOpts.onPublish(); await flushAll();            // saved, now waiting on the publish request
    expect(createPageFromVideo).toHaveBeenCalledTimes(1);
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use the plain design').click(); await flushAll();
    expect(mountPageEditor).toHaveBeenCalledTimes(1);    // "Use the plain design" is ignored too: it would swap the design under the page being saved
    editorOpts.onPublish(); await flushAll();            // second editor: must be ignored while the first publish runs
    expect(createPageFromVideo).toHaveBeenCalledTimes(1);
    release(); await flushAll();
    expect(document.body.textContent).toContain('and published');
  });

  it('"Use the plain design" re-opens the editor without their brand', async () => {
    const { mountPageEditor } = open(); await flushAll();
    pickDesign(); await flushAll();
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use the plain design').click(); await flushAll();
    expect(mountPageEditor).toHaveBeenCalledTimes(2);
    expect(mountPageEditor.mock.calls[1][1].data.root.props.accent).not.toBe('#ff8a1f');
  });

  it('switching to the plain design after a failed save makes a new page, so the customer\'s brand is not kept', async () => {
    const { createPageFromVideo, updatePage } = open(); await flushAll();
    pickDesign(); await flushAll();
    updatePage.mockRejectedValueOnce(new Error('Network down'));
    save(); await flushAll();
    expect(document.body.textContent).toContain('Network down');
    [...document.querySelectorAll('button')].find((b) => b.textContent === 'Use the plain design').click(); await flushAll();
    save(); await flushAll();
    expect(createPageFromVideo).toHaveBeenCalledTimes(2);
    expect(createPageFromVideo.mock.calls[1][2].brand).not.toEqual(createPageFromVideo.mock.calls[0][2].brand);
    expect(document.body.textContent).toContain('Saved to Video Pages');
  });

  it('keeps the page when the personal links fail, and says so', async () => {
    const { addContacts } = open(); await flushAll();
    addContacts.mockRejectedValue(new Error('RLS says no'));
    pickDesign(); await flushAll(); save(); await flushAll();
    expect(document.body.textContent).toContain('The page is saved, but the personal links were not made');
    expect(document.body.textContent).toContain('Saved to Video Pages');
  });

  it('works when there are no customers at all', async () => {
    open({ deps: { loadCustomers: async () => ({ customers: [], activeId: '' }), mountEditablePage: () => ({ destroy() {} }) } }); await flushAll();
    expect(document.querySelector('[data-customer-panel]').textContent).toContain('No customer found yet');
  });

  it('puts the customer\'s personalized picture in the video slot, and lets you switch that off', async () => {
    const withImage = [{ ...CUSTOMERS[0], image: 'https://cdn.test/personal.png' }, CUSTOMERS[1]];
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ video: VIDEO, deps: { loadCustomers: async () => ({ customers: withImage, activeId: 'c1' }), mountPageEditor, mountEditablePage: () => ({ destroy() {} }) } }); await flushAll();
    const box = document.querySelector('[data-customer-image]'); expect(box.checked).toBe(true);
    document.querySelector('[data-template="editable-pc-plumbing"]').click(); await flushAll();
    const slot = (call) => JSON.stringify(mountPageEditor.mock.calls[call][1].data).includes('"slotImage":"https://cdn.test/personal.png"');
    expect(slot(0)).toBe(true);
    [...document.querySelectorAll('button')].find((b) => b.textContent.includes('All pages')).click(); await flushAll();
    document.querySelector('[data-customer-image]').click(); await flushAll();
    document.querySelector('[data-template="editable-pc-plumbing"]').click(); await flushAll();
    expect(slot(1)).toBe(false);
  });
});

describe('toPickerVideo with pictures', () => {
  it('marks a picture as an image (by type or file extension) and names it as a picture', () => {
    expect(toPickerVideo({ url: 'https://cdn.test/a.png', type: 'image' })).toMatchObject({ title: 'My picture', source: { kind: 'image' } });
    expect(toPickerVideo({ url: 'https://cdn.test/b.webp?x=1' })).toMatchObject({ source: { kind: 'image' } });
    expect(toPickerVideo({ url: 'https://cdn.test/c.mp4' })).toMatchObject({ title: 'My video', source: { kind: 'video' } });
  });
});

describe('Save again after a failed save', () => {
  beforeEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });
  const grid = () => document.querySelector('[data-design-grid]');
  const setup = (updatePage) => {
    const mountPageEditor = vi.fn(() => ({ destroy: vi.fn() }));
    const createPageFromVideo = vi.fn(async (_c, v, o) => ({ id: 'abcd123456', config: { template: o.template, editor: TEMPLATES.find((t) => t.id === o.template).editorData }, video_url: v.url }));
    openLandingPagePicker({ video: VIDEO, deps: { loadVideoSources: async () => [], mountPageEditor, createPageFromVideo, updatePage } });
    return { createPageFromVideo };
  };
  const btn = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  const save = async () => { btn('Save as my page').click(); await tick(); await tick(); await tick(); };

  it('reuses the page it already created instead of making a second draft', async () => {
    const updatePage = vi.fn()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockImplementation(async (_c, id) => ({ id, published: false, config: {} }));
    const { createPageFromVideo } = setup(updatePage);
    grid().querySelector('button').click(); await tick(); await tick();
    await save();
    expect(document.body.textContent).toContain('Network down');
    await save();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
    expect(createPageFromVideo).toHaveBeenCalledTimes(1);
    expect(updatePage).toHaveBeenCalledTimes(2);
    expect(updatePage.mock.calls[1][1]).toBe('abcd123456');
  });

  it('creates a new page when another design is picked after the failure', async () => {
    const updatePage = vi.fn()
      .mockRejectedValueOnce(new Error('Network down'))
      .mockImplementation(async (_c, id) => ({ id, published: false, config: {} }));
    const { createPageFromVideo } = setup(updatePage);
    const cards = () => [...grid().querySelectorAll('[data-template]')];
    cards()[0].click(); await tick(); await tick();
    await save();
    expect(document.body.textContent).toContain('Network down');
    btn('← All pages').click(); await tick();
    cards()[1].click(); await tick(); await tick();
    await save();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Saved to Video Pages'));
    expect(createPageFromVideo).toHaveBeenCalledTimes(2);
    expect(createPageFromVideo.mock.calls[0][2].template).not.toBe(createPageFromVideo.mock.calls[1][2].template);
  });
});

describe('a SmartReports audit seed', () => {
  const seed = {
    eyebrow: 'A review made for you', headline: 'A closer look at Acme Plumbing\'s online presence', subhead: 'What an audit found.', bullets: [],
    button: { label: 'Book a visit', url: 'https://acme.example/book' },
    sections: [{ eyebrow: 'Found on your website', title: 'What an audit of your site found', text: '• No video found on 6 pages read (seen on acme.example, 2026-06-01)' }],
    accent: '',
  };
  const flushAll = async () => { for (let i = 0; i < 6; i += 1) await tick(); };
  beforeEach(() => { document.body.innerHTML = ''; document.body.style.overflow = ''; });
  const openWith = (extra) => {
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ ...extra, deps: { loadCustomers: async () => ({ customers: [], activeId: '' }), mountPageEditor, mountEditablePage: () => ({ destroy() {} }) } });
    return { mountPageEditor };
  };

  it('opens with no video, puts the audit\'s copy into the chosen design and says so; nothing is saved', async () => {
    const createPageFromVideo = vi.fn();
    const mountPageEditor = vi.fn(() => ({ destroy() {} }));
    openLandingPagePicker({ auditSeed: seed, deps: { loadCustomers: async () => ({ customers: [], activeId: '' }), mountPageEditor, createPageFromVideo, mountEditablePage: () => ({ destroy() {} }) } });
    await flushAll();
    document.querySelector('[data-design-grid] button').click(); await flushAll();
    const data = JSON.stringify(mountPageEditor.mock.calls[0][1].data);
    expect(data).toContain('A closer look at Acme Plumbing');
    expect(data).toContain('seen on acme.example, 2026-06-01');
    expect(document.querySelector('[data-smartreports-audit-note]')?.textContent).toMatch(/From your SmartReports audit/);
    expect(createPageFromVideo).not.toHaveBeenCalled();
    const save = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Save as my page');
    expect(save.disabled).toBe(true);   // a page needs the person's own video or picture first
  });

  it('changes nothing without a seed', async () => {
    const { mountPageEditor } = openWith({ video: VIDEO });
    await flushAll();
    document.querySelector('[data-design-grid] button').click(); await flushAll();
    expect(JSON.stringify(mountPageEditor.mock.calls[0][1].data)).not.toContain('A closer look at');
    expect(document.querySelector('[data-smartreports-audit-note]')).toBeNull();
  });
});
