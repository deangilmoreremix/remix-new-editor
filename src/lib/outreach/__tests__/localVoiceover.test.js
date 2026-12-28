// The speech engine is a stand-in here (the real Kokoro model is measured by scripts/bench-local-voice.mjs).
import { describe, it, expect, vi } from 'vitest';
import {
  VOICEOVER_LINES, scriptFromLines, localLanguageSupport, deviceAdvice, cleanRespellings, parseRespellings, respellingsToText, respellingsFor, spokenText,
  cleanProspectRespellings, voiceLocalContacts, retryProfiles, splitSegments, renderSegments, replaceSegment, joinSegments, placementReport,
  clearLocalGreetings, speakLocal, clampSpeed, localVoiceId, sizeNote, LOCAL_MODEL,
} from '../localVoiceover.js';
import { defaultDraft, loadDraft, saveDraft, voiceSummary, speakRequest, voiceSettings, voiceFromCache, cachedVoice, stepErrors, buildCampaignProject } from '../draft.js';
import { resolveLineFor } from '../../editor/personalize/perContact.js';

const profile = (id, firstName, extra = {}) => ({ id, name: firstName, contact: { firstName }, variables: { firstName, ...extra } });

describe('lines and language', () => {
  it('offers a line for name, business, location, product, service, offer and call to action', () => {
    expect(VOICEOVER_LINES.map((l) => l.id)).toEqual(['name', 'business', 'location', 'product', 'service', 'offer', 'cta']);
    expect(scriptFromLines(['name', 'offer'])).toBe('Hi {{firstname}}! Right now there is {{offer}}.');
  });
  it('a line is skipped, not invented, when the prospect lacks the detail', () => {
    expect(resolveLineFor('Hi {{firstname}}! There is {{offer}}.', profile('1', 'Ann'))).toBeNull();
    expect(resolveLineFor('Hi {{firstname}}!', profile('1', 'Ann'))).toBe('Hi Ann!');
  });
  it('is English only and says so for other languages', () => {
    expect(localLanguageSupport('English').ok).toBe(true);
    expect(localLanguageSupport('Spanish')).toMatchObject({ ok: false });
    expect(localLanguageSupport('Spanish').reason).toMatch(/English only.*Spanish/);
  });
  it('speed is clamped to the engine range and unknown voices fall back', () => {
    expect(clampSpeed(9)).toBe(1.5); expect(clampSpeed(0.1)).toBe(0.6); expect(clampSpeed('x')).toBe(1);
    expect(localVoiceId('nope')).toBe('af_heart'); expect(localVoiceId('bm_george')).toBe('bm_george');
  });
});

describe('low-device message', () => {
  it('says what is slow without inventing a speed', () => {
    expect(deviceAdvice({ webAssembly: true, webGpu: true, deviceMemoryGb: 8, cores: 8, indexedDb: true })).toEqual({ level: 'ok', message: '' });
    const slow = deviceAdvice({ webAssembly: true, webGpu: false, deviceMemoryGb: 2, cores: 2, indexedDb: true });
    expect(slow.level).toBe('slow');
    expect(slow.message).toMatch(/under 4 GB/); expect(slow.message).toMatch(/processor/); expect(slow.message).toMatch(/cloned or stock/);
    expect(deviceAdvice({ webAssembly: false }).level).toBe('unsupported');
  });
  it('the size note carries the real size and licence', () => {
    expect(sizeNote()).toContain(`${LOCAL_MODEL.sizeMB} MB`); expect(sizeNote()).toContain('Apache-2.0');
  });
});

describe('respellings', () => {
  it('parse "word = how it sounds", dropping anything that is not plain letters', () => {
    expect(parseRespellings('Nguyen = win\nCholula = cho-loo-la\nbad = <b>x</b>\n= none')).toEqual({ Nguyen: 'win', Cholula: 'cho-loo-la' });
    expect(respellingsToText({ Nguyen: 'win' })).toBe('Nguyen = win');
    expect(cleanRespellings(null)).toEqual({});
  });
  it('a prospect\'s own respelling wins over the campaign list; whole words only, any case', () => {
    const draft = { voice: { respell: { Nguyen: 'win', Ng: 'ing' } }, respell: { a: { Nguyen: 'nwin' } } };
    expect(respellingsFor(draft, 'a')).toEqual({ Nguyen: 'nwin', Ng: 'ing' });
    expect(respellingsFor(draft, 'b').Nguyen).toBe('win');
    expect(spokenText('Hi NGUYEN, hello Nguyens', { Nguyen: 'win' })).toBe('Hi win, hello Nguyens');
  });
  it('keeps only known prospects when cleaning', () => {
    expect(cleanProspectRespellings({ a: { X: 'ex' }, z: { Y: 'why' }, b: {} }, ['a', 'b'])).toEqual({ a: { X: 'ex' } });
  });
  it('survives save and load of the draft', () => {
    const store = {}; const storage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } };
    const d = defaultDraft(); d.voice = { ...d.voice, mode: 'local', respell: { Nguyen: 'win' }, speed: 1.2, localVoice: 'bm_george' }; d.respell = { c1: { Cholula: 'cho-loo-la' } };
    saveDraft(d, storage);
    const back = loadDraft(storage);
    expect(back.voice).toMatchObject({ mode: 'local', respell: { Nguyen: 'win' }, speed: 1.2, localVoice: 'bm_george' });
    expect(back.respell).toEqual({ c1: { Cholula: 'cho-loo-la' } });
  });
});

describe('draft integration', () => {
  const local = () => { const d = defaultDraft(); d.voice = { ...d.voice, mode: 'local', localVoice: 'af_bella', speed: 1.1 }; return d; };
  it('a local request is keyed by (text, voice, speed) and differs from the cloud request', () => {
    const d = local();
    expect(speakRequest(d, 'Hi Ann!')).toEqual({ provider: 'local-kokoro', text: 'Hi Ann!', voice: 'af_bella', speed: 1.1 });
    expect(voiceSettings(d).provider).toBe('local-kokoro');
    const key = (x) => JSON.stringify(speakRequest(x, 'Hi Ann!'));
    const slower = local(); slower.voice.speed = 0.9;
    expect(key(slower)).not.toBe(key(d));
  });
  it('needs no clone, no stock voice and no credits; refuses a non-English greeting', () => {
    const d = local(); d.greeting = 'Hi {{firstname}}'; d.fallbacks = { firstname: 'there' }; d.voice.fallbackUrl = 'https://x/y.wav'; d.video = { url: 'https://x/v.mp4' };
    expect(stepErrors(d, 2)).toEqual([]);
    d.language = 'French';
    expect(stepErrors(d, 2)[0]).toMatch(/English only/);
  });
  it('the published greeting track says which voice made it', () => {
    const d = local(); d.video = { url: 'https://x/v.mp4', duration: 20 }; d.greeting = 'Hi {{firstname}}'; d.fallbacks = { firstname: 'there' }; d.voice.fallbackUrl = 'https://x/y.wav'; d.voice.fallbackDuration = 2;
    d.header = 'Hello'; d.message = 'm'; d.contacts = [{ id: 'a', firstName: 'Ann', email: 'a@b.co', company: 'X' }]; d.cta = { enabled: false };
    const tts = buildCampaignProject(d, {}).tracks.find((t) => t.name === 'Voiceover').items[0].tts;
    expect(tts).toMatchObject({ provider: 'local-kokoro', voice: 'af_bella', speed: 1.1 });
  });
  it('caches by (text, voice, speed): a second run reuses, a changed speed makes new audio', async () => {
    const d = local();
    const make = vi.fn(async () => ({ url: 'https://s/1.wav', duration: 2 }));
    expect((await voiceFromCache(d, 'Hi Ann!', make)).reused).toBe(false);
    expect((await voiceFromCache(d, 'Hi Ann!', make)).reused).toBe(true);
    expect(cachedVoice(d, 'Hi Ann!')).toEqual({ url: 'https://s/1.wav', duration: 2 });
    d.voice.speed = 0.8;
    expect((await voiceFromCache(d, 'Hi Ann!', make)).reused).toBe(false);
    expect(make).toHaveBeenCalledTimes(2);
    expect(clearLocalGreetings(d)).toBe(2); expect(d.voiceCache).toEqual({});
  });
});

describe('batch', () => {
  const draft = { voice: { respell: { Nguyen: 'win' } }, respell: {} };
  const people = [profile('1', 'Ann'), profile('2', 'Nguyen'), profile('3', 'Ann'), profile('4', 'Bo')];
  const run = (over = {}) => voiceLocalContacts({ draft, text: 'Hi {{firstname}}!', profiles: people, resolve: resolveLineFor, generate: async (t) => ({ url: `u/${t}`, duration: 1 }), ...over });

  it('speaks the respelled text, makes repeated names once, and reports progress', async () => {
    const generate = vi.fn(async (t) => ({ url: `u/${t}`, duration: 1 }));
    const onProgress = vi.fn();
    const out = await run({ generate, onProgress });
    expect(generate.mock.calls.map((c) => c[0])).toEqual(['Hi Ann!', 'Hi win!', 'Hi Bo!']);
    expect(out.variants['2']).toMatchObject({ url: 'u/Hi win!', text: 'Hi Nguyen!', spoken: 'Hi win!' });
    expect(out.variants['3'].url).toBe(out.variants['1'].url);
    expect(onProgress).toHaveBeenLastCalledWith({ done: 4, total: 4, name: 'Bo', failed: 0 });
  });
  it('skips a prospect with a missing detail and keeps going', async () => {
    const out = await run({ text: 'Hi {{firstname}}, {{offer}}', profiles: [profile('1', 'Ann', { offer: 'half price' }), profile('2', 'Bo')] });
    expect(Object.keys(out.variants)).toEqual(['1']); expect(out.skipped).toEqual([{ id: '2', name: 'Bo' }]);
  });
  it('retries a failure once, records the one that keeps failing, and finishes the rest', async () => {
    let tries = 0;
    const generate = async (t) => { if (t === 'Hi win!') { tries += 1; throw new Error('model crashed'); } return { url: `u/${t}`, duration: 1 }; };
    const out = await run({ generate });
    expect(tries).toBe(2);
    expect(out.failed).toEqual([{ id: '2', name: 'Nguyen', error: 'model crashed' }]);
    expect(Object.keys(out.variants).sort()).toEqual(['1', '3', '4']);
    expect(retryProfiles(people, out.failed).map((p) => p.id)).toEqual(['2']);
  });
  it('a retry that works the second time is not a failure', async () => {
    let n = 0;
    const out = await run({ generate: async (t) => { if (t === 'Hi Bo!' && !n++) throw new Error('once'); return { url: t, duration: 1 }; } });
    expect(out.failed).toEqual([]); expect(out.variants['4']).toBeTruthy();
  });
  it('stops on cancel and hands back what was finished', async () => {
    const ctl = new AbortController();
    const generate = async (t) => { if (t === 'Hi win!') ctl.abort(); return { url: t, duration: 1 }; };
    const err = await run({ generate, signal: ctl.signal }).catch((e) => e);
    expect(err.name).toBe('AbortError');
    expect(Object.keys(err.partial.variants)).toEqual(['1']);
  });
});

describe('replace one segment', () => {
  const tone = (n) => new Float32Array(n).fill(0.1);
  const synth = vi.fn(async (t) => ({ samples: tone(t.length * 100), sampleRate: 1000 }));
  it('splits into sentences', () => { expect(splitSegments('Hi Ann! I made this for you. Call me')).toEqual(['Hi Ann!', 'I made this for you.', 'Call me']); });
  it('speaks only the replaced segment again and joins with a short gap', async () => {
    const segs = await renderSegments(splitSegments('Hi Ann! Call me.'), synth);
    synth.mockClear();
    const next = await replaceSegment(segs, 1, 'Book a call.', synth);
    expect(synth).toHaveBeenCalledTimes(1); expect(synth).toHaveBeenCalledWith('Book a call.');
    expect(next[0]).toBe(segs[0]); expect(next[1].text).toBe('Book a call.');
    const joined = joinSegments(next, { gapSec: 0.5 });
    expect(joined.samples.length).toBe(next[0].samples.length + 500 + next[1].samples.length);
    expect(joined.durationSec).toBeCloseTo(joined.samples.length / 1000);
  });
  it('refuses empty text or a missing segment', async () => {
    const segs = await renderSegments(['A.'], synth);
    await expect(replaceSegment(segs, 0, '  ', synth)).rejects.toThrow(/what that part should say/);
    await expect(replaceSegment(segs, 3, 'x', synth)).rejects.toThrow(/does not exist/);
  });
});

describe('placement on the recorded video', () => {
  it('fits, warns about the opening pause, and suggests a speed when too long', () => {
    expect(placementReport({ speechSec: 2, videoSec: 20, speechStartSec: 2.5 })).toMatchObject({ start: 0, fits: true, warning: null });
    expect(placementReport({ speechSec: 3, videoSec: 20, speechStartSec: 1 }).warning).toMatch(/opening pause/);
    const long = placementReport({ speechSec: 12, videoSec: 10, speed: 1 });
    expect(long.fits).toBe(false); expect(long.suggestedSpeed).toBeGreaterThan(1);
  });
});

describe('speaking through the shared engine', () => {
  const fakeEngine = (consent = true) => {
    const e = {
      consent, prepared: 0,
      modelState: () => ({ consent: e.consent }), prepare: vi.fn(async () => { e.consent = true; }), cancelAll: vi.fn(),
      synthesize: vi.fn(async () => ({ samples: new Float32Array(2400).fill(0.2), sampleRate: 24000, durationSec: 0.1, fromCache: false })),
      toWav: () => new Blob(['RIFF'], { type: 'audio/wav' }),
    };
    return e;
  };
  it('does not download until the person says yes', async () => {
    const eng = fakeEngine(false);
    await expect(speakLocal({ text: 'Hi', voice: 'af_heart', speed: 1 }, { engine: eng, confirmDownload: async () => false })).rejects.toMatchObject({ name: 'AbortError' });
    expect(eng.prepare).not.toHaveBeenCalled();
    const ok = await speakLocal({ text: 'Hi', voice: 'af_heart', speed: 1 }, { engine: eng, confirmDownload: async ({ sizeMB }) => sizeMB === LOCAL_MODEL.sizeMB });
    expect(ok.durationSec).toBeCloseTo(0.1); expect(eng.prepare).toHaveBeenCalled();
  });
  it('passes the chosen voice and clamped speed, and cancel stops the engine', async () => {
    const eng = fakeEngine(); const ctl = new AbortController();
    await speakLocal({ text: 'Hi', voice: 'zz', speed: 5 }, { engine: eng, signal: ctl.signal });
    expect(eng.synthesize).toHaveBeenCalledWith(expect.objectContaining({ voice: 'af_heart', speed: 1.5, script: 'Hi' }));
    const pre = new AbortController(); pre.abort();
    await expect(speakLocal({ text: 'Hi' }, { engine: eng, signal: pre.signal })).rejects.toMatchObject({ name: 'AbortError' });
  });
});

describe('voiceSummary: the Generate step names the voice that was actually used', () => {
  it('names the free local voice and its chosen speaker, not the unused stock voice', () => {
    expect(voiceSummary({ mode: 'local', localVoice: 'bm_george', stockVoice: 'Wise_Woman' })).toMatch(/^Free local voice \(.*George.*\)$/);
    expect(voiceSummary({ mode: 'local', localVoice: 'nope', stockVoice: 'Wise_Woman' })).toMatch(/^Free local voice \(/);
  });
  it('keeps the clone and stock wording', () => {
    expect(voiceSummary({ mode: 'clone' })).toBe('Your cloned voice');
    expect(voiceSummary({ mode: 'stock', stockVoice: 'Wise_Woman' })).toBe('Wise Woman');
  });
});
