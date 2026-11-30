import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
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

describe('Dubbing Studio pending-job resume', () => {
  const flush = () => new Promise((r) => setTimeout(r, 0));

  const load = async ({ key = 'test-key' } = {}) => {
    vi.resetModules();
    vi.doMock('../lib/clerkEntitlements.js', () => ({ requireEntitlement: async () => true }));
    vi.doMock('../lib/apiKeyManager.js', () => ({ apiKeyManager: { getKey: () => key, getMuapiKey: () => key } }));
    const saved = [];
    vi.doMock('../lib/generationHistory.js', () => ({ saveGeneration: (g) => { saved.push(g); return g; } }));
    const { muapi: m } = await import('../lib/muapi.js');
    const jobs = await import('../lib/pendingJobs.js');
    const studio = await import('../components/DubbingStudio.js');
    return { muapi: m, jobs, studio, saved };
  };

  const startDub = async (container, m, { language = 'French' } = {}) => {
    m.uploadFile = vi.fn(async () => 'https://cdn/source.mp4');
    const input = container.querySelector('[data-testid="dubbing-file-input"]');
    Object.defineProperty(input, 'files', { value: [new File(['x'], 'clip.mp4', { type: 'video/mp4' })], configurable: true });
    URL.createObjectURL = URL.createObjectURL || (() => 'blob:x');
    input.dispatchEvent(new Event('change'));
    await flush();
    container.querySelector('[data-testid="dubbing-language-select"]').value = language;
    container.querySelector('[data-testid="dubbing-language-select"]').dispatchEvent(new Event('change'));
    container.querySelector('[data-testid="dubbing-generate"]').click();
    await flush();
  };

  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = '';
  });

  it('saves the job when the request id arrives and clears it once the dub finishes', async () => {
    const { muapi: m, jobs, studio, saved } = await load();
    let release;
    m.processVideoTool = vi.fn((params) => new Promise((resolve) => {
      params.onRequestId('req-dub-1');
      release = () => resolve({ url: 'https://cdn/dubbed.mp4' });
    }));
    const container = studio.DubbingStudio();
    document.body.appendChild(container);
    await startDub(container, m);

    expect(jobs.getPendingJobs('advanced-dubbing')).toHaveLength(1);
    expect(jobs.getPendingJobs('advanced-dubbing')[0]).toMatchObject({ requestId: 'req-dub-1', historyMeta: { language: 'French' } });

    release();
    await flush();
    expect(jobs.getPendingJobs('advanced-dubbing')).toHaveLength(0);
    expect(saved).toHaveLength(1);
    expect(container.querySelector('[data-testid="dubbing-result"]').hidden).toBe(false);
  });

  it('keeps the job recoverable when the user cancels the wait', async () => {
    const { muapi: m, jobs, studio } = await load();
    m.processVideoTool = vi.fn((params) => new Promise((_, reject) => {
      params.onRequestId('req-dub-2');
      params.signal.addEventListener('abort', () => reject(new Error('Request cancelled by user')));
    }));
    const container = studio.DubbingStudio();
    document.body.appendChild(container);
    await startDub(container, m);
    [...container.querySelectorAll('button')].find((b) => b.textContent === 'Cancel').click();
    await flush();

    expect(jobs.getPendingJobs('advanced-dubbing').map((j) => j.requestId)).toEqual(['req-dub-2']);
    expect(container.querySelector('[data-testid="dubbing-result"]').hidden).toBe(true);
  });

  it('recovers a dub left over from a reload and shows it', async () => {
    const { muapi: m, jobs, studio, saved } = await load();
    jobs.savePendingJob({ requestId: 'req-old', studioType: 'advanced-dubbing', historyMeta: { language: 'German' }, maxAttempts: 120, interval: 2000, submittedAt: Date.now() - 60000 });
    m.pollForResult = vi.fn().mockResolvedValue({ outputs: ['https://cdn/recovered.mp4'] });
    const container = studio.DubbingStudio();
    document.body.appendChild(container);
    await flush();
    await flush();

    expect(m.pollForResult).toHaveBeenCalledWith('req-old', 90, 2000);
    expect(container.querySelector('[data-testid="dubbing-result"]').hidden).toBe(false);
    expect(container.querySelector('[data-testid="dubbing-result"] h2').textContent).toBe('Dubbed into German');
    expect(saved[0]).toMatchObject({ studio: 'advanced-dubbing', url: 'https://cdn/recovered.mp4', parameters: { language: 'German' } });
    expect(jobs.getPendingJobs('advanced-dubbing')).toHaveLength(0);
  });

  it('leaves a pending job alone when no API key is saved', async () => {
    const { muapi: m, jobs, studio } = await load({ key: '' });
    jobs.savePendingJob({ requestId: 'req-keep', studioType: 'advanced-dubbing', historyMeta: { language: 'Hindi' }, maxAttempts: 120, interval: 2000, submittedAt: Date.now() - 1000 });
    m.pollForResult = vi.fn();
    studio.DubbingStudio();
    await flush();

    expect(m.pollForResult).not.toHaveBeenCalled();
    expect(jobs.getPendingJobs('advanced-dubbing')).toHaveLength(1);
  });
});
