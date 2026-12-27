import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { flushSync } from 'react-dom';

const store = vi.hoisted(() => ({ jobs: [] }));
vi.mock('../../../../lib/microdrama/api.js', () => ({ call: vi.fn(), loadJobs: () => store.jobs, saveJobs: vi.fn() }));
vi.mock('../../../../lib/loading.js', () => ({ showToast: vi.fn() }));
vi.mock('../../../../lib/muapiUpload.js', () => ({ uploadImageToMuAPI: vi.fn() }));
vi.mock('../../../../lib/apiKeyManager.js', () => ({ apiKeyManager: { getMuapiKey: () => 'user-key' } }));

import { MicroDramaStudio } from '../MicroDramaStudio.js';
import { call, saveJobs } from '../../../../lib/microdrama/api.js';
import { showToast } from '../../../../lib/loading.js';
import { uploadImageToMuAPI } from '../../../../lib/muapiUpload.js';
import { findHelp } from '../../../studio/tooltipLayer.js';

const $ = (sel) => document.querySelector(sel);
const button = (label) => [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === label);
const pick = (btn, label) => {
  $(btn).click();
  [...document.querySelectorAll('button[aria-pressed]')].find((r) => r.querySelector('span').textContent === label).click();
};
const panel = () => [...document.querySelectorAll('.upstream-model-picker')].at(-1);
const modelRows = () => [...panel().querySelectorAll('button[aria-pressed]')].filter((r) => r.querySelector('span.tracking-tight'));
const rowName = (r) => r.querySelector('span.tracking-tight').textContent;
// The picker opens on the current model's provider; the first sidebar button shows all of them.
const openModels = () => { $('#md-model-btn').click(); flushSync(() => panel().querySelector('button[title]').click()); };
const chooseModel = (name) => { openModels(); modelRows().find((r) => rowName(r).startsWith(name) && (name !== 'Veo 3' || rowName(r) === name)).click(); };
const type = (text) => { const t = $('#md-prompt-textarea'); t.value = text; t.dispatchEvent(new Event('input')); };

describe('AI Micro Drama', () => {
  let studio;
  beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers(); document.body.innerHTML = ''; studio = MicroDramaStudio(); document.body.appendChild(studio); });
  afterEach(() => { studio.cleanup(); vi.useRealTimers(); });

  it('gives every control its own hover help', () => {
    const controls = [...studio.querySelectorAll('textarea, input, #md-mode-btn, #md-style-btn, #md-ratio-btn, #md-ideas-btn, #md-advanced-btn, #md-cast-btn, #md-length-btn, #md-model-btn'), button('Generate')];
    expect(controls).toHaveLength(14); // includes the Cast button and the two hidden file inputs
    for (const c of controls) expect(findHelp(c)?.entry.summary, c.id || c.textContent).toBeTruthy();
  });

  it('starts on the cheap model and says a drama is at most 6 shots', () => {
    expect(findHelp(button('Generate')).entry.summary).toContain('6 shots');
    expect(studio.textContent).toContain('up to 6 shots');
    call.mockResolvedValueOnce({ job_id: 'a'.repeat(32) });
    type('a story');
    button('Generate').click();
    expect(call.mock.calls[0][0].body).toMatchObject({ video_model: 'ltx-2-19b-image-to-video', clip_seconds: 5, aspect_ratio: '16:9' });
  });

  it('offers only image-to-video models in the shared picker, and follows what the chosen one supports', async () => {
    expect($('#md-model-btn').textContent).toMatch(/ltx 2 19b/i);
    expect($('#md-ratio-btn').textContent).toContain('16:9');
    expect($('#md-length-btn').textContent).toBe('5s clips');
    openModels();
    const names = modelRows().map(rowName);
    expect(names.length).toBeGreaterThan(50);
    expect(names.join('|')).not.toMatch(/reference|effects|first.?last/i);
    expect([...panel().querySelectorAll('button')].map((b) => b.textContent)).not.toContain('Text to Video');
    modelRows().find((r) => rowName(r).startsWith('Kling v2.1 Master')).click();
    $('#md-advanced-btn').click();
    $('#md-length-btn').click();
    expect([...document.querySelectorAll('button[aria-pressed] span')].map((s) => s.textContent).filter((t) => t.endsWith('clips'))).toEqual(['5s clips', '10s clips']);
  });

  it('moves shape and length to values the new model has', async () => {
    pick('#md-ratio-btn', '1:1');
    chooseModel('Veo 3');
    expect($('#md-model-btn').textContent).toContain('Veo3 Image To Video');
    expect($('#md-ratio-btn').textContent).toContain('16:9');
    expect($('#md-length-btn').textContent).toBe('Model length');
    call.mockResolvedValueOnce({ job_id: 'a'.repeat(32) });
    type('a story');
    button('Generate').click();
    expect(call.mock.calls[0][0].body).toMatchObject({ video_model: 'veo3-image-to-video', clip_seconds: null, aspect_ratio: '16:9' });
  });

  it('cannot generate without a story', () => {
    expect(button('Generate').disabled).toBe(true);
    type('a story');
    expect(button('Generate').disabled).toBe(false);
  });

  it('sends the chosen controls, then shows progress and the finished video', async () => {
    call.mockResolvedValueOnce({ job_id: 'a'.repeat(32) })
      .mockResolvedValueOnce({ status: 'running', progress: 55, message: 'Frames', log: ['Developing story...'] })
      .mockResolvedValue({ status: 'completed', progress: 100, video_url: 'https://x/v.mp4' });
    pick('#md-mode-btn', 'Script to Video');
    pick('#md-ratio-btn', '9:16');
    chooseModel('Kling v2.1 Master');
    $('#md-advanced-btn').click();
    pick('#md-length-btn', '10s clips');
    type('INT. BAKERY');
    button('Generate').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(call.mock.calls[0][0].body).toMatchObject({ mode: 'script2video', script: 'INT. BAKERY', aspect_ratio: '9:16', clip_seconds: 10, video_model: 'kling-v2.1-master-i2v' });
    expect(studio.textContent).toContain('Developing story...');
    expect(studio.querySelector('li[data-state="active"]').textContent).toBe('Frames');
    await vi.advanceTimersByTimeAsync(3000);
    expect(studio.querySelector('video').src).toBe('https://x/v.mp4');
    expect(button('Generate').disabled).toBe(false);
  });

  it('shows the server error when a job cannot start', async () => {
    call.mockRejectedValueOnce(new Error('AI Micro Drama is not set up on this site yet'));
    type('a story');
    button('Generate').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(showToast.mock.calls[0][0]).toContain('not set up');
    expect(button('Generate').disabled).toBe(false);
  });

  const photo = (name = 'me.png', type = 'image/png', size = 10) => Object.defineProperty(new File(['x'], name, { type }), 'size', { value: size });
  const addFile = async (kind, file) => {
    const input = $(`#md-${kind}-file`);
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.advanceTimersByTimeAsync(0);
  };
  const nameIt = (label, value) => { const i = studio.querySelector(`input[aria-label="${label}"]`); i.value = value; i.dispatchEvent(new Event('input')); };

  it('uploads a character and a picture with the user key and sends only their names and links', async () => {
    uploadImageToMuAPI.mockResolvedValueOnce({ url: 'https://cdn.muapi.ai/uploads/me.png' }).mockResolvedValueOnce({ url: 'https://cdn.muapi.ai/uploads/mug.png' });
    call.mockResolvedValue({ job_id: 'a'.repeat(32) });
    $('#md-cast-btn').click();
    expect(studio.textContent).toContain('Only upload photos of yourself or of people who agreed');
    for (const c of studio.querySelectorAll('#md-cast-panel button')) expect(findHelp(c)?.entry.summary, c.textContent).toBeTruthy();
    await addFile('characters', photo());
    await addFile('images', photo('mug.png'));
    expect(studio.querySelector('img[src="https://cdn.muapi.ai/uploads/me.png"]')).toBeTruthy();
    expect(uploadImageToMuAPI.mock.calls[0][1].muapiKey).toBe('user-key');
    type('a story');
    button('Generate').click();
    expect(call).not.toHaveBeenCalled(); // names are still empty
    nameIt('Character 1 name', 'Maya');
    nameIt('Picture 1 name', 'Red Mug');
    button('Generate').click();
    expect(call.mock.calls[0][0].body).toMatchObject({ characters: [{ name: 'Maya', url: 'https://cdn.muapi.ai/uploads/me.png' }], images: [{ name: 'Red Mug', url: 'https://cdn.muapi.ai/uploads/mug.png' }] });
    await vi.advanceTimersByTimeAsync(0);
    expect(studio.textContent).toContain('Maya, Red Mug');
    expect(JSON.stringify(saveJobs.mock.calls)).not.toContain('uploads/me.png');
    studio.querySelector('button[aria-label="Remove Maya"]').click();
    expect(studio.querySelector('input[aria-label="Character 1 name"]')).toBeNull();
  });

  it('refuses the wrong type or size before uploading, and says when an upload fails', async () => {
    $('#md-cast-btn').click();
    const error = () => studio.querySelector('[role="alert"]').textContent;
    await addFile('characters', photo('a.gif', 'image/gif'));
    expect(error()).toBe('a.gif: use a JPG, PNG or WebP picture.');
    await addFile('characters', photo('big.png', 'image/png', 11 * 1024 * 1024));
    expect(error()).toContain('larger than 10 MB');
    expect(uploadImageToMuAPI).not.toHaveBeenCalled();
    uploadImageToMuAPI.mockRejectedValueOnce(Object.assign(new Error('x'), { userMessage: 'Your MuAPI key was refused.' }));
    await addFile('characters', photo());
    expect(error()).toBe('Could not upload me.png: Your MuAPI key was refused.');
    expect(studio.querySelector('input[aria-label="Character 1 name"]')).toBeNull();
  });

  describe('saved dramas', () => {
    const id = 'b'.repeat(32);
    const open = async () => {
      studio.cleanup();
      document.body.innerHTML = '';
      store.jobs = [{ id, prompt: 'old drama', status: 'completed', progress: 100, video_url: 'https://x/expired.mp4' }];
      studio = MicroDramaStudio();
      document.body.appendChild(studio);
      await vi.advanceTimersByTimeAsync(0);
    };
    const download = () => [...studio.querySelectorAll('a')].filter((a) => a.textContent === 'Download' || a.textContent === 'Open');
    afterEach(() => { store.jobs = []; });

    it('refreshes the expired link', async () => {
      call.mockResolvedValue({ status: 'completed', progress: 100, video_url: 'https://x/fresh.mp4' });
      await open();
      expect(call).toHaveBeenCalledWith({ job: id });
      expect(studio.querySelector('video').src).toBe('https://x/fresh.mp4');
    });

    it('says so when the video is gone from the server', async () => {
      call.mockRejectedValue(Object.assign(new Error('Job not found'), { status: 404 }));
      await open();
      expect(studio.textContent).toContain('This video is no longer on the server');
      expect(studio.querySelector('video')).toBeNull();
      expect(download()).toHaveLength(0);
    });

    it('replaces a player that cannot load with a plain message, once', async () => {
      call.mockRejectedValue(new Error('down'));
      await open();
      studio.querySelector('video').dispatchEvent(new Event('error'));
      expect(studio.textContent).toContain('This video could not be loaded. Reload the page to try again.');
      expect(studio.querySelector('video')).toBeNull();
      expect(download()).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(10000);
      expect(studio.querySelector('video')).toBeNull();
      expect(call).toHaveBeenCalledTimes(1);
    });
  });
});
