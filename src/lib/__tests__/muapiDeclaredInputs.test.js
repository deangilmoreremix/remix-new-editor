/**
 * Settings a studio chooses must reach the request body: every input the model declares,
 * nothing it was not given, and never our model id in a provider `model` field.
 */
import { describe, test, expect, vi, beforeEach } from 'vitest';
import { MuapiClient } from '../muapi.js';

vi.mock('../services/RateLimiter.js', () => ({ rateLimiter: { acquire: vi.fn(() => Promise.resolve()) } }));
vi.mock('../supabase.js', () => ({ uploadFileToStorage: vi.fn() }));
vi.mock('../analytics.js', () => ({
  analytics: { trackGeneration: vi.fn(), trackGenerationComplete: vi.fn(), trackGenerationError: vi.fn() },
}));

const IMG = 'https://cdn.muapi.ai/a.jpg';
const IMG2 = 'https://cdn.muapi.ai/b.jpg';
const AUD = 'https://cdn.muapi.ai/a.mp3';

describe('declared inputs are forwarded', () => {
  let client;
  beforeEach(async () => {
    client = new MuapiClient();
    await client.apiKeyManager.setMuapiKey('test-muapi-key');
    global.fetch = vi.fn(() => Promise.resolve({
      ok: true, status: 200, statusText: 'OK',
      json: () => Promise.resolve({ outputs: ['https://cdn.muapi.ai/out.mp4'] }),
    }));
  });
  const sent = async (method, params) => {
    await client[method](params);
    return JSON.parse(global.fetch.mock.calls[0][1].body).params;
  };

  test('generateVideo sends images_list and audio_url the model declares, drops undeclared keys', async () => {
    const omni = await sent('generateVideo', { model: 'seedance-2-mini-omni-reference', prompt: 'x', images_list: [IMG, IMG2], generate_audio: false, bogus: 1 });
    expect(omni.images_list).toEqual([IMG, IMG2]);
    expect(omni.generate_audio).toBe(false);
    expect(omni.bogus).toBeUndefined();
    expect(omni.model).toBeUndefined();
    global.fetch.mockClear();
    expect((await sent('generateVideo', { model: 'wan2.7-text-to-video', prompt: 'x', audio_url: AUD })).audio_url).toBe(AUD);
  });

  test('keeps zero in a declared array', async () => {
    expect((await sent('generateI2I', { model: 'grok-imagine-image-2-edit', image_url: IMG, prompt: 'x', mask_indexs: [0, 1] })).mask_indexs).toEqual([0, 1]);
  });

  test('generateI2V sends all reference images and quality, with no invented settings', async () => {
    const body = await sent('generateI2V', { model: 'seedance-2-omni-reference', image_url: IMG, images_list: [IMG, IMG2], prompt: 'x', quality: 'basic' });
    expect(body.images_list).toEqual([IMG, IMG2]);
    expect(body.quality).toBe('basic');
    expect(body).not.toHaveProperty('resolution');
    expect(body).not.toHaveProperty('duration');
    expect(body).not.toHaveProperty('aspect_ratio');
  });

  test('generateI2V keeps the effect name', async () => {
    expect((await sent('generateI2V', { model: 'ai-video-effects', image_url: IMG, prompt: 'x', name: 'Cakeify' })).name).toBe('Cakeify');
  });

  test('generateI2I sends quality, and only the settings the caller chose', async () => {
    const body = await sent('generateI2I', { model: 'gpt-image-1.5-edit', images_list: [IMG], prompt: 'x', quality: 'high' });
    expect(body.quality).toBe('high');
    expect(body).not.toHaveProperty('aspect_ratio');
    expect(body).not.toHaveProperty('resolution');
  });

  test('generateI2I sends the upscale factor and no stray settings', async () => {
    const body = await sent('generateI2I', { model: 'topaz-image-upscale', image_url: IMG, upscale_factor: 4 });
    expect(body).toEqual({ image_url: IMG, upscale_factor: 4 });
  });

  test('generateI2I accepts 4:5', async () => {
    expect((await sent('generateI2I', { model: 'gpt-image-1.5-edit', images_list: [IMG], aspect_ratio: '4:5' })).aspect_ratio).toBe('4:5');
  });

  test('a declared `model` input takes the provider version, never our id', async () => {
    const body = await sent('generateI2I', { model: 'topaz-upscale-image-creative', image_url: IMG });
    expect(body.model).toBe('Bloom 2');
    global.fetch.mockClear();
    const video = await sent('processV2V', { model: 'topaz-upscale-video-generative', video_url: IMG });
    expect(video.model).toBe('Starlight Precise 2.6');
  });

  test('generateAvatar forwards the seed only where declared', async () => {
    expect((await sent('generateAvatar', { model: 'ltx-2.3-lipsync', image_url: IMG, audio_url: AUD, seed: 7 })).seed).toBe(7);
    global.fetch.mockClear();
    expect((await sent('generateAvatar', { model: 'veed-lipsync', video_url: IMG, audio_url: AUD, seed: 7 })).seed).toBeUndefined();
  });

  test('audio-driven v2v sends audio_url and mode', async () => {
    const body = await sent('processV2V', { model: 'volcengine-video-to-video-lip-sync', video_url: IMG, audio_url: AUD, mode: 'basic' });
    expect(body).toMatchObject({ audio_url: AUD, mode: 'basic' });
  });

  test('Vidu Q2 background music forces the 4 second duration', async () => {
    expect((await sent('generateVideo', { model: 'vidu-q2-pro-text-to-video', prompt: 'x', duration: 5, bgm: true })).duration).toBe(4);
    global.fetch.mockClear();
    expect((await sent('generateI2V', { model: 'vidu-q2-turbo-image-to-video', image_url: IMG, prompt: 'x', duration: 6, bgm: true })).duration).toBe(4);
    global.fetch.mockClear();
    expect((await sent('generateVideo', { model: 'vidu-q2-pro-text-to-video', prompt: 'x', duration: 5, bgm: false })).duration).toBe(5);
  });

  test('a cloned voice goes to Suno as a voice persona', async () => {
    for (const model of ['suno-create-music', 'suno-extend-music', 'suno-remix-music']) {
      global.fetch.mockClear();
      const body = await sent('generateMusic', { model, prompt: 'la', style: 'pop', audio_url: AUD, persona_id: ' voice-1 ' });
      expect(body).toMatchObject({ persona_id: 'voice-1', persona_model: 'voice_persona' });
    }
    global.fetch.mockClear();
    expect(await sent('generateMusic', { model: 'suno-create-music', style: 'pop' })).not.toHaveProperty('persona_model');
  });
});
