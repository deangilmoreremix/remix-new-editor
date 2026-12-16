import type { Device } from './capabilities';
import { WHISPER_MODEL } from './modelRegistry';
import type { WhisperOut } from './protocol';
import { WorkerChannel, type WorkerFactory } from './workerClient';

export class WhisperClient {
  private channel: WorkerChannel;
  private loading = false;
  ready = false;
  constructor(factory: WorkerFactory, wasmPaths?: string) { this.channel = new WorkerChannel(factory, { type: 'init', wasmPaths }); }

  async load(device: Device, o: { cached: boolean; consented: boolean; onProgress?: (fraction: number, bytes: number) => void }): Promise<{ loadMs: number; bytesDownloaded: number }> {
    if (!o.cached && !o.consented) throw new Error('Download needs your confirmation first.');
    this.loading = true;
    try {
      const { promise } = this.channel.request<Extract<WhisperOut, { type: 'ready' }>>(
        (id) => ({ type: 'load', id, repo: WHISPER_MODEL.repo, device, expectedBytes: WHISPER_MODEL.bytes }),
        (m) => { if (m.type === 'progress') o.onProgress?.(m.fraction, m.bytesDownloaded); },
      );
      const r = await promise;
      this.ready = true;
      return { loadMs: r.loadMs, bytesDownloaded: r.bytesDownloaded };
    } finally { this.loading = false; }
  }
  cancelLoad() { if (this.loading) { this.channel.terminate(); this.loading = false; this.ready = false; } }
  async transcribe(audio: Float32Array, language?: string): Promise<{ text: string; ms: number }> {
    if (!this.ready) throw new Error('Whisper is not loaded.');
    const r = await this.channel.request<Extract<WhisperOut, { type: 'text' }>>((id) => ({ type: 'transcribe', id, audio, language }), undefined, [audio.buffer]).promise;
    return { text: r.text, ms: r.ms };
  }
  dispose() { this.channel.terminate(); this.ready = false; }
}
