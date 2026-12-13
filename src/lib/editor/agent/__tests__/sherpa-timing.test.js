import { beforeEach, describe, expect, it, vi } from 'vitest';

const run = vi.fn();
vi.mock('../../ml/mlClient.js', () => ({ runSherpaTask: (...a) => run(...a) }));
const { buildTtsTiming } = await import('../speechTiming.js');

const speech = (sec = 4, sr = 16000) => { const a = new Float32Array(sec * sr); for (let i = Math.floor(0.3 * sr); i < Math.floor((sec - 0.3) * sr); i++) a[i] = 0.3 * Math.sin(i / 20); return { samples: a, sampleRate: sr }; };
const heard = { segments: [{ start: 0.3, end: 3.5, text: '欢迎光临', lang: 'zh', tokens: [{ t: '欢', at: 0.4 }, { t: '迎', at: 0.9 }, { t: '光', at: 1.6 }, { t: '临', at: 2.1 }] }], ms: 3 };

describe('buildTtsTiming with sherpa', () => {
  beforeEach(() => { run.mockReset(); run.mockResolvedValue(heard); });
  it('uses SenseVoice word times for Chinese once the person has agreed to that model', async () => {
    globalThis.localStorage?.setItem?.('remix.sherpa.ok:sensevoice', '1');
    if (!globalThis.localStorage) { const m = new Map(); globalThis.localStorage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }; globalThis.localStorage.setItem('remix.sherpa.ok:sensevoice', '1'); }
    const t = await buildTtsTiming({ url: 'x', script: '欢迎光临', language: 'zh', decodeAudio: async () => speech() });
    expect(run).toHaveBeenCalled();
    expect(t.source).toBe('transcribed');
    expect(t.verified).toBe(true);
    expect(t.words.map((w) => w.word).join('')).toBe('欢迎光临');
    globalThis.localStorage.removeItem('remix.sherpa.ok:sensevoice');
  });
  it('never asks or downloads: without that consent the timing stays estimated and the engine is not called', async () => {
    globalThis.localStorage?.removeItem?.('remix.sherpa.ok:sensevoice');
    const t = await buildTtsTiming({ url: 'x', script: '欢迎光临', language: 'zh', decodeAudio: async () => speech() });
    expect(run).not.toHaveBeenCalled();
    expect(t.source).toBe('estimated');
  });
});
