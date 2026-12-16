import { describe, expect, it } from 'vitest';
import { chooseSpeechEngine, initialModelState, modelReducer, type ModelEvent, type ModelState } from '../voiceState';
import { initialRecorderState, pickMimeType, recorderReducer, type RecorderEvent, extensionFor, fmtDuration } from '../recorderState';
import { createBargeInDetector, describeMicError, levelFromTimeDomain, needsTextFallback, pickRecognitionEngine } from '../micState';

const run = (s: ModelState, ...ev: ModelEvent[]) => ev.reduce(modelReducer, s);

describe('model download state machine (Kokoro / Whisper)', () => {
  const probed = run(initialModelState, { type: 'probe', supported: true, cached: false });
  it('starts idle and never downloads by itself', () => {
    expect(probed).toMatchObject({ status: 'idle', cached: false, progress: 0 });
  });
  it('first request asks for consent; confirm starts the download; progress is monotonic; ready marks it cached', () => {
    const s1 = run(probed, { type: 'request-download' });
    expect(s1.status).toBe('consent-needed');
    const s2 = run(s1, { type: 'confirm' }, { type: 'progress', fraction: 0.4 }, { type: 'progress', fraction: 0.2 });
    expect(s2).toMatchObject({ status: 'downloading', progress: 0.4 });
    expect(run(s2, { type: 'ready' })).toMatchObject({ status: 'ready', cached: true, progress: 1 });
  });
  it('confirm without a consent request does nothing (cannot skip the dialog)', () => {
    expect(run(probed, { type: 'confirm' }).status).toBe('idle');
  });
  it('decline returns to idle; cancel mid-download returns to idle with 0 progress', () => {
    expect(run(probed, { type: 'request-download' }, { type: 'decline' }).status).toBe('idle');
    expect(run(probed, { type: 'request-download' }, { type: 'confirm' }, { type: 'progress', fraction: 0.5 }, { type: 'cancel' })).toMatchObject({ status: 'idle', progress: 0 });
  });
  it('an already cached model loads without a consent step', () => {
    const cached = run(initialModelState, { type: 'probe', supported: true, cached: true });
    expect(run(cached, { type: 'request-download' }).status).toBe('downloading');
  });
  it('failure -> error -> retry asks for consent again; remove clears the cache flag', () => {
    const err = run(probed, { type: 'request-download' }, { type: 'confirm' }, { type: 'fail', message: 'network' });
    expect(err).toMatchObject({ status: 'error', error: 'network' });
    expect(run(err, { type: 'request-download' }).status).toBe('consent-needed');
    expect(run(initialModelState, { type: 'ready' }, { type: 'removed' })).toMatchObject({ status: 'idle', cached: false });
  });
  it('unsupported is terminal', () => {
    const u = run(initialModelState, { type: 'probe', supported: false, cached: false });
    expect(u.status).toBe('unsupported');
    expect(run(u, { type: 'request-download' }, { type: 'confirm' }).status).toBe('unsupported');
  });
  it('speech engine: Kokoro voice only when Kokoro is ready, else browser, else none', () => {
    expect(chooseSpeechEngine({ voiceEngine: 'kokoro', kokoroReady: true, hasSynthesis: true })).toBe('kokoro');
    expect(chooseSpeechEngine({ voiceEngine: 'kokoro', kokoroReady: false, hasSynthesis: true })).toBe('browser');
    expect(chooseSpeechEngine({ voiceEngine: 'browser', kokoroReady: true, hasSynthesis: true })).toBe('browser');
    expect(chooseSpeechEngine({ voiceEngine: 'browser', kokoroReady: false, hasSynthesis: false })).toBe('none');
  });
});

const rr = (...ev: RecorderEvent[]) => ev.reduce(recorderReducer, initialRecorderState);
describe('recorder state machine', () => {
  it('idle -> requesting -> recording -> paused -> recording -> stopped', () => {
    expect(rr({ type: 'request' }).status).toBe('requesting');
    expect(rr({ type: 'request' }, { type: 'granted' }).status).toBe('recording');
    expect(rr({ type: 'request' }, { type: 'granted' }, { type: 'pause' }).status).toBe('paused');
    expect(rr({ type: 'request' }, { type: 'granted' }, { type: 'pause' }, { type: 'resume' }).status).toBe('recording');
    expect(rr({ type: 'request' }, { type: 'granted' }, { type: 'pause' }, { type: 'stop' }, { type: 'finished' }).status).toBe('stopped');
  });
  it('ignores illegal transitions (pause while idle, resume while recording, double granted)', () => {
    expect(rr({ type: 'pause' }).status).toBe('idle');
    expect(rr({ type: 'request' }, { type: 'granted' }, { type: 'resume' }).status).toBe('recording');
    expect(rr({ type: 'request' }, { type: 'request' }).status).toBe('requesting');
  });
  it('failure keeps the message; a new request clears it', () => {
    const e = rr({ type: 'request' }, { type: 'fail', message: 'denied' });
    expect(e).toEqual({ status: 'error', error: 'denied' });
    expect(recorderReducer(e, { type: 'request' })).toEqual({ status: 'requesting', error: null });
  });
  it('mime selection prefers webm/opus then ogg, and tolerates none', () => {
    expect(pickMimeType((t) => t.startsWith('audio/webm'))).toBe('audio/webm;codecs=opus');
    expect(pickMimeType((t) => t.includes('ogg'))).toBe('audio/ogg;codecs=opus');
    expect(pickMimeType(() => false)).toBe('');
    expect(pickMimeType()).toBe('');
    expect(extensionFor('audio/ogg;codecs=opus')).toBe('ogg');
    expect(fmtDuration(65_400)).toBe('1:05');
  });
});

describe('microphone helpers', () => {
  it('level: silence is 0, loud is clamped to 1', () => {
    expect(levelFromTimeDomain(new Uint8Array(512).fill(128))).toBe(0);
    expect(levelFromTimeDomain(Uint8Array.from({ length: 512 }, (_, i) => (i % 2 ? 255 : 0)))).toBe(1);
    expect(levelFromTimeDomain(Uint8Array.from({ length: 512 }, (_, i) => 128 + Math.round(20 * Math.sin(i / 3))))).toBeGreaterThan(0.1);
    expect(levelFromTimeDomain([])).toBe(0);
  });
  it('error mapping: denied -> permission denied; busy / missing device keep permission unknown', () => {
    expect(describeMicError({ name: 'NotAllowedError' })).toMatchObject({ permission: 'denied' });
    expect(describeMicError({ error: 'not-allowed' })).toMatchObject({ permission: 'denied' });
    expect(describeMicError({ name: 'NotFoundError' }).permission).toBeNull();
    expect(describeMicError({ name: 'NotReadableError' }).message).toMatch(/busy/);
    expect(describeMicError({ error: 'network' }).message).toMatch(/network/);
  });
  it('text fallback when unsupported or denied, not when merely un-prompted', () => {
    expect(needsTextFallback({ permission: 'denied', supported: true })).toBe(true);
    expect(needsTextFallback({ permission: 'unsupported', supported: true })).toBe(true);
    expect(needsTextFallback({ permission: 'prompt', supported: false })).toBe(true);
    expect(needsTextFallback({ permission: 'prompt', supported: true })).toBe(false);
    expect(needsTextFallback({ permission: 'granted', supported: true })).toBe(false);
  });
  it('engine choice: Web Speech default, Whisper when preferred+ready or when Web Speech is missing', () => {
    expect(pickRecognitionEngine({ webSpeech: true, whisperReady: false, preferWhisper: false, hasMic: true })).toBe('web-speech');
    expect(pickRecognitionEngine({ webSpeech: true, whisperReady: true, preferWhisper: true, hasMic: true })).toBe('whisper');
    expect(pickRecognitionEngine({ webSpeech: true, whisperReady: true, preferWhisper: false, hasMic: true })).toBe('web-speech');
    expect(pickRecognitionEngine({ webSpeech: false, whisperReady: true, preferWhisper: false, hasMic: true })).toBe('whisper');
    expect(pickRecognitionEngine({ webSpeech: false, whisperReady: false, preferWhisper: false, hasMic: true })).toBe('none');
    expect(pickRecognitionEngine({ webSpeech: true, whisperReady: true, preferWhisper: true, hasMic: false })).toBe('none');
  });
  it('barge-in needs sustained loud input while the customer is speaking', () => {
    const d = createBargeInDetector(0.2, 3);
    expect([d(0.5, false), d(0.5, false), d(0.5, false)]).toEqual([false, false, false]);
    expect([d(0.5, true), d(0.5, true)]).toEqual([false, false]);
    expect(d(0.1, true)).toBe(false); // dip resets the run
    expect([d(0.5, true), d(0.5, true), d(0.5, true)]).toEqual([false, false, true]);
  });
});
