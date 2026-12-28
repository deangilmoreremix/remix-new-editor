import { describe, test, expect } from 'vitest';
import { videoSettings } from '../videoSettings.js';

const model = {
  inputs: {
    duration: { minValue: 4, maxValue: 15, default: 5 },
    resolution: { enum: ['720p', '1080p'], default: '720p' },
    aspect_ratio: { enum: ['16:9', '9:16'], default: '16:9' },
  },
};

describe('videoSettings', () => {
  test('keeps a chosen value the model accepts', () => {
    expect(videoSettings(model, { duration: 10, resolution: '1080P', aspect_ratio: '9:16' }))
      .toEqual({ duration: 10, resolution: '1080p', aspect_ratio: '9:16' });
  });

  test('never sends a value the model would reject', () => {
    expect(videoSettings(model, { duration: 30, resolution: '2K', aspect_ratio: '4:5' }))
      .toEqual({ duration: 15, resolution: '720p', aspect_ratio: '16:9' });
    expect(videoSettings({ inputs: { duration: { enum: [5, 10] } } }, { duration: 7, resolution: '2K' }))
      .toEqual({ duration: 5 });
  });
});

test('fits a duration to the step the model declares', () => {
  const m = { inputs: { duration: { minValue: 5, maxValue: 10, step: 5, default: 5 } } };
  expect(videoSettings(m, { duration: 7 }).duration).toBe(5);
  expect(videoSettings(m, { duration: 8 }).duration).toBe(10);
});
