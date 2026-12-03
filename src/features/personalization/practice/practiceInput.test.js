import { describe, it, expect } from 'vitest';
import { buildPracticeInput, clientProfileFrom } from './practiceInput.js';

const clip = { videoUrl: '/media/demo.mp4', poster: '/p.jpg', title: 'Demo', width: 1920, height: 1080 };
const state = { inputs: { firstName: ' Dana ', company: 'Globex', offer: '20% off' }, brand: { accent: '#ff3366', logo: '/logo.png' }, website: 'globex.com' };

describe('buildPracticeInput', () => {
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
});
