import { describe, it, expect, vi } from 'vitest';
import { assessDevice, makeGenerator, LOCAL_MODEL_ID } from '../localLlm.js';
import { modelById, isDownloadable } from '../../../cinegen/lib/local-ai/catalog';
import { refOf } from '../../../cinegen/lib/local-ai/worker-client';
import { ConsentRequiredError } from '../../../cinegen/lib/local-ai/consent';

const model = modelById(LOCAL_MODEL_ID);
const caps = (o = {}) => ({ hasWasm: true, hasIndexedDb: true, hasWebGpu: true, ...o });

describe('catalogue entry', () => {
  it('is a verified permissive licence, downloadable, with sizes per backend and the dtype files', () => {
    expect(model.kind).toBe('text');
    expect(model.licence.spdx).toBe('Apache-2.0'); expect(model.licence.status).toBe('verified');
    expect(isDownloadable(model)).toBe(true);
    expect(model.sizeBytes.webgpu).toBeGreaterThan(200e6); expect(model.sizeBytes.webgpu).toBeLessThan(model.sizeBytes.wasm);
    expect(model.dtype).toEqual({ wasm: 'q4', webgpu: 'q4f16' });
    expect(refOf(model, 'wasm').dtypes).toEqual(model.dtype);
  });
});

describe('assessDevice: low-performance fallback', () => {
  it('runs the model on WebGPU with enough memory', () => {
    const a = assessDevice(caps(), { deviceMemory: 8 }, model);
    expect(a.mode).toBe('model'); expect(a.backend).toBe('webgpu'); expect(a.bytes).toBe(model.sizeBytes.webgpu);
  });
  it('without WebGPU: templates by default, a plain message, and the person may try anyway', () => {
    const a = assessDevice(caps({ hasWebGpu: false }), {}, model);
    expect(a.mode).toBe('templates'); expect(a.canTry).toBe(true); expect(a.message).toMatch(/no WebGPU/); expect(a.message).toMatch(/built-in templates/);
  });
  it('with little memory: templates', () => {
    const a = assessDevice(caps(), { deviceMemory: 2 }, model);
    expect(a.mode).toBe('templates'); expect(a.message).toMatch(/2 GB/);
  });
  it('without WebAssembly or storage: templates and no way to try', () => {
    expect(assessDevice(caps({ hasWasm: false }), {}, model)).toMatchObject({ mode: 'templates', canTry: false });
    expect(assessDevice(caps({ hasIndexedDb: false }), {}, model)).toMatchObject({ mode: 'templates', canTry: false });
  });
});

describe('makeGenerator', () => {
  const mk = (installed) => {
    const request = vi.fn(async () => ({ type: 'generate-result', text: 'hello' }));
    const rt = { manager: { requireInstalled: vi.fn(() => { if (!installed) throw new ConsentRequiredError(LOCAL_MODEL_ID); }), state: () => ({ backend: 'webgpu' }) }, client: { request } };
    return { rt, request, gen: makeGenerator({ rt, model, refOf }) };
  };
  it('never downloads implicitly: refuses when the model is not installed, and does not call the worker', async () => {
    const { gen, request } = mk(false);
    await expect(gen([{ role: 'user', content: 'x' }])).rejects.toBeInstanceOf(ConsentRequiredError);
    expect(request).not.toHaveBeenCalled();
  });
  it('sends the messages to the worker with the installed backend and the abort signal', async () => {
    const { gen, request } = mk(true); const ac = new AbortController();
    expect(await gen([{ role: 'user', content: 'x' }], { signal: ac.signal, maxNewTokens: 50 })).toBe('hello');
    const [req, opts] = request.mock.calls[0];
    expect(req).toMatchObject({ type: 'generate', maxNewTokens: 50, messages: [{ role: 'user', content: 'x' }], model: { id: LOCAL_MODEL_ID, backend: 'webgpu', repo: model.repo } });
    expect(opts.signal).toBe(ac.signal);
  });
});
