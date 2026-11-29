// Video-to-video and Video Tools settings match MuAPI's live catalog.
import { describe, test, expect } from 'vitest';
import { v2vModels, videoToolsModels } from '../lib/models.js';
import { isV2VSetting, pickV2VSettings } from '../lib/studioControls.js';
import live from '../lib/muapi/liveModels.json';

const liveByName = new Map(live.models.map((m) => [m.name, m]));
const liveFor = (m) => liveByName.get(m.endpoint || m.id) || liveByName.get(m.id);
// Not drawn as settings: lists of ids, and media inputs (a URL needs an upload picker, not a control).
const LEFT_OUT = new Set(['character_ids', 'audio_ids']);
const isMediaUrl = (key) => /_urls?$|_list$/.test(key);

describe('every setting the live list declares is listed', () => {
  for (const [name, list] of [['video to video', v2vModels], ['Video Tools', videoToolsModels]]) {
    test(name, () => {
      const missing = [];
      for (const m of list) {
        const L = liveFor(m);
        if (!L?.declared) continue;
        for (const key of L.declared) {
          if (LEFT_OUT.has(key) || isMediaUrl(key) || !isV2VSetting(key, L.fields.find((f) => f.name === key))) continue;
          if (!m.inputs?.[key]) missing.push(`${m.id}.${key}`);
        }
      }
      expect(missing).toEqual([]);
    });
  }

  test('values and defaults are ones the live request schema allows', () => {
    for (const m of [...v2vModels, ...videoToolsModels]) {
      const L = liveFor(m);
      if (!L) continue;
      for (const [key, def] of Object.entries(m.inputs || {})) {
        const f = L.fields.find((x) => x.name === key);
        if (!f?.enum || !def.enum) continue;
        const allowed = f.enum.map((v) => String(v).toLowerCase());
        for (const v of def.enum) expect(allowed, `${m.id}.${key}=${v}`).toContain(String(v).toLowerCase());
        if (def.default !== undefined) expect(allowed, `${m.id}.${key} default`).toContain(String(def.default).toLowerCase());
      }
    }
  });

  test('spot checks', () => {
    const tool = (id) => videoToolsModels.find((m) => m.id === id);
    expect(tool('ai-captions').inputs.language.enum).toContain('English');
    expect(tool('ai-captions').inputs.theme.enum).toContain('Hormozi_1');
    expect(v2vModels.find((m) => m.id === 'topaz-video-upscale').inputs.upscale_factor.enum).toEqual([1, 2, 4]);
    expect(v2vModels.find((m) => m.id === 'ai-video-upscaler').inputs.resolution.enum).toEqual(['720p', '1080p', '2k', '4k']);
  });
});

describe('video-to-video settings helpers', () => {
  test('media and prompt fields are never settings', () => {
    for (const k of ['video_url', 'image_url', 'prompt', 'reference_images', 'native_audio']) expect(isV2VSetting(k, {})).toBe(false);
    expect(isV2VSetting('upscale_factor', { type: 'integer' })).toBe(true);
    expect(isV2VSetting('clip', { type: 'video' })).toBe(false);
  });

  test('only this model\'s own, non-empty settings are sent', () => {
    const inputs = { upscale_factor: { type: 'integer' }, language: { type: 'string' }, video_url: { type: 'string' } };
    expect(pickV2VSettings({ model: 'x', upscale_factor: 4, language: '', video_url: 'u', leftover: 1 }, inputs)).toEqual({ upscale_factor: 4 });
    expect(pickV2VSettings({ upscale_factor: 4 }, undefined)).toEqual({});
  });
});
