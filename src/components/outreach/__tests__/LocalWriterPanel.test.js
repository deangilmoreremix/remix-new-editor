// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const state = { status: 'not-installed', backend: 'webgpu', progress: 0, loadedBytes: 0, totalBytes: 0, installedBytes: 0 };
const listeners = new Set();
const manager = {
  refresh: vi.fn(async () => {}), state: vi.fn(() => state), subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  download: vi.fn(async () => { Object.assign(state, { status: 'installed', installedBytes: 277e6 }); }), cancel: vi.fn(), remove: vi.fn(async () => { Object.assign(state, { status: 'not-installed' }); }),
  requireInstalled: vi.fn(),
};
const model = { id: 'smollm2-360M', name: 'SmolLM2 360M Instruct (writing helper)', sizeBytes: { wasm: 392 * 1048576, webgpu: 277 * 1048576 }, licence: { name: 'Apache-2.0' } };
let device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: true };
let reply = 'Hi {{firstname}}, we have helped 500 clinics.';
const request = vi.fn(async () => ({ text: reply }));

vi.mock('../../../lib/outreach/localLlm.js', async () => {
  const real = await vi.importActual('../../../lib/outreach/localLlm.js');
  return { ...real, LOCAL_MODEL_ID: 'smollm2-360M', localRuntime: async () => ({ rt: { manager, client: { request } }, model, refOf: (m, backend) => ({ id: m.id, backend }) }) };
});
vi.mock('../../../cinegen/lib/local-ai/capabilities', () => ({ detectCapabilities: async () => device }));

const { createLocalWriterPanel } = await import('../LocalWriterPanel.js');

const el = (tag, cls = '', txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const field = (label, input) => { const w = el('label'); w.append(el('span', '', label), input); return w; };
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

function setup(draftOver = {}) {
  const draft = { contacts: [{ id: 1, firstName: 'Dana', company: 'Harbor Dental' }], research: { 1: { approved: { city: 'Tampa' }, overrides: {} } }, captions: null, ...draftOver };
  const applied = [];
  const host = el('div'); document.body.appendChild(host);
  const holder = {};
  const rerender = () => { host.replaceChildren(holder.panel.render()); };
  holder.panel = createLocalWriterPanel({ getDraft: () => draft, applyDraft: (...a) => applied.push(a), rerender, ui: { el, button, field } });
  rerender();
  return { host, applied, rerender, q: (sel) => host.querySelector(sel), qa: (sel) => [...host.querySelectorAll(sel)] };
}
const open = async (t) => { t.q('[data-local-writer-toggle]').click(); await flush(); };

beforeEach(() => {
  document.body.innerHTML = ''; Object.assign(state, { status: 'not-installed', backend: 'webgpu', progress: 0, installedBytes: 0 });
  device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: true }; reply = 'Hi {{firstname}}, we have helped 500 clinics.';
  request.mockClear(); manager.download.mockClear(); manager.requireInstalled.mockReset();
});

describe('Write with a model on this device', () => {
  it('starts closed and loads nothing', () => {
    const t = setup();
    expect(t.q('[data-local-writer]')).toBeTruthy(); expect(t.q('[data-local-writer-go]')).toBeNull();
    expect(manager.download).not.toHaveBeenCalled();
  });
  it('shows the size and licence before download, and downloads only on the button', async () => {
    const t = setup(); await open(t);
    expect(t.q('[data-local-writer-model]').textContent).toMatch(/about 277 MB/); expect(t.q('[data-local-writer-model]').textContent).toMatch(/Apache-2.0/);
    expect(manager.download).not.toHaveBeenCalled();
    t.q('[data-local-writer-download]').click(); await flush();
    expect(manager.download).toHaveBeenCalledWith('smollm2-360M', expect.objectContaining({ acceptedLicence: true }));
    expect(t.q('[data-local-writer-delete]')).toBeTruthy(); // installed: a Delete button
  });
  it('shows progress with Cancel while downloading, and Delete removes the model', async () => {
    Object.assign(state, { status: 'downloading', progress: 0.4, loadedBytes: 110e6, totalBytes: 277e6 });
    const t = setup(); await open(t);
    expect(t.q('[role=progressbar]').getAttribute('aria-valuenow')).toBe('40');
    t.q('[data-local-writer-cancel]').click(); expect(manager.cancel).toHaveBeenCalled();
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); const t2 = setup(); await open(t2);
    t2.q('[data-local-writer-delete]').click(); await flush(); expect(manager.remove).toHaveBeenCalled();
  });
  it('on a device without WebGPU it uses templates and says so plainly, and writes without any model call', async () => {
    device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: false }; Object.assign(state, { status: 'installed' });
    const t = setup(); await open(t);
    expect(t.q('[data-local-writer-fallback]').textContent).toMatch(/no WebGPU/); expect(t.q('[data-local-writer-download]')).toBeNull();
    t.q('[data-local-writer-go]').click(); await flush();
    expect(request).not.toHaveBeenCalled();
    expect(t.q('[data-local-writer-draft]').textContent).toMatch(/built-in template/);
  });
  it('lists only the approved facts, and what it left out', async () => {
    const t = setup(); await open(t);
    t.q('[data-local-writer-contact]').value = '1'; t.q('[data-local-writer-contact]').dispatchEvent(new Event('change'));
    const facts = t.q('[data-local-writer-facts]').textContent;
    expect(facts).toMatch(/City: Tampa/); expect(facts).toMatch(/Prospect first name: Dana/); expect(facts).toMatch(/Not used/);
  });
  it('shows what the model added, and the draft cannot be used until it is checked; nothing is applied by itself', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 });
    const t = setup(); await open(t);
    t.q('[data-local-writer-task=intro]').click();
    t.q('[data-local-writer-go]').click(); await flush();
    expect(request).toHaveBeenCalledTimes(1);
    expect(t.q('[data-local-writer-grounding]').textContent).toMatch(/500/);
    expect(t.applied).toEqual([]);
    const use = t.q('[data-local-writer-accept]'); expect(use.disabled).toBe(true);
    const box = t.q('[data-local-writer-checked]'); box.checked = true; box.dispatchEvent(new Event('change'));
    expect(t.q('[data-local-writer-accept]').disabled).toBe(false);
    expect(t.applied).toEqual([]);
    t.q('[data-local-writer-accept]').click();
    expect(t.applied).toHaveLength(1); expect(t.applied[0][0]).toBe('intro');
  });
  it('a draft with nothing added can be used straight away, and Discard drops it', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = 'Book a call';
    const t = setup(); await open(t);
    t.q('[data-local-writer-task=cta]').click(); t.q('[data-local-writer-go]').click(); await flush();
    expect(t.q('[data-local-writer-checked]')).toBeNull(); expect(t.q('[data-local-writer-accept]').disabled).toBe(false);
    t.q('[data-local-writer-discard]').click(); expect(t.q('[data-local-writer-draft]')).toBeNull(); expect(t.applied).toEqual([]);
  });
  it('the summary needs captions first', async () => {
    Object.assign(state, { status: 'installed' });
    const t = setup(); await open(t);
    t.q('[data-local-writer-task=summary]').click(); t.q('[data-local-writer-go]').click(); await flush();
    expect(t.host.textContent).toMatch(/captions first/);
  });
});
