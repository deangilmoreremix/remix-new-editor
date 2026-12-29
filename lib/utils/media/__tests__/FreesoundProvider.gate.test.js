import { describe, it, expect, vi } from 'vitest';
// requestCreator pulls in an XML parser that this test does not need; every test injects its own request.
vi.mock('../../../requestCreator', () => ({ default: () => vi.fn() }));

import FreesoundProvider, { FREESOUND_DISABLED_MESSAGE } from '../FreesoundProvider';
import { ASSET_TYPES } from '../../../constants/media';

const config = (extra = {}) => ({
  name: 'Freesound',
  apiUrl: 'https://freesound.org',
  apiKey: 'k',
  audiosApiPath: '/apiv2/search/text/',
  supportedMedia: [ASSET_TYPES.AUDIO],
  ...extra,
});

const response = { results: [{ id: 3, name: 'Wind.wav', previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/w.mp3' } }] };

describe('FreesoundProvider commercial switch (default off)', () => {
  it('makes no request and says why when the switch is unset', async () => {
    const request = vi.fn();
    const provider = new FreesoundProvider(ASSET_TYPES.AUDIO, config(), request);
    await expect(provider.getAssets({ query: 'wind' })).rejects.toThrow(FREESOUND_DISABLED_MESSAGE);
    expect(request).not.toHaveBeenCalled();
    expect(FREESOUND_DISABLED_MESSAGE).toMatch(/^Freesound is disabled: no commercial agreement/);
  });

  it('stays off for anything but an explicit true', async () => {
    const request = vi.fn();
    const provider = new FreesoundProvider(ASSET_TYPES.AUDIO, config({ commercialEnabled: 'true' }), request);
    await expect(provider.getAssets({ query: 'wind' })).rejects.toThrow(/disabled/);
    expect(request).not.toHaveBeenCalled();
  });

  it('restores the search and results when enabled', async () => {
    const request = vi.fn().mockResolvedValue(response);
    const provider = new FreesoundProvider(ASSET_TYPES.AUDIO, config({ commercialEnabled: true }), request);
    const assets = await provider.getAssets({ query: 'wind' });
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toContain('/apiv2/search/text/?');
    expect(request.mock.calls[0][1].headers.Authorization).toBe('Token k');
    expect(assets).toHaveLength(1);
    expect(assets[0]).toMatchObject({ url: 'https://cdn.freesound.org/w.mp3', type: 'mp3', title: 'Wind' });
  });
});
