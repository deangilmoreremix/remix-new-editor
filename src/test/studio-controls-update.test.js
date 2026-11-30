// @vitest-environment jsdom
// Switching models in a studio that built its Advanced panel once must show and send the NEW model's settings.
import { describe, test, expect } from 'vitest';
import { createAdvancedControls } from '../lib/studioControls.js';

const topaz = { id: 'topaz', inputs: { upscale_factor: { type: 'integer', title: 'Upscale Factor', enum: [1, 2, 4], default: 2 }, seed: { type: 'integer', title: 'Seed', default: -1 } } };
const volc = { id: 'volc', inputs: { mode: { type: 'string', title: 'Mode', enum: ['lite', 'basic'], default: 'lite' }, separate_vocal: { type: 'boolean', title: 'Separate Vocal', default: false }, seed: { type: 'integer', title: 'Seed', default: -1 } } };
const labels = (c) => [...c.querySelectorAll('label')].map((l) => l.textContent.trim());

describe('createAdvancedControls.update', () => {
  test('draws the new model\'s settings, not the first model\'s', () => {
    const container = document.createElement('div');
    const panel = createAdvancedControls({ model: topaz, container });
    expect(labels(container)).toEqual(['Upscale Factor', 'Seed']);
    panel.update(volc);
    expect(labels(container)).toEqual(['Mode', 'Separate Vocal', 'Seed']);
  });

  test('sends the new model\'s settings and none of the old model\'s', () => {
    const container = document.createElement('div');
    const panel = createAdvancedControls({ model: topaz, container });
    panel.setValue('upscale_factor', 4);
    expect(panel.getPayload().upscale_factor).toBe(4);
    panel.update(volc);
    panel.setValue('mode', 'basic');
    const payload = panel.getPayload();
    expect(payload.mode).toBe('basic');
    expect(payload.upscale_factor).toBeUndefined();
  });

  test('keeps a value that still applies (the seed) and drops one the new model does not allow', () => {
    const container = document.createElement('div');
    const panel = createAdvancedControls({ model: { id: 'a', inputs: { resolution: { type: 'string', enum: ['480p', '720p', '1080p'], default: '480p' }, seed: { type: 'integer', default: -1 } } }, container });
    panel.setValue('resolution', '1080p');
    panel.setValue('seed', 7);
    panel.update({ id: 'b', inputs: { resolution: { type: 'string', enum: ['480p', '720p'], default: '480p' }, seed: { type: 'integer', default: -1 } } });
    expect(panel.getValue('seed')).toBe(7);
    expect(panel.getValue('resolution')).toBe('480p'); // 1080p is not allowed any more, so the new default applies
  });

  test('the studio-owned inputs stay out of the panel and the payload after a switch', () => {
    const container = document.createElement('div');
    const exclude = new Set(['resolution']);
    const panel = createAdvancedControls({ model: { id: 'a', inputs: { resolution: { type: 'string', enum: ['480p', '720p'] }, seed: { type: 'integer', title: 'Seed', default: -1 } } }, container, exclude });
    panel.update({ id: 'b', inputs: { resolution: { type: 'string', enum: ['480p', '720p'], default: '480p' }, seed: { type: 'integer', title: 'Seed', default: -1 }, language: { type: 'string', title: 'Language', enum: ['English', 'Spanish'], default: 'English' } } });
    expect(labels(container)).toEqual(['Seed', 'Language']);
    expect(panel.getPayload().resolution).toBeUndefined();
  });
});
