// The six Audio Studio stub models now list the settings MuAPI's live API takes.
import { describe, test, expect } from 'vitest';
import { audioModels } from '../lib/models.js';
import { modelHasField, hardcodedAudioKeys } from '../lib/audioStudioFields.js';
import live from '../lib/muapi/liveModels.json';

const liveByName = new Map(live.models.map((m) => [m.name, m]));
const STUBS = ['minimax-speech-2.6-turbo', 'minimax-speech-2.6-hd', 'minimax-voice-clone', 'suno-create-music', 'suno-extend-music', 'suno-remix-music'];
const byId = (id) => audioModels.find((m) => m.id === id);

// Declared by the live model list but left out on purpose (see the patch block at the end of src/lib/models.js).
const LEFT_OUT = new Set([
  'prompt', 'style', 'duration', 'speed', 'pitch', 'model', // the studio draws these itself, or they clash with its own keys
  'audio_url', 'audios_list', 'videos_list', 'audio_urls', 'video_urls', // the studio has its own uploaders
]);

describe('stub audio models list their live settings', () => {
  for (const id of STUBS) {
    test(id, () => {
      const m = byId(id);
      const L = liveByName.get(m.endpoint || id);
      expect(L, `${id} is in the live catalog`).toBeTruthy();
      expect(m.inputs, `${id} has inputs`).toBeTruthy();

      // Every setting we show is a real field of the model, with allowed values and a default that is allowed.
      for (const [key, def] of Object.entries(m.inputs)) {
        const f = L.fields.find((x) => x.name === key);
        expect(f, `${id}.${key} is in the request schema`).toBeTruthy();
        if (f.enum) {
          for (const v of def.enum) expect(f.enum, `${id}.${key}=${v}`).toContain(v);
          if (def.default !== undefined) expect(f.enum).toContain(def.default);
        }
        if (def.minValue !== undefined) {
          expect(def.minValue).toBeGreaterThanOrEqual(f.min);
          expect(def.maxValue).toBeLessThanOrEqual(f.max);
        }
      }
      // Every setting the live list declares is shown, except the ones left out on purpose.
      const missing = L.declared.filter((n) => !LEFT_OUT.has(n) && !m.inputs[n]);
      expect(missing).toEqual([]);
    });
  }

  test('numeric 0 to 1 settings can be moved in small steps', () => {
    expect(byId('suno-create-music').inputs.style_weight).toMatchObject({ type: 'float', minValue: 0, maxValue: 1, step: 0.05 });
    expect(byId('minimax-voice-clone').inputs.accuracy.step).toBe(0.05);
  });

  test('MiniMax Emotion now shows in the studio, but Pitch (a different scale) does not', () => {
    const m = byId('minimax-speech-2.6-hd');
    expect(modelHasField(m, 'emotion')).toBe(true);
    expect(modelHasField(m, 'pitch')).toBe(false);
    // The studio draws these itself, so the generic renderer must skip them.
    expect(hardcodedAudioKeys(m)).toEqual(expect.arrayContaining(['emotion', 'pitch', 'speed']));
  });

  test('voice clone asks for the sample text the live endpoint requires', () => {
    expect(byId('minimax-voice-clone').hasPrompt).toBe(true);
  });
});
