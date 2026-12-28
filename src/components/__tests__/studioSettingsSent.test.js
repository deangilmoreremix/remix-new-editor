/**
 * Studios keep what the user sets: the controls follow the chosen model and reach the request.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/clerkEntitlements.js', () => ({ requireEntitlement: vi.fn(async () => true) }));
const h = vi.hoisted(() => ({}));
vi.mock('../upstream-picker/mountUpstreamModelPicker.jsx', () => ({
  mountUpstreamModelPicker: (opts) => { h[opts.kind] = opts; return { open() {}, close() {} }; },
}));
// The real picker, with its callbacks captured so a test can report a finished selection.
vi.mock('../UploadPicker.js', async (orig) => {
  const real = await orig();
  return { ...real, createUploadPicker: (opts) => { h.upload = opts; return real.createUploadPicker(opts); } };
});
vi.mock('../../lib/editor/upload.js', () => ({
  uploadMediaFile: vi.fn(async (file) => `https://cdn.muapi.ai/${file.name}`),
}));

import { UpscaleStudio } from '../UpscaleStudio.js';
import { VideoStudio } from '../VideoStudio.js';
import { InfluencerStudio } from '../InfluencerStudio.js';
import { muapi } from '../../lib/muapi.js';
import { apiKeyManager } from '../../lib/apiKeyManager.js';

const pickFile = async (input, name, type) => {
  Object.defineProperty(input, 'files', { configurable: true, value: [new File(['x'], name, { type })] });
  await input.onchange({ target: input });
};

describe('studio settings', () => {
  beforeEach(async () => {
    document.body.innerHTML = '';
    localStorage.clear();
    vi.restoreAllMocks();
    await apiKeyManager.setMuapiKey('test-muapi-key');
  });

  test('Upscale offers a factor only for the method that takes one', () => {
    const el = UpscaleStudio();
    const factors = [...el.querySelectorAll('button')].filter((b) => /^\dx$/.test(b.textContent));
    expect(factors).toHaveLength(0);
    expect(el.querySelector('#upscale-advanced-btn').style.display).toBe('none');
  });

  test('Influencer Studio has no style intensity slider (no backend takes it)', async () => {
    expect((await InfluencerStudio()).querySelector('#style-intensity-slider')).toBeNull();
  });

  test('Video Studio sends the negative prompt the user typed, and no untouched defaults', async () => {
    const generate = vi.spyOn(muapi, 'generateVideo').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    localStorage.setItem('prefill_model', 'wan2.7-text-to-video');
    const el = VideoStudio();
    document.body.appendChild(el);
    el.querySelector('#v-advanced-btn').click();
    const negative = el.querySelector('#v-advanced-controls-container input[type="text"], #v-advanced-controls-container textarea');
    negative.value = 'blurry';
    negative.oninput();
    el.querySelector('textarea').value = 'a boat';
    el.querySelector('[aria-label="Generate video"]').click();
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    const params = generate.mock.calls[0][0];
    expect(params.negative_prompt).toBe('blurry');
    expect(params).not.toHaveProperty('seed');
  });

  test('Video Studio uploads the audio a lip-sync model requires and sends the chosen mode', async () => {
    const process = vi.spyOn(muapi, 'processV2V').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    vi.spyOn(muapi, 'estimateV2VCost').mockResolvedValue({});
    localStorage.setItem('prefill_model', 'volcengine-video-to-video-lip-sync');
    const el = VideoStudio();
    document.body.appendChild(el);
    expect(el.querySelector('#v-audio-btn').style.display).toBe('');
    await pickFile(el.querySelector('input[type="file"][accept="audio/*"]'), 'a.mp3', 'audio/mpeg');
    const video = [...el.querySelectorAll('input[type="file"][accept="video/*"]:not([data-ref-input])')].pop();
    await pickFile(video, 'v.mp4', 'video/mp4');
    el.querySelector('#v-advanced-btn').click();
    const mode = [...el.querySelectorAll('#v-advanced-controls-container select')]
      .find((s) => [...s.options].some((o) => o.value === 'basic'));
    mode.value = 'basic';
    mode.onchange();
    await vi.waitFor(() => {
      el.querySelector('[aria-label="Generate video"]').click();
      expect(process).toHaveBeenCalled();
    });
    expect(process.mock.calls[0][0]).toMatchObject({
      audio_url: 'https://cdn.muapi.ai/a.mp3', mode: 'basic', video_url: 'https://cdn.muapi.ai/v.mp4',
    });
  });

  test('Video Studio drops extra references when the new model takes fewer', async () => {
    const generate = vi.spyOn(muapi, 'generateI2V').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    const el = VideoStudio();
    document.body.appendChild(el);
    const pick = (id) => {
      el.querySelector('#v-model-btn').click();
      const variant = { model: { id }, mode: 'i2v' };
      h.video.onSelect({ variantsByMode: { i2v: variant }, defaultVariant: variant }, 'i2v');
    };
    pick('seedance-2-omni-reference');
    const urls = [1, 2, 3, 4, 5, 6].map((n) => `https://cdn.muapi.ai/r${n}.png`);
    h.upload.onSelect({ url: urls[0], urls });
    pick('wan2.7-reference-to-video');
    el.querySelector('textarea').value = 'a boat';
    await vi.waitFor(() => {
      el.querySelector('[aria-label="Generate video"]').click();
      expect(generate).toHaveBeenCalled();
    });
    const params = generate.mock.calls[0][0];
    expect(params.model).toBe('wan2.7-reference-to-video');
    expect(params.images_list).toHaveLength(4);
  });

  const mountVideo = () => {
    const el = VideoStudio();
    document.body.appendChild(el);
    return el;
  };

  test('a finished video-to-video run submits nothing else', async () => {
    const process = vi.spyOn(muapi, 'processV2V').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    const t2v = vi.spyOn(muapi, 'generateVideo').mockResolvedValue({ url: 'https://cdn.muapi.ai/o2.mp4', id: '2' });
    vi.spyOn(muapi, 'estimateV2VCost').mockResolvedValue({});
    localStorage.setItem('prefill_model', 'topaz-upscale-video-precision');
    const el = mountVideo();
    await pickFile([...el.querySelectorAll('input[type="file"][accept="video/*"]:not([data-ref-input])')].pop(), 'v.mp4', 'video/mp4');
    await vi.waitFor(() => {
      el.querySelector('[aria-label="Generate video"]').click();
      expect(process).toHaveBeenCalled();
    });
    await new Promise((r) => setTimeout(r, 50));
    expect(t2v).not.toHaveBeenCalled();
  });

  test('attached audio can be removed', async () => {
    const generate = vi.spyOn(muapi, 'generateVideo').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    localStorage.setItem('prefill_model', 'wan2.7-text-to-video');
    const el = mountVideo();
    await pickFile(el.querySelector('input[type="file"][accept="audio/*"]'), 'a.mp3', 'audio/mpeg');
    el.querySelector('#v-audio-btn').click();
    el.querySelector('textarea').value = 'a boat';
    await vi.waitFor(() => {
      el.querySelector('[aria-label="Generate video"]').click();
      expect(generate).toHaveBeenCalled();
    });
    expect(generate.mock.calls[0][0]).not.toHaveProperty('audio_url');
  });

  test('Upscale closes the empty Advanced panel when the method takes no factor', () => {
    const el = UpscaleStudio();
    document.body.appendChild(el);
    const choose = (name) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent.includes('Upscale')).click();
      [...document.querySelectorAll('button, [role="option"], [data-model-id]')].find((b) => b.textContent.includes(name)).click();
    };
    choose('Topaz Upscale');
    const toggle = el.querySelector('#upscale-advanced-btn');
    toggle.click();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    choose('Seed Upscale');
    expect(toggle.style.display).toBe('none');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  const pickVideoModel = (el, id, mode) => {
    el.querySelector('#v-model-btn').click();
    const variant = { model: { id }, mode };
    h.video.onSelect({ variantsByMode: { [mode]: variant }, defaultVariant: variant }, mode);
  };

  test('Video Studio drops to 4 seconds when Vidu Q2 background music is on', async () => {
    const generate = vi.spyOn(muapi, 'generateVideo').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    const el = VideoStudio();
    document.body.appendChild(el);
    pickVideoModel(el, 'vidu-q2-pro-text-to-video', 't2v');
    el.querySelector('#v-advanced-btn').click();
    const bgm = [...el.querySelectorAll('#v-advanced-controls-container [role="switch"]')]
      .find((b) => b.parentElement.textContent.includes('Background music'));
    bgm.click();
    expect(el.querySelector('#v-duration-btn-label').textContent).toBe('4s');
    el.querySelector('textarea').value = 'a boat';
    el.querySelector('[aria-label="Generate video"]').click();
    await vi.waitFor(() => expect(generate).toHaveBeenCalled());
    expect(generate.mock.calls[0][0]).toMatchObject({ bgm: true, duration: 4 });
  });

  test('Video Studio uploads extra reference video and audio under the names the model declares', async () => {
    const generate = vi.spyOn(muapi, 'generateI2V').mockResolvedValue({ url: 'https://cdn.muapi.ai/o.mp4', id: '1' });
    const el = VideoStudio();
    document.body.appendChild(el);
    pickVideoModel(el, 'seedance-2-omni-reference', 'i2v');
    h.upload.onSelect({ url: 'https://cdn.muapi.ai/r.png', urls: ['https://cdn.muapi.ai/r.png'] });
    await pickFile(el.querySelector('[data-ref-input="video"]'), 'a.mp4', 'video/mp4');
    await pickFile(el.querySelector('[data-ref-input="video"]'), 'b.mp4', 'video/mp4');
    await pickFile(el.querySelector('[data-ref-input="audio"]'), 'a.mp3', 'audio/mpeg');
    expect(el.querySelector('[data-ref-add="video"]').textContent).toContain('2/3');
    el.querySelector('textarea').value = 'a boat';
    await vi.waitFor(() => {
      el.querySelector('[aria-label="Generate video"]').click();
      expect(generate).toHaveBeenCalled();
    });
    expect(generate.mock.calls[0][0]).toMatchObject({
      video_files: ['https://cdn.muapi.ai/a.mp4', 'https://cdn.muapi.ai/b.mp4'],
      audio_files: ['https://cdn.muapi.ai/a.mp3'],
    });
  });

  test('Video Studio hides and empties reference uploads for a model without them', async () => {
    const el = VideoStudio();
    document.body.appendChild(el);
    pickVideoModel(el, 'seedance-2-omni-reference', 'i2v');
    await pickFile(el.querySelector('[data-ref-input="video"]'), 'a.mp4', 'video/mp4');
    pickVideoModel(el, 'vidu-q2-pro-text-to-video', 't2v');
    expect(el.querySelector('[data-ref-add="video"]').parentElement.style.display).toBe('none');
    pickVideoModel(el, 'seedance-2-omni-reference', 'i2v');
    expect(el.querySelector('[data-ref-add="video"]').textContent).not.toContain('1/3');
  });
});
