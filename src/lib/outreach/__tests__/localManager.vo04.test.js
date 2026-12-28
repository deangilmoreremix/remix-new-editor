import { describe, it, expect, vi } from 'vitest';
import { ModelManager } from '../../../cinegen/lib/local-ai/manager';
import { ConsentStore } from '../../../cinegen/lib/local-ai/consent';

const ID = 'smollm2-360m-instruct';
const memStore = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };
function make({ usageBytes, loaded }) {
  const markers = [];
  const cache = {
    usageByRepo: async () => ({ 'HuggingFaceTB/SmolLM2-360M-Instruct': { bytes: usageBytes } }),
    deleteRepo: vi.fn(async () => 0),
    store: { setMarker: vi.fn(async (m) => { markers.push(m); }), listMarkers: async () => markers, deleteMarker: vi.fn() },
  };
  const loader = { prepare: vi.fn(async (_m, _b, h) => { h.onProgress(loaded / 2, loaded); h.onProgress(loaded, loaded); }) };
  const mgr = new ModelManager({ cache, consent: new ConsentStore(memStore()), loader, capabilities: async () => ({ backends: ['wasm'], storage: { quota: 1e12, usage: 0 } }) });
  return { mgr, cache, markers };
}

describe('model manager: the size recorded for an installed model', () => {
  it('uses what was downloaded when the stored size is read too early (it once said 1 MB for a 372 MB model)', async () => {
    const { mgr, markers } = make({ usageBytes: 1_048_576, loaded: 390_074_230 });
    await mgr.download(ID, { acceptedLicence: true, backend: 'wasm' });
    expect(mgr.state(ID).installedBytes).toBe(390_074_230);
    expect(markers[0].bytes).toBe(390_074_230);
    await mgr.refresh(); expect(mgr.state(ID).installedBytes).toBe(390_074_230);
  });
  it('keeps the stored size when it is the larger figure', async () => {
    const { mgr } = make({ usageBytes: 391_000_000, loaded: 390_074_230 });
    await mgr.download(ID, { acceptedLicence: true, backend: 'wasm' });
    expect(mgr.state(ID).installedBytes).toBe(391_000_000);
  });
});
