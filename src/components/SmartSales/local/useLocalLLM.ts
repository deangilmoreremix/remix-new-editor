'use client';

/** React binding for the on-device LLM: capability report, model cache state, consent-gated download, streaming generation. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assessCompatibility, detectBrowserCapabilities, type BrowserCaps, type CompatibilityReport, type Device } from '../../../lib/smartsales/browserAI/capabilities';
import { deleteCached, isCached } from '../../../lib/smartsales/browserAI/cache';
import { selectReplyEngine, type EngineChoice } from '../../../lib/smartsales/browserAI/fallback';
import { LlmClient, type GenerateResult } from '../../../lib/smartsales/browserAI/llmClient';
import {
  DEFAULT_MODEL_ID, LLM_MODELS, buildConsentRequest, cacheFragments, dtypeFor, getModel, grantConsent, recommendModel, repoFragment,
  type ConsentRequest, type LlmModelSpec,
} from '../../../lib/smartsales/browserAI/modelRegistry';
import type { ChatMessage } from '../../../lib/smartsales/browserAI/protocol';
import { llmWorkerFactory, ortWasmPaths } from '../../../lib/smartsales/browserAI/workers';

export type LlmPhase = 'idle' | 'consent' | 'downloading' | 'loading' | 'ready' | 'error';

export interface LocalLLM {
  caps: BrowserCaps | null;
  report: CompatibilityReport | null;
  models: readonly LlmModelSpec[];
  modelId: string;
  model: LlmModelSpec;
  selectModel(id: string): void;
  recommended: LlmModelSpec | null;
  cached: Record<string, boolean>;
  phase: LlmPhase;
  progress: number;
  bytesDownloaded: number;
  error: string | null;
  /** set while the consent dialog must be shown */
  consent: ConsentRequest | null;
  /** start (or load from cache). Downloads only after confirmConsent(). */
  requestLoad(): Promise<void>;
  confirmConsent(): Promise<void>;
  declineConsent(): void;
  cancelDownload(): void;
  deleteModel(id?: string): Promise<void>;
  engine: EngineChoice;
  generate(messages: ChatMessage[], o?: { maxNewTokens?: number; temperature?: number; onToken?: (p: string) => void }): Promise<GenerateResult>;
  interrupt(): void;
  lastStats: { tokensPerSec: number; tokens: number; ms: number } | null;
  /** bytes of every cached model file, for the storage readout */
  storageUsed: number | null;
}

export function useLocalLLM(): LocalLLM {
  const [caps, setCaps] = useState<BrowserCaps | null>(null);
  const [report, setReport] = useState<CompatibilityReport | null>(null);
  const [modelId, setModelId] = useState(DEFAULT_MODEL_ID);
  const [cached, setCached] = useState<Record<string, boolean>>({});
  const [phase, setPhase] = useState<LlmPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [bytes, setBytes] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  const [consent, setConsent] = useState<ConsentRequest | null>(null);
  const [lastStats, setLastStats] = useState<LocalLLM['lastStats']>(null);
  const [loadedId, setLoadedId] = useState<string | null>(null);
  const [storageUsed, setStorageUsed] = useState<number | null>(null);
  // set when WebGPU was chosen but failed to start: later loads use the CPU (WASM) path, which needs its own consent (different weights)
  const [deviceOverride, setDeviceOverride] = useState<Device | null>(null);
  const client = useRef<LlmClient | null>(null);
  const getClient = () => (client.current ??= new LlmClient({ workerFactory: llmWorkerFactory, wasmPaths: ortWasmPaths() }));

  const model = getModel(modelId) ?? LLM_MODELS[0];
  const device = deviceOverride ?? report?.device ?? null;

  const refreshCache = useCallback(async (c: BrowserCaps | null, dev: Device | null) => {
    if (!c || !dev) { setCached({}); return; }
    const dtype = dtypeFor(dev, c);
    const entries = await Promise.all(LLM_MODELS.map(async (m) => [m.id, await isCached(cacheFragments(m, dtype))] as const));
    setCached(Object.fromEntries(entries));
    try { const e = await navigator.storage?.estimate?.(); setStorageUsed(e?.usage ?? null); } catch { setStorageUsed(null); }
  }, []);

  useEffect(() => {
    let dead = false;
    (async () => {
      const c = await detectBrowserCapabilities();
      if (dead) return;
      const r = assessCompatibility(c);
      setCaps(c); setReport(r);
      const rec = recommendModel(c, r.device);
      if (rec) setModelId(rec.id);
      await refreshCache(c, r.device);
    })();
    return () => { dead = true; };
  }, [refreshCache]);

  useEffect(() => () => client.current?.dispose(), []);

  const doLoad = useCallback(async (m: LlmModelSpec, grant: ReturnType<typeof grantConsent> | null) => {
    if (!caps || !device) return;
    const dtype = dtypeFor(device, caps);
    const isCachedNow = await isCached(cacheFragments(m, dtype));
    setError(null); setFailed(null); setProgress(0); setBytes(0);
    setPhase(isCachedNow ? 'loading' : 'downloading');
    try {
      await getClient().load(m, caps, device, {
        cached: isCachedNow, consent: grant,
        onProgress: (p) => { setProgress(p.fraction); setBytes(p.bytesDownloaded); setPhase((cur) => (cur === 'downloading' && p.fraction >= 0.99 ? 'loading' : cur)); },
      });
      setLoadedId(m.id);
      setPhase('ready'); setProgress(1);
      await refreshCache(caps, device);
    } catch (e) {
      if (e instanceof Error && e.name === 'CancelledError') { setPhase('idle'); setProgress(0); client.current = null; return; }
      const msg = e instanceof Error ? e.message : String(e);
      client.current?.dispose(); client.current = null;
      if (device === 'webgpu') {
        // WebGPU looked usable but would not start (driver, memory, unsupported op): offer the CPU path instead of giving up on the AI customer
        setDeviceOverride('wasm');
        setError(`WebGPU could not start on this device (${msg}). Choose the download button again to run the model on the CPU instead.`);
        setPhase('error'); setProgress(0);
        void refreshCache(caps, 'wasm');
        return;
      }
      setError(msg); setFailed(msg); setPhase('error');
    }
  }, [caps, device, refreshCache]);

  const requestLoad = useCallback(async () => {
    if (!caps || !device) return;
    setDeclined(false);
    const dtype = dtypeFor(device, caps);
    if (await isCached(cacheFragments(model, dtype))) { await doLoad(model, null); return; }
    setConsent(buildConsentRequest(model, device, caps));
    setPhase('consent');
  }, [caps, device, model, doLoad]);

  const confirmConsent = useCallback(async () => {
    if (!consent) return;
    const m = getModel(consent.modelId);
    if (!m) return;
    let grant;
    try { grant = grantConsent(consent); } catch (e) { setError(e instanceof Error ? e.message : String(e)); setPhase('error'); return; }
    setConsent(null);
    await doLoad(m, grant);
  }, [consent, doLoad]);

  const declineConsent = useCallback(() => { setConsent(null); setDeclined(true); setPhase('idle'); }, []);
  const cancelDownload = useCallback(() => { client.current?.cancelLoad(); client.current = null; setPhase('idle'); setProgress(0); }, []);

  const deleteModel = useCallback(async (id?: string) => {
    const m = getModel(id ?? modelId);
    if (!m) return;
    if (loadedId === m.id) { client.current?.dispose(); client.current = null; setLoadedId(null); setPhase('idle'); }
    await deleteCached(repoFragment(m));
    await refreshCache(caps, device);
  }, [modelId, loadedId, caps, device, refreshCache]);

  const selectModel = useCallback((id: string) => {
    if (!getModel(id)) return;
    setModelId(id);
    if (loadedId && loadedId !== id) { client.current?.dispose(); client.current = null; setLoadedId(null); setPhase('idle'); }
  }, [loadedId]);

  const generate = useCallback<LocalLLM['generate']>(async (messages, o) => {
    try {
      const r = await getClient().generate(messages, o);
      setLastStats({ tokensPerSec: r.tokensPerSec, tokens: r.tokens, ms: r.ms });
      return r;
    } catch (e) {
      setFailed(e instanceof Error ? e.message : String(e));
      throw e;
    }
  }, []);

  const engine = useMemo(() => selectReplyEngine({ caps, report, model, modelReady: phase === 'ready' && loadedId === model.id, declined, failed }), [caps, report, model, phase, loadedId, declined, failed]);
  const recommended = useMemo(() => (caps ? recommendModel(caps, device) : null), [caps, device]);

  return {
    caps, report, models: LLM_MODELS, modelId, model, selectModel, recommended, cached, phase, progress, bytesDownloaded: bytes, error, consent,
    requestLoad, confirmConsent, declineConsent, cancelDownload, deleteModel, engine, generate, interrupt: () => client.current?.interrupt(), lastStats, storageUsed,
  };
}
