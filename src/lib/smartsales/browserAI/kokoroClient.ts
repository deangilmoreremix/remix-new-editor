/** Main-thread handle on the Kokoro worker. Same consent/cancel rules as the LLM client. */
import type { Device } from './capabilities';
import { KOKORO_MODEL } from './modelRegistry';
import type { KokoroOut } from './protocol';
import { WorkerChannel, type WorkerFactory } from './workerClient';

export interface KokoroLoadResult { device: Device; loadMs: number; bytesDownloaded: number }
export interface KokoroAudio { samples: Float32Array; sampleRate: number; ms: number }

export class KokoroClient {
  private channel: WorkerChannel;
  private loading = false;
  ready: KokoroLoadResult | null = null;
  constructor(factory: WorkerFactory, wasmPaths?: string) { this.channel = new WorkerChannel(factory, { type: 'init', wasmPaths }); }

  /** `cached` true = weights already stored (no network, no consent). Otherwise `consented` must be true. */
  async load(device: Device, o: { cached: boolean; consented: boolean; onProgress?: (fraction: number, bytes: number) => void }): Promise<KokoroLoadResult> {
    if (!o.cached && !o.consented) throw new Error('Download needs your confirmation first.');
    this.loading = true;
    try {
      const { promise } = this.channel.request<Extract<KokoroOut, { type: 'ready' }>>(
        (id) => ({ type: 'load', id, repo: KOKORO_MODEL.repo, dtype: KOKORO_MODEL.dtype, device, expectedBytes: KOKORO_MODEL.bytes }),
        (m) => { if (m.type === 'progress') o.onProgress?.(m.fraction, m.bytesDownloaded); },
      );
      const r = await promise;
      this.ready = { device: r.device, loadMs: r.loadMs, bytesDownloaded: r.bytesDownloaded };
      return this.ready;
    } finally { this.loading = false; }
  }
  cancelLoad() { if (this.loading) { this.channel.terminate(); this.loading = false; this.ready = null; } }
  async speak(text: string, voice: string, speed = 1): Promise<KokoroAudio> {
    if (!this.ready) throw new Error('Kokoro is not loaded.');
    const r = await this.channel.request<Extract<KokoroOut, { type: 'audio' }>>((id) => ({ type: 'speak', id, text, voice, speed })).promise;
    return { samples: r.samples, sampleRate: r.sampleRate, ms: r.ms };
  }
  dispose() { this.channel.terminate(); this.ready = null; }
}
