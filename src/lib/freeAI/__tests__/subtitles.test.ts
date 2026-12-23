import { describe, expect, it } from 'vitest';
import { concatAudio, encodeWav, segmentsFromChunks, segmentsFromText, splitSentences, timecode, toMono16k, toSrt, toVtt } from '../subtitles';
import { buildTranscript } from '../media';
import { createTimedWhisperEngine } from '../whisperTimed.core';

describe('SRT and VTT', () => {
  const segs = [{ start: 0, end: 2.5, text: 'Hello there.' }, { start: 2.4, end: 3, text: 'Second --> line' }, { start: 3, end: 3, text: '  ' }];
  it('formats timecodes', () => {
    expect(timecode(3661.5, ',')).toBe('01:01:01,500');
    expect(timecode(0.004, '.')).toBe('00:00:00.004');
  });
  it('writes valid SRT: numbered, no overlap, empty cues dropped', () => {
    expect(toSrt(segs)).toBe('1\n00:00:00,000 --> 00:00:02,500\nHello there.\n\n2\n00:00:02,500 --> 00:00:03,000\nSecond --> line\n');
  });
  it('writes VTT with header, dot separators and no raw arrow inside cue text', () => {
    const v = toVtt(segs);
    expect(v.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:02.500\nHello there.')).toBe(true);
    expect(v).toContain('Second - > line');
  });
  it('builds cues from timed chunks and from untimed text', () => {
    expect(segmentsFromChunks([{ text: ' Hi', timestamp: [0, 1] }, { text: ' there', timestamp: [1, null] }], 5).map((s) => [s.start, s.end])).toEqual([[0, 1], [1, 4]]);
    const t = segmentsFromText('One short one. Two short two.', 10);
    expect(t).toHaveLength(2);
    expect(t[1].end).toBeCloseTo(10, 1);
    const r = buildTranscript('One. Two.', undefined, 6);
    expect(r.approximateTimes).toBe(true);
    expect(buildTranscript('Hi', [{ text: 'Hi', timestamp: [0, 1] }], 6).approximateTimes).toBe(false);
  });
});

describe('audio helpers', () => {
  it('encodes a valid mono 16-bit WAV', () => {
    const buf = encodeWav(new Float32Array([0, 0.5, -0.5, 1]), 24000);
    const v = new DataView(buf);
    expect(String.fromCharCode(...new Uint8Array(buf.slice(0, 4)))).toBe('RIFF');
    expect(String.fromCharCode(...new Uint8Array(buf.slice(8, 12)))).toBe('WAVE');
    expect(v.getUint32(24, true)).toBe(24000);
    expect(v.getUint32(40, true)).toBe(8);
    expect(buf.byteLength).toBe(44 + 8);
    expect(v.getInt16(46, true)).toBe(16383);
  });
  it('joins pieces with a gap, splits sentences and resamples to 16 kHz', () => {
    expect(concatAudio([new Float32Array(10), new Float32Array(5)], 100, 0.1).length).toBe(25);
    expect(splitSentences('One. Two! Three?')).toEqual(['One.', 'Two!', 'Three?']);
    expect(splitSentences('x'.repeat(500), 200)).toHaveLength(3);
    expect(toMono16k([new Float32Array(48000), new Float32Array(48000)], 48000).length).toBe(16000);
  });
});

describe('timed whisper worker protocol', () => {
  it('asks for timestamps and returns chunks', async () => {
    const out: any[] = [];
    const asr = Object.assign(async (_a: unknown, opts: any) => ({ text: ' Hello world ', chunks: opts.return_timestamps ? [{ text: ' Hello', timestamp: [0, 0.5] }, { text: ' world', timestamp: [0.5, null] }] : undefined }), { dispose: async () => {} });
    const T: any = { env: { backends: { onnx: { wasm: {} } } }, pipeline: async () => asr };
    const e = createTimedWhisperEngine(async () => T, (m) => out.push(m), () => 0);
    await e.handle({ type: 'load', id: 1, repo: 'Xenova/whisper-tiny.en', device: 'wasm', expectedBytes: 1 });
    await e.handle({ type: 'transcribe', id: 2, audio: new Float32Array(10) });
    const t = out.find((m) => m.type === 'text');
    expect(t.text).toBe('Hello world');
    expect(t.chunks).toEqual([{ text: ' Hello', timestamp: [0, 0.5] }, { text: ' world', timestamp: [0.5, null] }]);
    await e.handle({ type: 'transcribe', id: 3, audio: new Float32Array(1) });
    await e.handle({ type: 'unload', id: 4 });
    await e.handle({ type: 'transcribe', id: 5, audio: new Float32Array(1) });
    expect(out.at(-1)).toMatchObject({ type: 'error', message: 'Whisper is not loaded.' });
  });
});
