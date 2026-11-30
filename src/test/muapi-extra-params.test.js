import { describe, test, expect, vi, beforeEach } from 'vitest';
import { MuapiClient } from '../lib/muapi.js';

const sentBody = () => JSON.parse(global.fetch.mock.calls[0][1].body);

describe('extraParams passthrough', () => {
  let client;
  beforeEach(async () => {
    client = new MuapiClient();
    await client.apiKeyManager.setMuapiKey('test-muapi-key');
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ request_id: 'r1' }) }));
    client.pollForResult = vi.fn(async () => ({ url: 'https://cdn.example/out.webm' }));
  });

  test('sends settings the model schema does not list, without replacing the video field', async () => {
    await client.processV2V({
      model: 'video-background-remover',
      video_url: 'https://x/clip.mp4',
      extraParams: { background_color: 'transparent', preserve_audio: false, video_url: 'https://evil/x.mp4' },
    });
    expect(sentBody().params).toMatchObject({ video_url: 'https://x/clip.mp4', background_color: 'transparent', preserve_audio: false });
  });

  test('ignores empty, nested and oddly named values', async () => {
    await client.processV2V({
      model: 'video-background-remover',
      video_url: 'https://x/clip.mp4',
      extraParams: { a: '', b: null, c: { d: 1 }, 'bad key': 'x', ok_one: 3 },
    });
    const p = sentBody().params;
    expect(Object.keys(p).sort()).toEqual(['ok_one', 'video_url']);
  });

  test('text-to-video and image-to-video both send the video settings (generate_audio, camera_fixed)', async () => {
    await client.generateVideo({ model: 'seedance-v1.5-pro-t2v', prompt: 'a fox', extraParams: { generate_audio: false, camera_fixed: true } });
    expect(sentBody().params).toMatchObject({ prompt: 'a fox', generate_audio: false, camera_fixed: true });

    global.fetch.mockClear();
    await client.generateI2V({ model: 'seedance-v1.5-pro-i2v', image_url: 'https://x/a.png', prompt: 'go', extraParams: { generate_audio: false } });
    expect(sentBody().params).toMatchObject({ generate_audio: false });
  });

  test('an end frame goes under the field the model names (last_image), not last_image_url', async () => {
    await client.generateI2V({ model: 'wan2.2-image-to-video', image_url: 'https://x/a.png', prompt: 'go', lastFrameUrl: 'https://x/end.png', last_image_url: 'https://x/end.png' });
    expect(sentBody().params.last_image).toBe('https://x/end.png');
  });

  test('audio and music requests send the model\'s own settings, which used to be dropped', async () => {
    await client.generateAudio({ model: 'elevenlabs-tts-turbo-2-5', prompt: 'hi', speed: 1.1, extraParams: { voice_id: 'v1', stability: 0.3, similarity_boost: 0.9, language_code: 'en' } });
    expect(sentBody().params).toMatchObject({ prompt: 'hi', speed: 1.1, voice_id: 'v1', stability: 0.3, similarity_boost: 0.9, language_code: 'en' });

    global.fetch.mockClear();
    await client.generateMusic({ model: 'suno-add-vocals', prompt: 'x', style: 'pop', extraParams: { vocal_gender: 'female', style_weight: 0.7, title: 'T', negative_tags: 'no drums' } });
    expect(sentBody().params).toMatchObject({ prompt: 'x', style: 'pop', vocal_gender: 'female', style_weight: 0.7, title: 'T', negative_tags: 'no drums' });
  });

  test('extra settings never replace what the client already set', async () => {
    await client.generateAudio({ model: 'elevenlabs-tts-turbo-2-5', prompt: 'real text', speed: 1, extraParams: { prompt: 'evil', speed: 9 } });
    expect(sentBody().params).toMatchObject({ prompt: 'real text', speed: 1 });
  });

  test('MiniMax speech sends the picked Voice as voice_id, unless a Voice ID was typed', async () => {
    await client.generateAudio({ model: 'minimax-speech-2.6-hd', prompt: 'hello', voice: 'female-1', extraParams: { format: 'wav', sample_rate: 44100 } });
    expect(sentBody().params).toMatchObject({ voice_id: 'female-1', format: 'wav', sample_rate: 44100 });

    global.fetch.mockClear();
    await client.generateAudio({ model: 'minimax-speech-2.6-hd', prompt: 'hello', voice: 'female-1', extraParams: { voice_id: 'my-own-voice' } });
    expect(sentBody().params.voice_id).toBe('my-own-voice');

    // Another provider's model never receives a MiniMax voice id.
    global.fetch.mockClear();
    await client.generateAudio({ model: 'elevenlabs-tts-turbo-2-5', prompt: 'hello', voice: 'female-1' });
    expect(sentBody().params.voice_id).toBeUndefined();
  });

  test('flat lists of URLs go through; empty or nested lists do not', async () => {
    await client.generateMusic({ model: 'suno-generate-mashup', prompt: 'x', extraParams: { audios_list: ['https://x/a.mp3', 'https://x/b.mp3'], empty: [], nested: [{ a: 1 }] } });
    const p = sentBody().params;
    expect(p.audios_list).toEqual(['https://x/a.mp3', 'https://x/b.mp3']);
    expect(p.empty).toBeUndefined();
    expect(p.nested).toBeUndefined();
  });

  test('Video Tools and video-to-video requests carry the model\'s new settings as the right types', async () => {
    await client.processVideoTool({ model: 'topaz-video-upscale', video_url: 'https://x/clip.mp4', upscale_factor: 4 });
    expect(sentBody().params).toMatchObject({ video_url: 'https://x/clip.mp4', upscale_factor: 4 });
    expect(typeof sentBody().params.upscale_factor).toBe('number');

    global.fetch.mockClear();
    await client.processVideoTool({ model: 'ai-captions', video_url: 'https://x/clip.mp4', language: 'Spanish', theme: 'Hormozi_2', not_a_setting: 'x' });
    expect(sentBody().params).toMatchObject({ language: 'Spanish', theme: 'Hormozi_2' });
    expect(sentBody().params.not_a_setting).toBeUndefined();

    global.fetch.mockClear();
    await client.processV2V({ model: 'heygen-video-translate', video_url: 'https://x/clip.mp4', extraParams: { language: 'French' } });
    expect(sentBody().params).toMatchObject({ language: 'French' });
  });

  test('the engine version goes out as `model`; the studio\'s own model id never does for those endpoints', async () => {
    // Suno Add Vocals declares a `model` setting (V4 ... V5), so the studio id (suno-add-vocals) must not be sent in its place.
    await client.generateAudio({ model: 'suno-add-vocals', prompt: 'x', extraParams: { model: 'V4' } });
    expect(sentBody().params.model).toBe('V4');

    global.fetch.mockClear();
    await client.generateAudio({ model: 'suno-add-vocals', prompt: 'x' });
    expect(sentBody().params.model).toBeUndefined();

    global.fetch.mockClear();
    await client.generateMusic({ model: 'suno-create-music', prompt: 'x', style: 'pop', extraParams: { model: 'V6_MINI', title: 'T' } });
    expect(sentBody().params).toMatchObject({ model: 'V6_MINI', title: 'T' });

    // An endpoint with no model setting keeps receiving the model id, as before.
    global.fetch.mockClear();
    await client.generateAudio({ model: 'elevenlabs-tts-turbo-2-5', prompt: 'hi' });
    expect(sentBody().params.model).toBe('elevenlabs-tts-turbo-2-5');
  });

  test('avatar requests carry the model\'s own settings (they were dropped before)', async () => {
    await client.generateAvatar({ model: 'infinitetalk-image-to-video', image_url: 'https://x/a.png', audio_url: 'https://x/a.mp3', prompt: 'hi', resolution: '720p', not_a_setting: 'x' });
    expect(sentBody().params).toMatchObject({ image_url: 'https://x/a.png', audio_url: 'https://x/a.mp3', resolution: '720p' });
    expect(sentBody().params.not_a_setting).toBeUndefined();

    global.fetch.mockClear();
    await client.generateAvatar({ model: 'ltx-2.3-lipsync', image_url: 'https://x/a.png', audio_url: 'https://x/a.mp3', resolution: '1080p', seed: 42 });
    expect(sentBody().params).toMatchObject({ resolution: '1080p', seed: 42 });

    // A setting never replaces a field the client already set.
    global.fetch.mockClear();
    await client.generateAvatar({ model: 'ltx-2.3-lipsync', image_url: 'https://x/a.png', audio_url: 'https://x/a.mp3', extraParams: { audio_url: 'https://evil/x.mp3' } });
    expect(sentBody().params.audio_url).toBe('https://x/a.mp3');
  });

  test('lip sync requests carry Volcengine\'s own mode and switches, which were dropped before', async () => {
    await client.processLipSync({ model: 'volcengine-video-to-video-lip-sync', video_url: 'https://x/a.mp4', audio_url: 'https://x/a.mp3', mode: 'basic', separate_vocal: true, align_audio: false, templ_start_seconds: 2.5 });
    expect(sentBody().params).toMatchObject({ mode: 'basic', separate_vocal: true, align_audio: false, templ_start_seconds: 2.5 });

    global.fetch.mockClear();
    await client.processLipSync({ model: 'omnihuman-1-5', image_url: 'https://x/a.png', audio_url: 'https://x/a.mp3', pe_fast_mode: true });
    expect(sentBody().params.pe_fast_mode).toBe(true);
  });
});
