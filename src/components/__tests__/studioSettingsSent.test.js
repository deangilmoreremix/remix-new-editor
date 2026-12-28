/**
 * Studios keep what the user sets: the controls follow the chosen model and reach the request.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/clerkEntitlements.js', () => ({ requireEntitlement: vi.fn(async () => true) }));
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
    const video = [...el.querySelectorAll('input[type="file"][accept="video/*"]')].pop();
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
});
