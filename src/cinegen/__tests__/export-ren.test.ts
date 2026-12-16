// REN rows: logic only. The connected proof is the real-browser run in tests/e2e/smart-speech-timeline-rendering.spec.js.
import { describe, expect, it } from 'vitest';
import { fastAudioEligibility } from '../lib/export/fastAudioPath';
import { probeExportCapabilities, normalizeCustomSize } from '../../lib/export/exportCapabilities';
import { cuesToSrt, cuesToVtt, cuesToJson, cuesForSpeech, timecode } from '../../lib/export/sidecars';
import { mixNarration, encodeWav16 } from '../../features/personalization/shared/personalization/localAI/audio/narrationWav';
import { newAudioTrack } from '../../features/personalization/shared/personalization/preview/audioMix';

const video = { inputPath: 'a.mp4', startTime: 0, duration: 12, trimStart: 0, speed: 1, type: 'video', trackKind: 'video' };
const voice = { inputPath: 'v.wav', startTime: 1, duration: 4, trimStart: 0, speed: 1, type: 'audio', trackKind: 'audio' };

describe('Path A eligibility', () => {
  it('accepts an untouched video plus sound', () => expect(fastAudioEligibility([video, voice]).ok).toBe(true));
  it('rejects every picture change with a reason', () => {
    for (const [patch, word] of [[{ trimStart: 1 }, 'trimmed'], [{ speed: 2 }, 'speed'], [{ fx: [{}] }, 'effects'], [{ captions: {} }, 'captions'], [{ opacity: 0.5 }, 'opacity'], [{ startTime: 2 }, '0:00']] as const) {
      const r = fastAudioEligibility([{ ...video, ...patch }, voice]);
      expect(r.ok).toBe(false); expect((r as { reason: string }).reason).toContain(word);
    }
    expect(fastAudioEligibility([video], { overlays: 1 }).ok).toBe(false);
    expect(fastAudioEligibility([video, { ...video, startTime: 3 }]).ok).toBe(false);
    expect(fastAudioEligibility([video, { ...voice, startTime: 11 }]).ok).toBe(false);
  });
});

describe('capabilities', () => {
  it('turns 4K off with the reason and falls back to WebM when only VP9 works', async () => {
    const caps = await probeExportCapabilities(async (c, w) => w <= 1920 && (c === 'avc' || c === 'vp9'));
    expect(caps.preset.high.ok).toBe(false); expect(caps.preset.high.reason).toContain('4K');
    expect(caps.preset.standard.container).toBe('mp4');
    const vp9only = await probeExportCapabilities(async (c) => c === 'vp9');
    expect(vp9only.preset.standard).toMatchObject({ ok: true, container: 'webm' });
  });
  it('custom size is even and bounded', () => {
    expect(normalizeCustomSize(1001, 563)).toMatchObject({ width: 1002, height: 564 });
    expect(normalizeCustomSize(8, 8)).toHaveProperty('error');
    expect(normalizeCustomSize(9000, 100)).toHaveProperty('error');
  });
});

describe('caption files', () => {
  const cues = [{ start: 1, end: 2.5, text: 'Hello & <you>' }, { start: 0, end: 0.9, text: 'First' }];
  it('writes SRT, VTT and JSON in time order', () => {
    expect(cuesToSrt(cues)).toBe('1\n00:00:00,000 --> 00:00:00,900\nFirst\n\n2\n00:00:01,000 --> 00:00:02,500\nHello & <you>\n');
    expect(cuesToVtt(cues)).toContain('00:00:01.000 --> 00:00:02.500\nHello &amp; &lt;you>');
    expect(JSON.parse(cuesToJson(cues)).cues).toHaveLength(2);
    expect(timecode(3723.5, ',')).toBe('01:02:03,500');
  });
  it('cues for a spoken line follow where the clip starts', () => {
    const c = cuesForSpeech({ script: 'Hi Sarah.', words: [{ word: 'Hi', startSec: 0, endSec: 0.3 }, { word: 'Sarah.', startSec: 0.4, endSec: 0.9 }] }, 2);
    expect(c[0].start).toBeCloseTo(2); expect(c[0].end).toBeCloseTo(2.9); expect(c[0].text).toBe('Hi Sarah.');
  });
});

describe('narration WAV placement (same trackWindow the preview uses)', () => {
  it('puts the first sample at the track start', () => {
    const rate = 48000, fps = 30;
    const t = newAudioTrack({ url: 'x', name: 'n', kind: 'voiceover', start: 1.5 } as never);
    const audio = { channels: [new Float32Array(rate).fill(0.5)], sampleRate: rate };
    const { left } = mixNarration([{ track: t, audio }], { fps, durationInFrames: 5 * fps } as never);
    const first = left.findIndex((x) => Math.abs(x) > 0.01);
    expect(first / rate).toBeCloseTo(1.5, 1);
    const blob = encodeWav16(left, left); expect(blob.size).toBe(44 + left.length * 4);
  });
});
