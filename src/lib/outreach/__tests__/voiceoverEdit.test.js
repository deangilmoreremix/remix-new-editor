import { describe, it, expect } from 'vitest';
import { normalizeVoiceovers, voiceoverTracks, newVoiceover, MAX_VOICEOVERS } from '../audioInserts.js';
import { blankEdit, normalizeEdit, hasRenderableEdits, recipeKey, editProject, savedClip } from '../editTools.js';

const main = { src: 'https://x/a.mp4', duration: 20, width: 1920, height: 1080 };

describe('voiceover insertion (recipe)', () => {
  it('keeps only safe sources, clamps volume and time, and caps the list', () => {
    const list = normalizeVoiceovers([
      { src: 'http://insecure/a.wav' }, { src: 'javascript:alert(1)' }, { src: 'https://x/v.wav', at: -4, volume: 9, duration: 3 },
      ...Array.from({ length: 20 }, (_, i) => ({ src: `https://x/${i}.wav` })),
    ]);
    expect(list).toHaveLength(MAX_VOICEOVERS);
    expect(list[0]).toMatchObject({ src: 'https://x/v.wav', at: 0, volume: 1, duration: 3 });
  });
  it('is part of the recipe: it makes Apply edits render, changes the key, and old recipes load with none', () => {
    expect(normalizeEdit({}).audio.voiceovers).toEqual([]);
    const e = { ...blankEdit(), audio: { ...blankEdit().audio, voiceovers: [newVoiceover({ src: 'https://x/v.wav', at: 2, duration: 1.5 })] } };
    expect(hasRenderableEdits(blankEdit(), main)).toBe(false);
    expect(hasRenderableEdits(e, main)).toBe(true);
    expect(recipeKey(e, 'u')).not.toBe(recipeKey(blankEdit(), 'u'));
  });
  it('is an audio track of the timeline project, so the preview and the render play the same mix', () => {
    const e = { ...blankEdit(), audio: { ...blankEdit().audio, voiceovers: [{ id: 'vo-1', src: 'https://x/v.wav', name: 'Hello', at: 2, duration: 1.5, volume: 0.8 }] } };
    const { project } = editProject({ main, edit: normalizeEdit(e) });
    const t = project.tracks.find((x) => x.id === 'track-voiceover');
    expect(t.items[0]).toMatchObject({ src: 'https://x/v.wav', start: 2, end: 3.5, volume: 0.8 });
    expect(voiceoverTracks(normalizeEdit(e), 1)).toEqual([]); // starts after the video ends
  });
  it('an uploaded intro/outro clip is saved with the draft; a local file is not', () => {
    expect(savedClip({ src: 'https://cdn.example/clip.mp4', duration: 4.12345, name: 'Intro' })).toEqual({ src: 'https://cdn.example/clip.mp4', duration: 4.123, name: 'Intro' });
    expect(savedClip({ src: 'blob:http://x/1', duration: 2, name: 'Local' })).toBeNull();
    expect(savedClip(null)).toBeNull();
  });
});
