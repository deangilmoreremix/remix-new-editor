/**
 * Free on-device text AI for non-sales tasks. A thin controller over the generic SmartSales browser-AI parts
 * (capabilities, model registry, consent, cache, worker client), which are imported and left untouched:
 *   assess()  -> can this device run a model, which one, what would be downloaded (nothing is fetched yet)
 *   start()   -> loads it; a download needs a ConsentGrant that matches the exact model and size shown
 *   cancel()  -> stops a download or a generation
 *   release() -> unloads the model and ends the worker so its memory is freed
 * Where the device cannot run a model, or the user declines, `generator` is null and the tasks use their built-in
 * rules. No code path here calls a hosted or paid API.
 */
import {
  assessCompatibility, detectBrowserCapabilities, type BrowserCaps, type CompatibilityReport, type Device,
} from '../smartsales/browserAI/capabilities';
import { isCached } from '../smartsales/browserAI/cache';
import { LlmClient, type GenerateResult, type LoadProgress, type LoadResult } from '../smartsales/browserAI/llmClient';
import {
  DEFAULT_MODEL_ID, buildConsentRequest, cacheFragments, dtypeFor, getModel, grantConsent, recommendModel,
  type ConsentGrant, type ConsentRequest, type LlmModelSpec,
} from '../smartsales/browserAI/modelRegistry';
import { selectReplyEngine } from '../smartsales/browserAI/fallback';
import { describeModelError } from '../smartsales/browserAI/errors';
import type { ChatMessage } from '../smartsales/browserAI/protocol';
import type { TextGenerator } from './tasks';
import { llmWorkerFactory, ortPaths } from './workers';

export type Phase = 'idle' | 'checking' | 'needs-consent' | 'downloading' | 'loading' | 'ready' | 'unsupported' | 'declined' | 'error'

export interface EngineState {
  phase: Phase
  message: string
  /** 0..1 while downloading or loading */
  progress: number
  report: CompatibilityReport | null
  model: LlmModelSpec | null
  consent: ConsentRequest | null
  cached: boolean
}

export interface LlmClientLike {
  ready: LoadResult | null
  load(spec: LlmModelSpec, caps: BrowserCaps, device: Device, o: { cached: boolean; consent?: ConsentGrant | null; onProgress?: (p: LoadProgress) => void }): Promise<LoadResult>
  cancelLoad(): void
  generate(messages: ChatMessage[], o?: { maxNewTokens?: number; temperature?: number }): Promise<GenerateResult>
  interrupt(): void
  unload(): Promise<void>
  dispose(): void
}

export interface FreeAiDeps {
  probe?: () => Promise<BrowserCaps>
  clientFactory?: () => LlmClientLike
  isCached?: (fragments: string[]) => Promise<boolean>
}

const initial = (): EngineState => ({ phase: 'idle', message: '', progress: 0, report: null, model: null, consent: null, cached: false });

export class FreeAiEngine implements TextGenerator {
  private s: EngineState = initial();
  private listeners = new Set<(s: EngineState) => void>();
  private client: LlmClientLike | null = null;
  private caps: BrowserCaps | null = null;
  private device: Device | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private cancelled = false;

  constructor(private deps: FreeAiDeps = {}) {}

  get state(): EngineState { return this.s; }
  subscribe(fn: (s: EngineState) => void): () => void { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; }
  private set(p: Partial<EngineState>) { this.s = { ...this.s, ...p }; this.listeners.forEach((l) => l(this.s)); }
  private getClient(): LlmClientLike {
    return (this.client ??= (this.deps.clientFactory ? this.deps.clientFactory() : new LlmClient({ workerFactory: llmWorkerFactory, wasmPaths: ortPaths('transformers') })));
  }

  /** The model that would be used, or null: tasks then run on their built-in rules. */
  get ready(): boolean { return this.s.phase === 'ready' && !!this.client?.ready; }
  /** Which engine answers right now and why, in the wording SmartSales uses. */
  engineChoice() {
    return selectReplyEngine({ caps: this.caps, report: this.s.report, model: this.s.model, modelReady: this.ready, declined: this.s.phase === 'declined', failed: this.s.phase === 'error' ? this.s.message : null });
  }

  /** Checks the device and describes the download. Fetches nothing. */
  async assess(modelId: string = DEFAULT_MODEL_ID): Promise<EngineState> {
    this.set({ phase: 'checking', message: 'Checking this device…' });
    try {
      this.caps = await (this.deps.probe ?? detectBrowserCapabilities)();
      const report = assessCompatibility(this.caps);
      this.device = report.device;
      if (!report.device) { this.set({ phase: 'unsupported', message: report.headline, report, model: null, consent: null }); return this.s; }
      const wanted = getModel(modelId);
      const rec = recommendModel(this.caps, report.device);
      // The smallest model is the default for a free draft; a larger one only when asked for and the device suits it.
      const model = wanted && (this.caps.deviceMemoryGB === null || this.caps.deviceMemoryGB >= wanted.minMemoryGB) ? wanted : (rec ?? wanted ?? null);
      if (!model) { this.set({ phase: 'unsupported', message: 'No on-device model fits this device.', report, model: null }); return this.s; }
      const dtype = dtypeFor(report.device, this.caps);
      const cached = await (this.deps.isCached ?? ((f: string[]) => isCached(f)))(cacheFragments(model, dtype));
      const consent = buildConsentRequest(model, report.device, this.caps);
      this.set({ phase: cached ? 'idle' : 'needs-consent', message: cached ? `${model.label} is already stored on this device.` : consent.message, report, model, consent, cached });
    } catch (e) {
      this.set({ phase: 'error', message: describeModelError(e) });
    }
    return this.s;
  }

  /** Decline the download: tasks keep using the built-in rules. */
  decline() { this.set({ phase: 'declined', message: 'No model downloaded: using built-in rules.', progress: 0 }); }

  /** Load the model. `accept` must be true to download; a cached model loads without it. */
  async start(accept = false): Promise<EngineState> {
    if (!this.caps || !this.s.model || !this.device || !this.s.consent) await this.assess(this.s.model?.id);
    const { model, consent, cached } = this.s;
    if (!model || !consent || !this.caps || !this.device || this.s.phase === 'unsupported' || this.s.phase === 'error') return this.s;
    if (!cached && !accept) { this.set({ phase: 'needs-consent', message: consent.message }); return this.s; }
    let grant: ConsentGrant | null = null;
    if (!cached) {
      try { grant = grantConsent(consent); } catch (e) { this.set({ phase: 'error', message: (e as Error).message }); return this.s; }
    }
    this.cancelled = false;
    this.set({ phase: cached ? 'loading' : 'downloading', progress: 0, message: cached ? 'Loading the stored model…' : `Downloading ${consent.sizeLabel}…` });
    try {
      await this.getClient().load(model, this.caps, this.device, { cached, consent: grant, onProgress: (p) => this.set({ progress: p.fraction }) });
      this.set({ phase: 'ready', progress: 1, message: `${model.label} is ready on this device.`, cached: true });
    } catch (e) {
      this.client = null; // a cancelled load ends the worker; start fresh next time
      if (this.cancelled) this.set({ phase: 'idle', progress: 0, message: 'Cancelled.' });
      else this.set({ phase: 'error', message: describeModelError(e) });
    }
    return this.s;
  }

  /** Stops a download in progress, or the generation that is running. */
  cancel() {
    this.cancelled = true;
    if (this.s.phase === 'downloading' || this.s.phase === 'loading') this.client?.cancelLoad();
    else this.client?.interrupt();
  }

  /** Unloads the model and ends its worker: the memory goes back to the browser. Stored files stay for next time. */
  async release() {
    try { await this.client?.unload(); } catch { /* the worker may already be gone */ }
    this.client?.dispose();
    this.client = null;
    this.set({ phase: this.s.phase === 'unsupported' ? 'unsupported' : 'idle', progress: 0, message: 'Model released from memory.' });
  }

  /** Serialised: the worker handles one generation at a time. */
  generate(messages: ChatMessage[], o: { maxNewTokens?: number; temperature?: number; signal?: AbortSignal } = {}): Promise<{ text: string }> {
    const run = async () => {
      if (!this.ready || !this.client) throw new Error('No model is loaded.');
      if (o.signal?.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
      const onAbort = () => this.client?.interrupt();
      o.signal?.addEventListener('abort', onAbort, { once: true });
      try {
        const r = await this.client.generate(messages, { maxNewTokens: o.maxNewTokens, temperature: o.temperature });
        if (o.signal?.aborted) throw Object.assign(new Error('Cancelled.'), { name: 'AbortError' });
        return { text: r.text };
      } finally { o.signal?.removeEventListener('abort', onAbort); }
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p;
  }

  /** What tasks should be given: the model when it is loaded, else null (rules). */
  get generator(): TextGenerator | null { return this.ready ? this : null; }
}
