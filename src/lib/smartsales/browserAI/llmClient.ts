/** Main-thread handle on the LLM worker: consent-gated load with progress/cancel, streamed generation, interrupt, unload. */
import type { BrowserCaps, Device } from './capabilities';
import {
  ConsentRequiredError, LlmModelSpec, consentMatches, downloadBytes, dtypeFor, type ConsentGrant, type LlmDtype,
} from './modelRegistry';
import type { ChatMessage, LlmOut } from './protocol';
import { WorkerChannel, type WorkerFactory } from './workerClient';

export interface LoadProgress { fraction: number; bytesDownloaded: number; file: string }
export interface LoadResult { modelId: string; device: Device; dtype: LlmDtype; loadMs: number; bytesDownloaded: number }
export interface GenerateResult { text: string; tokens: number; ms: number; tokensPerSec: number }

export interface LlmClientOptions {
  workerFactory: WorkerFactory;
  /** where onnxruntime-web's .wasm files are served from (defaults to the library's CDN) */
  wasmPaths?: string;
}

export class LlmClient {
  private channel: WorkerChannel;
  private loadId: number | null = null;
  private genId: number | null = null;
  ready: LoadResult | null = null;

  constructor(private opts: LlmClientOptions) {
    this.channel = new WorkerChannel(opts.workerFactory, { type: 'init', wasmPaths: opts.wasmPaths });
  }

  /**
   * Load a model. `cached` says whether the weights are already in Cache Storage: only then is no consent needed.
   * Otherwise a ConsentGrant that matches this exact model, dtype and size must be supplied, or nothing is fetched.
   */
  async load(spec: LlmModelSpec, caps: BrowserCaps, device: Device, o: { cached: boolean; consent?: ConsentGrant | null; onProgress?: (p: LoadProgress) => void }): Promise<LoadResult> {
    const dtype = dtypeFor(device, caps);
    if (!o.cached && !consentMatches(o.consent, spec, dtype)) {
      throw new ConsentRequiredError({ modelId: spec.id, bytes: downloadBytes(spec, dtype), sizeLabel: `${Math.round(downloadBytes(spec, dtype) / 1e6)} MB` });
    }
    const { id, promise } = this.channel.request<Extract<LlmOut, { type: 'ready' }>>(
      (rid) => ({ type: 'load', id: rid, repo: spec.repo, modelId: spec.id, dtype, device, expectedBytes: downloadBytes(spec, dtype) }),
      (m) => { if (m.type === 'progress') o.onProgress?.({ fraction: m.fraction, bytesDownloaded: m.bytesDownloaded, file: m.file }); },
    );
    this.loadId = id;
    try {
      const r = await promise;
      this.ready = { modelId: r.modelId, device: r.device, dtype: r.dtype, loadMs: r.loadMs, bytesDownloaded: r.bytesDownloaded };
      return this.ready;
    } finally { this.loadId = null; }
  }

  /** Abort a download in progress. The worker is terminated, which stops the network transfer immediately. */
  cancelLoad() {
    if (this.loadId === null) return;
    this.channel.terminate();
    this.loadId = null;
    this.ready = null;
  }

  async generate(messages: ChatMessage[], o: { maxNewTokens?: number; temperature?: number; onToken?: (piece: string) => void } = {}): Promise<GenerateResult> {
    if (!this.ready) throw new Error('No model is loaded.');
    const { id, promise } = this.channel.request<Extract<LlmOut, { type: 'done' }>>(
      (rid) => ({ type: 'generate', id: rid, messages, maxNewTokens: o.maxNewTokens ?? 120, temperature: o.temperature ?? 0.7 }),
      (m) => { if (m.type === 'token') o.onToken?.(m.text); },
    );
    this.genId = id;
    try {
      const r = await promise;
      return { text: r.text, tokens: r.tokens, ms: r.ms, tokensPerSec: r.tokensPerSec };
    } finally { this.genId = null; }
  }

  /** Stop the current generation; the partial text is still returned by generate(). */
  interrupt() { if (this.genId !== null) this.channel.post({ type: 'interrupt', id: this.genId }); }

  async unload() {
    if (!this.channel.alive) { this.ready = null; return; }
    await this.channel.request((rid) => ({ type: 'unload', id: rid })).promise;
    this.ready = null;
  }

  dispose() { this.channel.terminate(); this.ready = null; }
}
