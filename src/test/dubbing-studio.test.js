import { describe, it, expect, vi, afterEach } from 'vitest';
import { muapi } from '../lib/muapi.js';
import { getDubbingLanguages } from '../components/DubbingStudio.js';
import { STUDIO_ROUTES } from '../lib/studioRoutes.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Dubbing Studio', () => {
  it('offers the full translate language list, with Spanish available', () => {
    const languages = getDubbingLanguages();
    expect(languages.length).toBeGreaterThan(100);
    expect(languages).toContain('Spanish');
    expect(new Set(languages).size).toBe(languages.length);
  });

  it('is registered as a Video studio', () => {
    expect(STUDIO_ROUTES['advanced-dubbing']).toMatchObject({ label: 'Dubbing Studio', category: 'Video' });
  });
});

describe('processVideoTool with the translate model', () => {
  it('sends the chosen target language to the API', async () => {
    vi.spyOn(muapi, '_requireMuapiKey').mockImplementation(() => {});
    vi.spyOn(muapi, '_getMuapiHeaders').mockReturnValue({ 'Content-Type': 'application/json' });
    vi.spyOn(muapi, 'validateResponse').mockImplementation(() => {});
    vi.spyOn(muapi, 'pollForResult').mockResolvedValue({ outputs: ['https://cdn/dubbed.mp4'] });
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ request_id: 'req-1' }) }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await muapi.processVideoTool({
      model: 'heygen-video-translate',
      video_url: 'https://cdn/source.mp4',
      language: 'French',
    });

    expect(res.url).toBe('https://cdn/dubbed.mp4');
    const sent = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(sent.endpoint).toBe('heygen-video-translate');
    expect(sent.params).toMatchObject({ video_url: 'https://cdn/source.mp4', language: 'French' });
  });
});
