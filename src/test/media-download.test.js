// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const registryRow = { url: null };
vi.mock('../lib/supabase.js', () => ({
  getClerkSessionToken: vi.fn(async () => 'tok-123'),
  getSupabaseAccessToken: vi.fn(async () => 'tok-supabase'),
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: registryRow.url ? { url: registryRow.url } : null }) }) }) }) },
}));
vi.mock('../lib/loading.js', () => ({ showToast: vi.fn() }));

import {
  describeError, formatBytes, formatDuration, mediaDownload, MediaDownloadError, parseTimestamp, resetBackendBase, resolveBackendBase, watchJob,
} from '../lib/mediaDownloadClient.js';
import { MediaDownloader } from '../components/media-download/MediaDownloader.js';
import { showToast } from '../lib/loading.js';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('client', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); registryRow.url = null; resetBackendBase(); });

  it('sends the sign-in token to this app only and returns the body', async () => {
    const f = vi.fn(async () => json(200, { title: 'T' }));
    vi.stubGlobal('fetch', f);
    expect(await mediaDownload.analyze('https://vimeo.com/1')).toEqual({ title: 'T' });
    const [url, init] = f.mock.calls[0];
    expect(url).toMatch(/\/api\/media-download\/analyze$/);
    expect(init.headers.Authorization).toBe('Bearer tok-123');
    expect(JSON.parse(init.body)).toEqual({ url: 'https://vimeo.com/1' });
  });

  it('turns error codes into plain messages and network failures into worker_unavailable', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(400, { error: 'url_internal' })));
    await expect(mediaDownload.analyze('http://10.0.0.1')).rejects.toMatchObject({ code: 'url_internal', status: 400, message: describeError('url_internal') });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('network'); }));
    await expect(mediaDownload.listJobs()).rejects.toMatchObject({ code: 'worker_unavailable' });
    expect(describeError('something_new')).toBe('Something went wrong. Try again.');
  });

  it('isEnabled is true only when the config route answers', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json(200, { enabled: true })));
    expect(await mediaDownload.isEnabled()).toBe(true);
    vi.stubGlobal('fetch', vi.fn(async () => json(404, { error: 'media_downloader_disabled' })));
    expect(await mediaDownload.isEnabled()).toBe(false);
  });

  it('watchJob reports every update and stops at a final state', async () => {
    vi.useFakeTimers();
    const seq = [{ status: 'downloading', stage: 'downloading', percent: 10 }, { status: 'uploading', stage: 'uploading', percent: 100 }, { status: 'done', stage: 'done', percent: 100 }];
    const client = { getJob: vi.fn(async () => seq.shift()) };
    const seen = [];
    const p = watchJob('j1', (j) => seen.push(j.status), { client, intervalMs: 10 });
    await vi.advanceTimersByTimeAsync(500);
    expect((await p).status).toBe('done');
    expect(seen).toEqual(['downloading', 'uploading', 'done']);
    vi.useRealTimers();
  });

  it('watchJob stops when aborted', async () => {
    const ctl = new AbortController();
    const client = { getJob: vi.fn(async () => ({ status: 'downloading', stage: 'downloading', percent: 1 })) };
    const p = watchJob('j1', () => ctl.abort(), { client, signal: ctl.signal, intervalMs: 5 });
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('parses and formats times and sizes', () => {
    expect(parseTimestamp('1:30')).toBe(90);
    expect(parseTimestamp('01:02:03')).toBe(3723);
    expect(parseTimestamp('90')).toBe(90);
    expect(['', 'abc', '1:2:3:4', '-5', '1:x'].map(parseTimestamp)).toEqual([null, null, null, null, null]);
    expect(formatDuration(3723)).toBe('1:02:03');
    expect(formatDuration(75)).toBe('1:15');
    expect(formatBytes(3351257)).toBe('3.2 MB');
    expect(new MediaDownloadError('not_found', 404).message).toBe('That download could not be found.');
  });
});

describe('backend address', () => {
  const A = 'https://aaaa1111-2222-3333-4444-555566667777-3001.app.beam.cloud';
  const B = 'https://bbbb1111-2222-3333-4444-555566667777-3001.app.beam.cloud';
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); registryRow.url = null; resetBackendBase(); });

  it('uses a pinned address first, with no lookup', async () => {
    vi.stubEnv('VITE_VIDBEE_BACKEND_URL', 'http://127.0.0.1:3001/');
    registryRow.url = A;
    expect(await resolveBackendBase()).toBe('http://127.0.0.1:3001');
  });

  it('otherwise reads the registry, and calls that address', async () => {
    registryRow.url = A;
    const f = vi.fn(async () => json(200, { enabled: true }));
    vi.stubGlobal('fetch', f);
    expect(await mediaDownload.isEnabled()).toBe(true);
    expect(f.mock.calls[0][0]).toBe(`${A}/api/media-download/config`);
  });

  it('ignores a registry row that is not a Beam address', async () => {
    registryRow.url = 'https://evil.example.com';
    expect(await resolveBackendBase()).toBe('');
  });

  it('looks the address up again when the backend is unreachable, and retries once if it moved', async () => {
    registryRow.url = A;
    expect(await resolveBackendBase()).toBe(A);
    registryRow.url = B; // redeployed while this page was open
    const f = vi.fn(async (url) => {
      if (String(url).startsWith(A)) throw new TypeError('network');
      return json(200, { enabled: true });
    });
    vi.stubGlobal('fetch', f);
    expect(await mediaDownload.isEnabled()).toBe(true);
    expect(f.mock.calls.map((c) => c[0])).toEqual([`${A}/api/media-download/config`, `${B}/api/media-download/config`]);
  });

  it('does not loop when the address did not change', async () => {
    registryRow.url = A;
    const f = vi.fn(async () => { throw new TypeError('network'); });
    vi.stubGlobal('fetch', f);
    await expect(mediaDownload.listJobs()).rejects.toMatchObject({ code: 'worker_unavailable' });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe('MediaDownloader', () => {
  const info = { title: 'Big Buck Bunny', platform: 'Vimeo', channel: 'Blender', duration: 600, heights: [720, 360], thumbnail: 'https://img.test/t.jpg', exceeds_limits: false, is_playlist: false };
  let api; let importFile; let storage;
  const mount = async (jobs = []) => {
    api.listJobs = vi.fn(async () => jobs);
    const root = MediaDownloader({ api, importFile, storage });
    document.body.append(root);
    await tick();
    return root;
  };
  const byText = (root, text) => [...root.querySelectorAll('button')].find((b) => b.textContent.trim() === text);
  const type = (root, value) => { const i = root.querySelector('input[type=url]'); i.value = value; i.dispatchEvent(new Event('input', { bubbles: true })); };
  const analyze = async (root, url = 'https://vimeo.com/1') => { type(root, url); byText(root, 'Analyze').click(); await tick(); };
  const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  beforeEach(() => {
    document.body.replaceChildren();
    storage = store();
    importFile = vi.fn(async () => ({}));
    api = {
      analyze: vi.fn(async () => info),
      createJob: vi.fn(async (j) => ({ id: 'job-1', status: 'queued', stage: 'queued', percent: 0, kind: j.clip_start != null ? 'clip' : 'video', title: 'Big Buck Bunny', source_url: j.url, options: j })),
      getJob: vi.fn(async () => ({ id: 'job-1', status: 'done', stage: 'done', percent: 100, kind: 'video', title: 'Big Buck Bunny', size_bytes: 3351257, options: {} })),
      listJobs: vi.fn(async () => []), cancel: vi.fn(), remove: vi.fn(async () => null),
      downloadUrl: vi.fn(async () => ({ url: 'https://signed.test/file.mp4', expires_in: 900 })),
    };
    showToast.mockClear();
  });

  it('analyzes a link and shows the details', async () => {
    const root = await mount();
    await analyze(root);
    expect(api.analyze).toHaveBeenCalledWith('https://vimeo.com/1', expect.anything());
    expect(root.textContent).toContain('Big Buck Bunny');
    expect(root.textContent).toContain('Vimeo · Blender · 10:00 · up to 720p');
    expect(root.querySelector('img').src).toBe('https://img.test/t.jpg');
  });

  it('never renders remote text as HTML and ignores non-https thumbnails', async () => {
    api.analyze = vi.fn(async () => ({ ...info, title: '<img src=x onerror=alert(1)>', channel: '<b>x</b>', thumbnail: 'javascript:alert(1)' }));
    const root = await mount();
    await analyze(root);
    expect(root.querySelector('img')).toBeNull();
    expect(root.querySelector('b')).toBeNull();
    expect(root.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('shows a plain-language error when the link cannot be read', async () => {
    api.analyze = vi.fn(async () => { throw new MediaDownloadError('url_internal', 400); });
    const root = await mount();
    await analyze(root, 'http://10.0.0.1');
    expect(root.querySelector('[role=alert]').textContent).toBe('That address cannot be downloaded.');
  });

  it('keeps Download disabled until the permission box is ticked, then starts the job', async () => {
    const root = await mount();
    await analyze(root);
    const dl = byText(root, 'Download');
    expect(dl.disabled).toBe(true);
    root.querySelector('input[name=permission]').click();
    expect(byText(root, 'Download').disabled).toBe(false);
    byText(root, 'Download').click();
    await tick(); await tick();
    expect(api.createJob).toHaveBeenCalledWith({ url: 'https://vimeo.com/1', quality: 'best' });
    expect(root.querySelector('li')).not.toBeNull();
    expect(storage.getItem('smartviddownloader.permission')).toBe('1');
  });

  it('blocks playlists and live streams everywhere, and over-length media only as a whole download', async () => {
    for (const bad of [{ is_playlist: true }, { is_live: true, exceeds_limits: true }]) {
      api.analyze = vi.fn(async () => ({ ...info, ...bad }));
      document.body.replaceChildren();
      const root = await mount();
      await analyze(root);
      root.querySelector('input[name=permission]').click();
      expect(byText(root, 'Download').disabled).toBe(true);
      byText(root, 'Clip').click();
      expect(byText(root, 'Download clip').disabled).toBe(true);
    }
  });

  it('lets you clip a section of media that is too long to download whole', async () => {
    api.analyze = vi.fn(async () => ({ ...info, duration: 7200, exceeds_limits: true, limits: { max_duration_s: 3600, max_height: 1080 } }));
    const root = await mount();
    await analyze(root);
    expect(root.textContent).toContain('Use the Clip tab.');
    root.querySelector('input[name=permission]').click();
    expect(byText(root, 'Download').disabled).toBe(true); // whole download: over the limit
    byText(root, 'Clip').click();
    const [start, end] = [...root.querySelectorAll('input[aria-label="Clip start"], input[aria-label="Clip end"]')];
    start.value = '10:00'; start.dispatchEvent(new Event('input', { bubbles: true }));
    end.value = '11:00'; end.dispatchEvent(new Event('input', { bubbles: true }));
    expect(byText(root, 'Download clip').disabled).toBe(false);
    end.value = '1:30:00'; end.dispatchEvent(new Event('input', { bubbles: true })); // 80 minutes, over the clip limit
    expect(root.textContent).toContain('A clip can be at most 1:00:00 long.');
    expect(byText(root, 'Download clip').disabled).toBe(true);
  });

  it('keeps typed form values while another download reports progress', async () => {
    const running = { id: 'job-p', status: 'downloading', stage: 'downloading', percent: 10, kind: 'video', title: 'Busy', options: {} };
    let pct = 10;
    api.getJob = vi.fn(async () => ({ ...running, percent: (pct += 15) }));
    const root = await mount([running]);
    byText(root, 'Quick Download').click();
    type(root, 'https://vimeo.com/typed-by-user');
    const input = root.querySelector('input[type=url]');
    const before = Number(root.querySelector('[role=progressbar]').getAttribute('aria-valuenow'));
    await new Promise((r) => setTimeout(r, 1700)); // at least one more progress update
    expect(api.getJob.mock.calls.length).toBeGreaterThan(1);
    expect(Number(root.querySelector('[role=progressbar]').getAttribute('aria-valuenow'))).toBeGreaterThan(before);
    expect(root.querySelector('input[type=url]')).toBe(input); // same element: the form was not rebuilt
    expect(input.value).toBe('https://vimeo.com/typed-by-user');
    root.cleanup();
  });

  it('keeps clip times and choices while a download reports progress', async () => {
    const running = { id: 'job-q', status: 'downloading', stage: 'downloading', percent: 10, kind: 'video', title: 'Busy', options: {} };
    api.getJob = vi.fn(async () => ({ ...running, percent: 50 }));
    const root = await mount([running]);
    byText(root, 'Quick Download').click();
    await analyze(root);
    byText(root, 'Clip').click();
    const start = root.querySelector('input[aria-label="Clip start"]');
    start.value = '2:00'; start.dispatchEvent(new Event('input', { bubbles: true }));
    const audio = [...root.querySelectorAll('input[type=checkbox]')].find((c) => c.name !== 'permission');
    audio.checked = true;
    const calls = api.getJob.mock.calls.length;
    await new Promise((r) => setTimeout(r, 1700)); // at least one more poll
    expect(api.getJob.mock.calls.length).toBeGreaterThan(calls);
    expect(root.querySelector('input[aria-label="Clip start"]')).toBe(start);
    expect(start.value).toBe('2:00');
    expect(audio.checked).toBe(true);
    root.cleanup();
  });

  it('downloads a clip with the chosen range and rejects an invalid one', async () => {
    const root = await mount();
    await analyze(root);
    byText(root, 'Clip').click();
    root.querySelector('input[name=permission]').click();
    const [start, end] = [...root.querySelectorAll('input[aria-label="Clip start"], input[aria-label="Clip end"]')];
    start.value = '1:00'; start.dispatchEvent(new Event('input', { bubbles: true }));
    end.value = '1:00'; end.dispatchEvent(new Event('input', { bubbles: true }));
    expect(byText(root, 'Download clip').disabled).toBe(true); // end is not after start
    end.value = '99:00'; end.dispatchEvent(new Event('input', { bubbles: true }));
    expect(byText(root, 'Download clip').disabled).toBe(true); // past the end of the video
    end.value = '2:00'; end.dispatchEvent(new Event('input', { bubbles: true }));
    expect(root.textContent).toContain('Clip length 1:00');
    byText(root, 'Download clip').click();
    await tick();
    expect(api.createJob).toHaveBeenCalledWith({ url: 'https://vimeo.com/1', quality: 'best', clip_start: 60, clip_end: 120 });
  });

  it('shows real progress for a running job and lets you cancel it', async () => {
    const running = { id: 'job-2', status: 'downloading', stage: 'downloading', percent: 42, speed: '2MiB/s', eta: '00:10', kind: 'video', title: 'Clip A', source_platform: 'Vimeo', options: {} };
    api.getJob = vi.fn(async () => running);
    api.cancel = vi.fn(async () => ({ ...running, status: 'cancelled', stage: 'cancelled' }));
    const root = await mount([running]);
    const bar = root.querySelector('[role=progressbar]');
    expect(bar.getAttribute('aria-valuenow')).toBe('42');
    expect(root.textContent).toContain('2MiB/s · 00:10 left');
    byText(root, 'Cancel').click();
    await tick();
    expect(api.cancel).toHaveBeenCalledWith('job-2');
    expect(root.textContent).toContain('Cancelled');
    root.cleanup();
  });

  it('resumes a download that was running before the page was reopened', async () => {
    const running = { id: 'job-9', status: 'downloading', stage: 'downloading', percent: 5, kind: 'video', title: 'Earlier', options: {} };
    const root = await mount([running]);
    expect(api.getJob).toHaveBeenCalledWith('job-9', expect.anything());
    expect(root.textContent).toContain('Earlier');
    root.cleanup();
  });

  it('adds a finished download to the Library through the existing upload path', async () => {
    const done = { id: 'job-3', status: 'done', stage: 'done', percent: 100, kind: 'video', title: 'My: Clip?', size_bytes: 10, source_platform: 'Vimeo', options: {} };
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, blob: async () => new Blob(['x'], { type: 'video/mp4' }) })));
    const root = await mount([done]);
    byText(root, 'History').click();
    byText(root, 'Add to Library').click();
    await tick(); await tick();
    expect(api.downloadUrl).toHaveBeenCalledWith('job-3');
    const file = importFile.mock.calls[0][0];
    expect(file).toBeInstanceOf(File);
    expect(file.name).toBe('My_Clip.mp4');
    expect(showToast).toHaveBeenCalledWith('Added to your Library', 'success');
    vi.unstubAllGlobals();
  });

  it('retries a failed download with the same options and deletes finished ones', async () => {
    const failed = { id: 'job-4', status: 'failed', stage: 'failed', error: 'download_failed', kind: 'clip', title: 'F', source_url: 'https://vimeo.com/9', options: { quality: '720p', clip_start: 5, clip_end: 25 } };
    const root = await mount([failed]);
    byText(root, 'History').click();
    expect(root.textContent).toContain('The site refused or interrupted the download.');
    byText(root, 'Retry').click();
    await tick();
    expect(api.createJob).toHaveBeenCalledWith({ url: 'https://vimeo.com/9', quality: '720p', clip_start: 5, clip_end: 25 });
    byText(root, 'Delete').click();
    await tick();
    expect(api.remove).toHaveBeenCalled();
  });
});
