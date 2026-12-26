import { describe, it, expect } from 'vitest';
import { audioModels } from '../lib/models.js';
import { AUDIO_TABS, audioPickerEntries } from '../lib/audioModelPicker.js';

describe('audio picker entries', () => {
  const entries = audioPickerEntries(audioModels);
  it('every audio model has a type', () => {
    expect(entries.filter((e) => e.type === null).map((e) => e.id)).toEqual([]);
  });
  it('group sizes', () => {
    const count = Object.fromEntries(AUDIO_TABS.map((t) => [t.id, entries.filter((e) => e.type === t.id).length]));
    expect(count).toEqual({ speech: 8, music: 5, sfx: 3, clone: 2, edit: 6 });
    expect(AUDIO_TABS.map((t) => t.label)).toEqual(['Speech', 'Music', 'SFX', 'Clone', 'Edit']);
  });
  it('unknown model still listed', () => {
    expect(audioPickerEntries([{ id: 'x-new', name: 'X' }])).toMatchObject([{ id: 'x-new', type: null }]);
  });
  it('providers', () => {
    const cases = { minimax: 'minimax', suno: 'suno', lyria: 'google', gemini: 'google', elevenlabs: 'elevenlabs', fish: 'fishaudio', flux: 'blackforest', mmaudio: 'mmaudio' };
    for (const [prefix, provider] of Object.entries(cases)) {
      const found = entries.filter((e) => e.id.startsWith(prefix));
      expect(found.length, prefix).toBeGreaterThan(0);
      for (const e of found) {
        expect(e.family.provider, e.id).toBe(provider);
        expect(e.family.provider_name, e.id).toBeTruthy();
      }
    }
  });
});
