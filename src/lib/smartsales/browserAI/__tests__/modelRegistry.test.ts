import { describe, expect, it } from 'vitest';
import type { BrowserCaps } from '../capabilities';
import {
  ConsentRequiredError, LLM_MODELS, buildConsentRequest, cacheFragments, consentMatches, downloadBytes, dtypeFor, getModel, grantConsent, recommendModel, weightFileName,
} from '../modelRegistry';
import { LlmClient } from '../llmClient';

const caps = (over: Partial<BrowserCaps> = {}, gpu: Partial<BrowserCaps['gpu']> = {}): BrowserCaps => ({
  gpu: { present: true, adapter: false, fallback: false, fp16: false, maxBufferSize: null, maxStorageBufferBindingSize: null, description: null, ...gpu },
  wasm: true, simd: true, threads: false, crossOriginIsolated: false, deviceMemoryGB: 8, cores: 8, storage: { quota: 50e9, usage: 0 },
  cacheApi: true, indexedDb: true, worker: true, speechSynthesis: true, mediaDevices: true, mediaRecorder: true, ...over,
});

describe('registry', () => {
  it('every model has real, ordered sizes (q4f16 < q8 < q4) and unique ids', () => {
    expect(new Set(LLM_MODELS.map((m) => m.id)).size).toBe(LLM_MODELS.length);
    for (const m of LLM_MODELS) {
      expect(m.weightBytes.q4f16).toBeLessThan(m.weightBytes.q8);
      expect(m.weightBytes.q8).toBeLessThan(m.weightBytes.q4);
      expect(downloadBytes(m, 'q8')).toBe(m.weightBytes.q8 + m.sharedBytes);
    }
    expect(getModel('smollm2-135m')!.weightBytes.q8).toBe(137_147_981);
  });
  it('dtype per device: q8 on wasm, q4f16 with fp16 else q4 on webgpu', () => {
    expect(dtypeFor('wasm', caps())).toBe('q8');
    expect(dtypeFor('webgpu', caps({}, { adapter: true, fp16: true }))).toBe('q4f16');
    expect(dtypeFor('webgpu', caps({}, { adapter: true, fp16: false }))).toBe('q4');
  });
  it('maps dtype to the ONNX file transformers.js requests', () => {
    expect(weightFileName('q8')).toBe('model_quantized.onnx');
    expect(weightFileName('q4f16')).toBe('model_q4f16.onnx');
    expect(cacheFragments(getModel('smollm2-135m')!, 'q8')[0]).toBe('/huggingfacetb/smollm2-135m-instruct/resolve/main/onnx/model_quantized.onnx');
  });
  it('recommends the smallest model on CPU and respects reported memory', () => {
    expect(recommendModel(caps(), 'wasm')!.id).toBe('smollm2-135m');
    expect(recommendModel(caps(), 'webgpu')!.id).toBe('smollm2-360m');
    expect(recommendModel(caps({ deviceMemoryGB: 2 }), 'webgpu')!.id).toBe('smollm2-135m');
    expect(recommendModel(caps(), null)).toBeNull();
  });
});

describe('consent', () => {
  const m = getModel('smollm2-135m')!;
  it('the request states the real size, host and that no credits are used', () => {
    const r = buildConsentRequest(m, 'wasm', caps());
    expect(r.bytes).toBe(downloadBytes(m, 'q8'));
    expect(r.sizeLabel).toBe('133 MB');
    expect(r.hosts).toEqual(['huggingface.co']);
    expect(r.message).toMatch(/No AI credits/);
  });
  it('refuses to grant when the storage quota is too small', () => {
    const r = buildConsentRequest(m, 'wasm', caps({ storage: { quota: 100e6, usage: 90e6 } }));
    expect(r.quotaOk).toBe(false);
    expect(() => grantConsent(r)).toThrow(/Not enough browser storage/);
  });
  it('a grant only matches the exact model, dtype and size shown', () => {
    const g = grantConsent(buildConsentRequest(m, 'wasm', caps()));
    expect(consentMatches(g, m, 'q8')).toBe(true);
    expect(consentMatches(g, m, 'q4')).toBe(false);
    expect(consentMatches(g, getModel('smollm2-360m')!, 'q8')).toBe(false);
    expect(consentMatches(null, m, 'q8')).toBe(false);
    expect(consentMatches({ ...g, bytes: g.bytes + 1 }, m, 'q8')).toBe(false);
  });
  it('LlmClient.load refuses an uncached model without a matching grant and never touches the worker', async () => {
    const posted: unknown[] = [];
    let created = 0;
    const client = new LlmClient({ workerFactory: () => { created++; return { postMessage: (x: unknown) => posted.push(x), terminate() {}, onmessage: null, onerror: null }; } });
    await expect(client.load(m, caps(), 'wasm', { cached: false, consent: null })).rejects.toBeInstanceOf(ConsentRequiredError);
    const wrong = grantConsent(buildConsentRequest(getModel('smollm2-360m')!, 'wasm', caps()));
    await expect(client.load(m, caps(), 'wasm', { cached: false, consent: wrong })).rejects.toThrow(/confirmation/);
    expect(created).toBe(0);
    expect(posted).toEqual([]);
  });
});

import { ortWasmPathsFor } from '../workers';
describe('ortWasmPathsFor', () => {
  it('production serves the versioned same-origin folder; dev/test use the library CDN default', () => {
    expect(ortWasmPathsFor({ production: true, version: '1.22.0' })).toBe('/smartsales-ort/1.22.0/');
    expect(ortWasmPathsFor({ production: true })).toBe('/smartsales-ort/');
    expect(ortWasmPathsFor({ production: false, version: '1.22.0' })).toBeUndefined();
  });
  it('an explicit override wins in every mode', () => {
    expect(ortWasmPathsFor({ path: '/x/', production: false })).toBe('/x/');
    expect(ortWasmPathsFor({ path: '/x/', production: true, version: '1' })).toBe('/x/');
  });
});
