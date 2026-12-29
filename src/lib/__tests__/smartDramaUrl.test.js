import { afterEach, describe, expect, it, vi } from 'vitest';
import { smartDramaUrl } from '../smartDramaUrl.js';

describe('smartDramaUrl', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('gives the https address for the SmartDrama routes only', () => {
    vi.stubEnv('VITE_SMARTDRAMA_URL', 'https://smartdrama.smartvid.app');
    expect(smartDramaUrl('microdrama')).toBe('https://smartdrama.smartvid.app/');
    expect(smartDramaUrl('microdrama-studio')).toBe('https://smartdrama.smartvid.app/');
    expect(smartDramaUrl('video')).toBe('');
  });

  it('stays in the app when the setting is empty or not https', () => {
    for (const value of ['', 'http://smartdrama.smartvid.app', 'smartdrama.smartvid.app']) {
      vi.stubEnv('VITE_SMARTDRAMA_URL', value);
      expect(smartDramaUrl('microdrama')).toBe('');
    }
  });
});
