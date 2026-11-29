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
});
