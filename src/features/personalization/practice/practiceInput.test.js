import { describe, it, expect } from 'vitest';
import { buildPracticeInput, clientProfileFrom } from './practiceInput.js';

const clip = { videoUrl: '/media/demo.mp4', poster: '/p.jpg', title: 'Demo', width: 1920, height: 1080 };
const state = { inputs: { firstName: ' Dana ', company: 'Globex', painPoint: '20% off' }, brand: { accent: '#ff3366', logo: '/logo.png' }, website: 'globex.com' };

describe('buildPracticeInput', () => {
  it('keeps a 4:3 clip at its own size, and applies a preset size only when a shape is picked', () => {
    const wide = buildPracticeInput({ ...clip, width: 1440, height: 1080 }, state);
    expect(wide.settings.width / wide.settings.height).toBeCloseTo(4 / 3, 2);
    const square = buildPracticeInput({ ...clip, width: 1440, height: 1080 }, state, { aspect: '1:1' });
    expect(square.settings.width).toBe(square.settings.height);
  });
  it('maps the sidebar details to the modal client profile', () => {
    expect(clientProfileFrom(state)).toMatchObject({ name: 'Dana', businessName: 'Globex', offer: '20% off', website: 'globex.com' });
  });
  it('builds real preview input on the demo clip with the visitor brand', () => {
    const input = buildPracticeInput(clip, state);
    expect(input.videoUrl).toBe('/media/demo.mp4');
    expect(input.brand.businessName).toBe('Globex');
    expect(input.brand.logoUrl).toBe('/logo.png');
    expect(input.settings.brandColors.primary).toBe('#ff3366');
    expect(input.settings.aspectRatio).toBe('16:9');
    expect(input.settings.layers.length).toBeGreaterThan(0);
  });
  it('keeps a vertical clip vertical and ignores a bad colour', () => {
    const input = buildPracticeInput({ ...clip, width: 1080, height: 1920 }, { ...state, brand: { accent: 'red' } });
    expect(input.settings.aspectRatio).toBe('9:16');
    expect(input.settings.brandColors.primary).toBe('#d9ff00');
  });

  it('applies the Style choices: layout, look, shape, shade, animation, headline, end card', () => {
    const input = buildPracticeInput(clip, state, { layout: 'special-offer', look: 'cinematic', aspect: '1:1', shade: 0.4, animation: 'pop', headline: 'Hello Dana', showEndCard: false });
    const s = input.settings;
    expect(s.layout).toBe('special-offer');
    expect(s.look?.preset).toBe('cinematic');
    expect(s.aspectRatio).toBe('1:1');
    expect(s.brandColors.backgroundDim).toBe(0.4);
    expect(s.showEndCard).toBe(false);
    const headline = s.layers.find((l) => l.kind === 'headline');
    expect(headline.text).toBe('Hello Dana');
    expect(headline.animation).toBe('pop');
  });

  it('uses the clip length, capped, and applies trim and speed without running past the source', () => {
    const long = { ...clip, duration: 15 };
    expect(buildPracticeInput(long, state).settings.durationInFrames).toBe(15 * 30);
    expect(buildPracticeInput({ ...clip, duration: 90 }, state).settings.durationInFrames).toBe(30 * 30);
    const edited = buildPracticeInput(long, state, { trimStart: 5, rate: 2 }).settings;
    expect(edited.videoTrimStart).toBe(5);
    expect(edited.videoRate).toBe(2);
    expect(edited.durationInFrames).toBe(5 * 30); // 10 source seconds left at 2x = 5 output seconds
    expect(buildPracticeInput(long, state, { length: 3 }).settings.durationInFrames).toBe(3 * 30);
    expect(buildPracticeInput(long, state).settings.videoRate).toBeUndefined();
  });

  it('adds the visitor music as a faded track and can mute the demo sound', () => {
    const input = buildPracticeInput(clip, state, { music: { url: 'blob:x', name: 'Song', volume: 0.3 }, videoMuted: true });
    const [track] = input.settings.audioTracks;
    expect(track).toMatchObject({ url: 'blob:x', kind: 'music', volume: 0.3, fadeIn: 1 });
    expect(input.settings.videoMuted).toBe(true);
    expect(buildPracticeInput(clip, state, {}).settings.audioTracks ?? []).toHaveLength(0);
  });

  it('adds a voice-over track and captions from the demo speech', () => {
    const words = [{ text: ' Hello', startMs: 0, endMs: 500 }, { text: ' world', startMs: 500, endMs: 1000 }];
    const input = buildPracticeInput(clip, state, { music: { url: 'blob:m', volume: 0.4 }, voice: { url: 'blob:v' }, captionWords: words });
    expect(input.settings.audioTracks.map((x) => x.kind)).toEqual(['music', 'voiceover']);
    expect(input.settings.captions.enabled).toBe(true);
    expect(input.settings.captions.cues[0].text).toBe('Hello world');
  });

  it('None switches speech captions off, and a trim past all speech leaves no captions', () => {
    const words = [{ text: ' Hello', startMs: 0, endMs: 500 }];
    expect(buildPracticeInput(clip, state, { captionWords: words, captionsOff: true }).settings.captions?.enabled).toBeFalsy();
    const trimmed = buildPracticeInput(clip, state, { captionWords: words, trimStart: 5 }).settings.captions;
    expect(trimmed.enabled).toBe(false);
    expect(trimmed.cues).toEqual([]);
  });
});
