/**
 * Voiceover (Kokoro) and captions (Whisper) helpers. Both run in a browser worker, ask before downloading, can be
 * cancelled, and release their memory. Voiceover returns a WAV Blob; transcription returns SRT and VTT text.
 * Without a usable device they refuse with a plain reason instead of calling any hosted service.
 */
import { assessCompatibility, detectBrowserCapabilities, fmtBytes, type BrowserCaps, type Device } from '../smartsales/browserAI/capabilities';
import { isCached } from '../smartsales/browserAI/cache';
import { KokoroClient } from '../smartsales/browserAI/kokoroClient';
import { KOKORO_MODEL, KOKORO_VOICE_IDS, WHISPER_MODEL } from '../smartsales/browserAI/modelRegistry';
import { describeModelError } from '../smartsales/browserAI/errors';
import type { WorkerFactory } from '../smartsales/browserAI/workerClient';
import { WorkerChannel } from '../smartsales/browserAI/workerClient';
import type { WhisperOut } from '../smartsales/browserAI/protocol';
import { concatAudio, encodeWav, segmentsFromChunks, segmentsFromText, splitSentences, toMono16k, toSrt, toVtt, type Segment } from './subtitles';
import type { TimedChunk } from './whisperTimed.core';
import { kokoroWorkerFactory, ortPaths, timedWhisperWorkerFactory } from './workers';

export class ModelUnavailableError extends Error { constructor(msg: string) { super(msg); this.name = 'ModelUnavailableError'; } }
export class DownloadConsentError extends Error {
  constructor(public sizeLabel: string, public modelLabel: string) { super(`Downloading ${modelLabel} (${sizeLabel}) needs your confirmation first.`); this.name = 'DownloadConsentError'; }
}

export interface MediaDeps {
  probe?: () => Promise<BrowserCaps>
  isCached?: (fragments: string[]) => Promise<boolean>
}
export const VOICES = KOKORO_VOICE_IDS;

async function deviceFor(deps: MediaDeps): Promise<Device> {
  const report = assessCompatibility(await (deps.probe ?? detectBrowserCapabilities)());
  if (!report.device) throw new ModelUnavailableError(report.reasons[0] || report.headline);
  return report.device;
}

// ---------- voiceover ----------

export interface VoiceoverResult { blob: Blob; durationSec: number; sampleRate: number; voice: string }

export class VoiceoverHelper {
  private client: KokoroClient | null = null;
  private cancelled = false;
  constructor(private deps: MediaDeps = {}, private clientFactory: () => KokoroClient = () => new KokoroClient(kokoroWorkerFactory, ortPaths('kokoro'))) {}

  /** What a download would be, so the page can ask first. */
  async plan(): Promise<{ cached: boolean; sizeLabel: string; modelLabel: string }> {
    await deviceFor(this.deps);
    const cached = await (this.deps.isCached ?? ((f: string[]) => isCached(f)))(KOKORO_MODEL.cacheFragments);
    return { cached, sizeLabel: fmtBytes(KOKORO_MODEL.bytes), modelLabel: KOKORO_MODEL.label };
  }

  async speak(text: string, o: { voice?: string; speed?: number; consented?: boolean; onProgress?: (fraction: number, note: string) => void } = {}): Promise<VoiceoverResult> {
    const parts = splitSentences(text, 260);
    if (!parts.length) throw new ModelUnavailableError('There is no text to read.');
    const device = await deviceFor(this.deps);
    const p = await this.plan();
    this.cancelled = false;
    if (!this.client || !this.client.ready) {
      if (!p.cached && !o.consented) throw new DownloadConsentError(p.sizeLabel, p.modelLabel);
      this.client = this.clientFactory();
      try {
        await this.client.load(device, { cached: p.cached, consented: !!o.consented, onProgress: (f) => o.onProgress?.(f * 0.3, 'Downloading the voice…') });
      } catch (e) { this.client = null; throw this.cancelled ? new ModelUnavailableError('Cancelled.') : new ModelUnavailableError(describeModelError(e)); }
    }
    const voice = (VOICES as readonly string[]).includes(o.voice || '') ? (o.voice as string) : VOICES[0];
    const pieces: Float32Array[] = [];
    let rate = 24000;
    try {
      for (let i = 0; i < parts.length; i++) {
        if (this.cancelled) throw new ModelUnavailableError('Cancelled.');
        const a = await this.client.speak(parts[i], voice, o.speed ?? 1);
        pieces.push(a.samples); rate = a.sampleRate;
        o.onProgress?.(0.3 + 0.7 * ((i + 1) / parts.length), `Reading sentence ${i + 1} of ${parts.length}`);
      }
    } catch (e) {
      if (e instanceof ModelUnavailableError) throw e;
      throw new ModelUnavailableError(this.cancelled ? 'Cancelled.' : describeModelError(e));
    }
    const all = concatAudio(pieces, rate);
    return { blob: new Blob([encodeWav(all, rate)], { type: 'audio/wav' }), durationSec: all.length / rate, sampleRate: rate, voice };
  }

  cancel() { this.cancelled = true; this.client?.cancelLoad(); }
  release() { this.client?.dispose(); this.client = null; }
}

/** Last resort for a device that cannot run Kokoro: the browser's own voice, which can play but cannot be saved. */
export function previewWithBrowserVoice(text: string): boolean {
  const synth = (globalThis as { speechSynthesis?: SpeechSynthesis }).speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return false;
  synth.cancel(); synth.speak(new SpeechSynthesisUtterance(text)); return true;
}

// ---------- captions / transcript ----------

export interface TranscriptResult { text: string; segments: Segment[]; srt: string; vtt: string; approximateTimes: boolean; durationSec: number }

export const buildTranscript = (text: string, chunks: TimedChunk[] | undefined, durationSec: number): TranscriptResult => {
  const timed = !!chunks?.length && chunks.some((c) => c.timestamp?.[0] !== null);
  const segments = timed ? segmentsFromChunks(chunks!, durationSec) : segmentsFromText(text, durationSec);
  return { text, segments, srt: toSrt(segments), vtt: toVtt(segments), approximateTimes: !timed, durationSec };
};

/** Decodes an audio or video file to 16 kHz mono samples in the browser (nothing is uploaded). */
export async function decodeToMono16k(file: Blob): Promise<{ samples: Float32Array; durationSec: number }> {
  const Ctx = (globalThis as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext;
  if (!Ctx) throw new ModelUnavailableError('This browser cannot decode audio.');
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    const chans = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
    return { samples: toMono16k(chans, buf.sampleRate), durationSec: buf.duration };
  } finally { void ctx.close(); }
}

export class TranscriptHelper {
  private channel: WorkerChannel | null = null;
  private ready = false;
  private loading = false;
  constructor(private deps: MediaDeps = {}, private factory: WorkerFactory = timedWhisperWorkerFactory) {}

  async plan(): Promise<{ cached: boolean; sizeLabel: string; modelLabel: string }> {
    await deviceFor(this.deps);
    const cached = await (this.deps.isCached ?? ((f: string[]) => isCached(f)))(WHISPER_MODEL.cacheFragments);
    return { cached, sizeLabel: fmtBytes(WHISPER_MODEL.bytes), modelLabel: WHISPER_MODEL.label };
  }

  async transcribe(samples: Float32Array, durationSec: number, o: { consented?: boolean; onProgress?: (fraction: number, note: string) => void } = {}): Promise<TranscriptResult> {
    const device = await deviceFor(this.deps);
    if (!this.ready) {
      const p = await this.plan();
      if (!p.cached && !o.consented) throw new DownloadConsentError(p.sizeLabel, p.modelLabel);
      this.channel = new WorkerChannel(this.factory, { type: 'init', wasmPaths: ortPaths('transformers') });
      this.loading = true;
      try {
        await this.channel.request<Extract<WhisperOut, { type: 'ready' }>>(
          (id) => ({ type: 'load', id, repo: WHISPER_MODEL.repo, device, expectedBytes: WHISPER_MODEL.bytes }),
          (m) => { if (m.type === 'progress') o.onProgress?.(m.fraction * 0.4, 'Downloading the speech model…'); },
        ).promise;
        this.ready = true;
      } catch (e) { this.channel?.terminate(); this.channel = null; throw new ModelUnavailableError(describeModelError(e)); } finally { this.loading = false; }
    }
    o.onProgress?.(0.5, 'Listening…');
    try {
      const r = await this.channel!.request<Extract<WhisperOut, { type: 'text' }> & { chunks?: TimedChunk[] }>((id) => ({ type: 'transcribe', id, audio: samples }), undefined, [samples.buffer]).promise;
      o.onProgress?.(1, 'Done');
      return buildTranscript(r.text, r.chunks, durationSec);
    } catch (e) { throw new ModelUnavailableError(describeModelError(e)); }
  }

  cancel() { if (this.loading || this.channel) { this.channel?.terminate(); this.channel = null; this.ready = false; this.loading = false; } }
  release() { this.cancel(); }
}
