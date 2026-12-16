// generateI2I: what actually goes over the wire for image-editing models.
// Found by driving the Edit Studio in a browser against a fake muapi: the
// shared client dropped extra images, dropped the second image of four tools,
// and rejected values the models themselves declare (1k, auto, 4:5).

import { describe, test, expect, vi, beforeEach, afterEach } from 'vitest';
import { MuapiClient } from '../lib/muapi.js';
import { EffectParamError } from '../lib/effectParamValidator.js';

vi.mock('../lib/supabase.js', () => ({ uploadFileToStorage: vi.fn() }));

const A = 'https://cdn.example.com/a.png';
const B = 'https://cdn.example.com/b.png';
const C = 'https://cdn.example.com/c.png';

describe('generateI2I payload for editing models', () => {
  let client;
  let sent;

  beforeEach(async () => {
    sent = [];
    // The fake answers a submit with a finished result, so no polling happens.
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      sent.push(JSON.parse(init.body));
      return { ok: true, status: 200, json: async () => ({ outputs: ['https://cdn.example.com/out.png'] }), text: async () => '' };
    }));
    client = new MuapiClient();
    await client.apiKeyManager.setMuapiKey('test-muapi-key');
  });
  afterEach(() => vi.unstubAllGlobals());

  const payload = () => sent[0].params;

  describe('images', () => {
    test('a multi-image model gets every image in images_list', async () => {
      await client.generateI2I({ model: 'seedream-5.0-edit', images_list: [A, B, C], prompt: 'merge' });
      expect(sent[0].endpoint).toBe('seedream-5.0-edit');
      expect(payload().images_list).toEqual([A, B, C]);
    });

    test('a multi-image model still works with a single image_url', async () => {
      await client.generateI2I({ model: 'seedream-5.0-edit', image_url: A, prompt: 'x' });
      expect(payload().images_list).toEqual([A]);
    });

    test('a single-image model sends only the first image, under its own field', async () => {
      await client.generateI2I({ model: 'gpt4o-edit', images_list: [A, B], prompt: 'x' });
      expect(payload().image_url).toBe(A);
      expect(payload().images_list).toBeUndefined();
    });

    test('empty entries in images_list are ignored', async () => {
      await client.generateI2I({ model: 'nano-banana-2-edit', images_list: [A, '', null, B], prompt: 'x' });
      expect(payload().images_list).toEqual([A, B]);
    });
  });

  describe('second images that some tools need', () => {
    test.each([
      ['ai-object-eraser', 'mask_image_url'],
      ['ai-dress-change', 'garment_image_url'],
      ['ai-image-face-swap', 'swap_url'],
      ['add-image-watermark', 'watermark_image_url'],
    ])('%s forwards %s', async (model, key) => {
      await client.generateI2I({ model, image_url: A, [key]: B });
      expect(payload()[key]).toBe(B);
    });

    test('the person image of Change Dress goes under the model\'s own field', async () => {
      await client.generateI2I({ model: 'ai-dress-change', image_url: A, garment_image_url: B });
      expect(payload().model_image_url).toBe(A);
    });
  });

  describe('values the model itself declares', () => {
    test('Nano Banana 2 resolution and aspect ratio are sent as declared', async () => {
      await client.generateI2I({ model: 'nano-banana-2-edit', image_url: A, prompt: 'x', aspect_ratio: 'auto', resolution: '1k' });
      expect(payload().aspect_ratio).toBe('auto');
      expect(payload().resolution).toBe('1k');
    });

    test('Nano Banana Effects accepts its own "Auto" aspect ratio', async () => {
      await client.generateI2I({ model: 'nano-banana-effects', image_url: A, name: '3D Figurine', aspect_ratio: 'Auto' });
      expect(payload().aspect_ratio).toBe('Auto');
      expect(payload().name).toBe('3D Figurine');
    });

    test('Nano Banana 2 output format jpg is not mistaken for a video container', async () => {
      await client.generateI2I({ model: 'nano-banana-2-edit', image_url: A, prompt: 'x', output_format: 'jpg' });
      expect(payload().output_format).toBe('jpg');
    });

    test('SeedVR2 accepts its own resolutions', async () => {
      await client.generateI2I({ model: 'seedvr2-image-upscale', image_url: A, resolution: '4k' });
      expect(payload().resolution).toBe('4k');
    });

    test('a value the model does not list is still rejected', async () => {
      await expect(client.generateI2I({ model: 'nano-banana-2-edit', image_url: A, prompt: 'x', aspect_ratio: '99:1' }))
        .rejects.toBeInstanceOf(EffectParamError);
      expect(sent).toHaveLength(0);
    });

    test('a model that declares no aspect ratios still rejects an unknown one', async () => {
      await expect(client.generateI2I({ model: 'ai-background-remover', image_url: A, aspect_ratio: 'bogus' }))
        .rejects.toBeInstanceOf(EffectParamError);
    });
  });
});
