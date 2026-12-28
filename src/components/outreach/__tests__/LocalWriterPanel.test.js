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
const dispose = vi.fn();

vi.mock('../../../lib/outreach/localLlm.js', async () => {
  const real = await vi.importActual('../../../lib/outreach/localLlm.js');
  return { ...real, LOCAL_MODEL_ID: 'smollm2-360M', localRuntime: async () => ({ rt: { manager, client: { request, dispose } }, model, refOf: (m, backend) => ({ id: m.id, backend }) }) };
});
vi.mock('../../../cinegen/lib/local-ai/capabilities', () => ({ detectCapabilities: async () => device }));

const { createLocalWriterPanel } = await import('../LocalWriterPanel.js');

const el = (tag, cls = '', txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
const field = (label, input) => { const w = el('label'); w.append(el('span', '', label), input); return w; };
const flush = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 0)); };

function setup(draftOver = {}, extra = {}) {
  const draft = { contacts: [{ id: 1, firstName: 'Dana', company: 'Harbor Dental' }], research: { 1: { approved: { city: 'Tampa' }, overrides: {} } }, captions: null, ...draftOver };
  const applied = [];
  const host = el('div'); document.body.appendChild(host);
  const holder = {};
  const rerender = () => { host.replaceChildren(holder.panel.render()); };
  holder.panel = createLocalWriterPanel({ getDraft: () => draft, applyDraft: (...a) => applied.push(a), rerender, ui: { el, button, field }, ...extra });
  rerender();
  return { host, applied, rerender, q: (sel) => host.querySelector(sel), qa: (sel) => [...host.querySelectorAll(sel)] };
}
const open = async (t) => { t.q('[data-local-writer-toggle]').click(); await flush(); };

beforeEach(() => {
  try { localStorage.clear(); } catch { /* none */ } document.body.innerHTML = ''; Object.assign(state, { status: 'not-installed', backend: 'webgpu', progress: 0, installedBytes: 0 });
  device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: true }; reply = 'Hi {{firstname}}, we have helped 500 clinics.';
  request.mockClear(); dispose.mockClear(); manager.download.mockClear(); manager.remove.mockClear(); manager.cancel.mockClear(); manager.requireInstalled.mockReset();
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

  // ---- VO-04: tone, write again, fitting the field, hearing the script, freeing memory
  it('sends the brand tone to the model as a tone, not a fact, and keeps it out of the facts list', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = 'Hi {{firstname}}, I made this for Harbor Dental.';
    const t = setup(); await open(t);
    t.q('[data-local-writer-contact]').value = '1'; t.q('[data-local-writer-contact]').dispatchEvent(new Event('change'));
    const tone = t.q('[data-local-writer-tone]'); tone.value = 'warm and plain-spoken'; tone.dispatchEvent(new Event('input'));
    t.q('[data-local-writer-task=intro]').click(); t.q('[data-local-writer-go]').click(); await flush();
    const msgs = request.mock.calls[0][0].messages; const last = msgs[msgs.length - 1].content;
    expect(last).toMatch(/Tone of voice: warm and plain-spoken/);
    expect(msgs.slice(0, -1).map((m) => m.content).join('\n')).not.toMatch(/warm and plain-spoken/);
    expect(t.q('[data-local-writer-facts]').textContent).not.toMatch(/warm/);
  });
  it('Write again asks for a different wording (variant above 0); the first try is repeatable (variant 0)', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = 'Book a call';
    const t = setup(); await open(t);
    t.q('[data-local-writer-task=cta]').click(); t.q('[data-local-writer-go]').click(); await flush();
    expect(request.mock.calls[0][0].variant).toBe(0);
    t.q('[data-local-writer-again]').click(); await flush();
    expect(request.mock.calls[1][0].variant).toBe(1);
    t.q('[data-local-writer-again]').click(); await flush();
    expect(request.mock.calls[2][0].variant).toBe(2);
  });
  it('a template draft has no Write again (it would be the same text)', async () => {
    device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: false };
    const t = setup(); await open(t); t.q('[data-local-writer-go]').click(); await flush();
    expect(t.q('[data-local-writer-draft]')).toBeTruthy(); expect(t.q('[data-local-writer-again]')).toBeNull();
  });
  it('fits an intro to the 70 character greeting without cutting a word or a {{token}}, and says so', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 });
    reply = 'Hi {{firstname}}, I made this short video for Harbor Dental. I would like to ask you for a call about it next week.';
    const t = setup(); await open(t);
    t.q('[data-local-writer-task=intro]').click(); t.q('[data-local-writer-go]').click(); await flush();
    expect(t.host.textContent).toMatch(/holds 70 characters/);
    const box = t.q('[data-local-writer-checked]'); if (box) { box.checked = true; box.dispatchEvent(new Event('change')); }
    t.q('[data-local-writer-accept]').click();
    expect(t.applied[0][0]).toBe('intro');
    expect(t.applied[0][1]).toBe('Hi {{firstname}}, I made this short video for Harbor Dental.');
    expect(t.host.textContent).toMatch(/shortened to fit the 70 character limit/);
  });
  it('"Try the model anyway" is remembered while the model is on the device, so a later visit does not ask again', async () => {
    device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: false };
    Object.assign(state, { status: 'installed', installedBytes: 390e6 }); reply = 'Book a 15 minute call';
    const first = setup(); await open(first);
    first.q('[data-local-writer-force]').click(); await flush();
    document.body.innerHTML = '';
    const t = setup(); await open(t);
    expect(t.q('[data-local-writer-force]')).toBeNull();
    expect(t.q('[data-local-writer-model]').textContent).toMatch(/is on this device/);
    t.q('[data-local-writer-task=cta]').click(); t.q('[data-local-writer-go]').click(); await flush();
    expect(request).toHaveBeenCalledTimes(1);
    t.q('[data-local-writer-delete]').click(); await flush();
    document.body.innerHTML = ''; Object.assign(state, { status: 'installed' });
    const t3 = setup(); await open(t3); expect(t3.q('[data-local-writer-force]')).toBeTruthy(); // deleting the model forgets the choice
  });
  it('the size shown the moment a download finishes is the real size (it once flashed "1 MB")', async () => {
    const t = setup(); await open(t);
    manager.download.mockImplementationOnce(async () => { Object.assign(state, { status: 'downloading', progress: 0.5, loadedBytes: 195e6, totalBytes: 390e6 }); listeners.forEach((f) => f()); Object.assign(state, { status: 'installed', progress: 1, installedBytes: 390e6 }); listeners.forEach((f) => f()); });
    t.q('[data-local-writer-download]').click(); await flush();
    expect(manager.download).toHaveBeenCalledTimes(1);
    expect(t.q('[data-local-writer-model]').textContent).toMatch(/is on this device \(372 MB\)/);
    expect(t.q('[data-local-writer-model]').textContent).not.toMatch(/Downloading/);
  });
  it('a processor-only device with no model yet still asks first', async () => {
    device = { hasWasm: true, hasIndexedDb: true, hasWebGpu: false };
    const t = setup(); await open(t);
    expect(t.q('[data-local-writer-force]')).toBeTruthy();
  });
  it('an accepted intro names {{company}}, not the prospect it was written for (one greeting template serves every prospect)', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 });
    reply = 'Hi {{firstname}}, I made this short video for Harbor Dental.';
    const t = setup(); await open(t);
    t.q('[data-local-writer-contact]').value = '1'; t.q('[data-local-writer-contact]').dispatchEvent(new Event('change'));
    t.q('[data-local-writer-task=intro]').click(); t.q('[data-local-writer-go]').click(); await flush();
    const box = t.q('[data-local-writer-checked]'); if (box) { box.checked = true; box.dispatchEvent(new Event('change')); }
    t.q('[data-local-writer-accept]').click();
    expect(t.applied[0][1]).toBe('Hi {{firstname}}, I made this short video for {{company}}.');
  });
  it('hands a script to the free local voice and plays it; [pause] and {{link}} are not spoken and the name is filled in', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = '[pause]\nI made this for Harbor Dental.\nHi {{firstname}}, pick a time.\n{{link}}';
    const speak = vi.fn(async () => new Blob([new Uint8Array(8)], { type: 'audio/wav' }));
    URL.createObjectURL = vi.fn(() => 'blob:fake'); URL.revokeObjectURL = vi.fn();
    const t = setup({}, { speak }); await open(t);
    t.q('[data-local-writer-contact]').value = '1'; t.q('[data-local-writer-contact]').dispatchEvent(new Event('change'));
    t.q('[data-local-writer-task=script]').click(); t.q('[data-local-writer-go]').click(); await flush();
    const box = t.q('[data-local-writer-checked]'); if (box) { box.checked = true; box.dispatchEvent(new Event('change')); }
    t.q('[data-local-writer-hear]').click(); await flush();
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak.mock.calls[0][0]).toBe('I made this for Harbor Dental. Hi Dana, pick a time.');
    expect(t.q('[data-local-writer-audio]').getAttribute('src')).toBe('blob:fake');
    expect(t.applied).toEqual([]); // hearing it applies nothing
  });
  it('shows no voice button when the app gives the panel no voice', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = 'Book a call';
    const t = setup(); await open(t); t.q('[data-local-writer-go]').click(); await flush();
    expect(t.q('[data-local-writer-hear]')).toBeNull();
  });
  it('Free memory stops the worker but keeps the download', async () => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 });
    const t = setup(); await open(t);
    t.q('[data-local-writer-free]').click(); await flush();
    expect(dispose).toHaveBeenCalledTimes(1); expect(manager.remove).not.toHaveBeenCalled();
    expect(t.host.textContent).toMatch(/stays downloaded/);
  });
  it('a dropped connection is explained in plain words, nothing is kept, and the Download button comes back for a retry', async () => {
    manager.download.mockImplementationOnce(async () => { throw new Error('network error'); });
    const t = setup(); await open(t);
    t.q('[data-local-writer-download]').click(); await flush();
    expect(t.host.textContent).toMatch(/interrupted by a network problem. Nothing was kept/);
    expect(t.q('[data-local-writer-download]')).toBeTruthy();
    t.q('[data-local-writer-download]').click(); await flush(); // the retry works
    expect(manager.download).toHaveBeenCalledTimes(2); expect(t.q('[data-local-writer-delete]')).toBeTruthy();
  });
  it('an unrelated download error keeps its own message', async () => {
    manager.download.mockImplementationOnce(async () => { throw new Error('Not enough browser storage: 372 MB needed, about 100 MB free.'); });
    const t = setup(); await open(t); t.q('[data-local-writer-download]').click(); await flush();
    expect(t.host.textContent).toMatch(/Not enough browser storage/);
  });

  // --- PR 632 review fixes: the voice preview
  const readyScript = async (speak) => {
    Object.assign(state, { status: 'installed', installedBytes: 277e6 }); reply = 'Hi {{firstname}}, pick a time.';
    URL.createObjectURL = vi.fn(() => 'blob:fake'); URL.revokeObjectURL = vi.fn();
    const t = setup({}, { speak }); await open(t);
    t.q('[data-local-writer-contact]').value = '1'; t.q('[data-local-writer-contact]').dispatchEvent(new Event('change'));
    t.q('[data-local-writer-task=script]').click(); t.q('[data-local-writer-go]').click(); await flush();
    const box = t.q('[data-local-writer-checked]'); if (box) { box.checked = true; box.dispatchEvent(new Event('change')); }
    return t;
  };
  it('Stop during engine start-up is not lost: a preview whose speech still completes makes no audio', async () => {
    let finish;
    const speak = vi.fn(() => new Promise((res) => { finish = () => res(new Blob([new Uint8Array(8)], { type: 'audio/wav' })); })); // ignores the signal, like speakLocal while it awaits the engine
    const t = await readyScript(speak);
    t.q('[data-local-writer-hear]').click(); await flush();
    t.q('[data-local-writer-hear-stop]').click(); await flush();
    finish(); await flush(); // synthesis finishes anyway
    expect(URL.createObjectURL).not.toHaveBeenCalled();
    expect(t.q('[data-local-writer-audio]')).toBeNull();
    expect(t.host.textContent).toMatch(/Stopped/);
    expect(t.q('[data-local-writer-hear]').disabled).toBe(false); // the Hear button is usable again
  });
  it('Discard clears the preview: it stops a running one and revokes a finished one', async () => {
    let signal; let finish;
    const speak = vi.fn((_t, o) => new Promise((res) => { signal = o.signal; finish = () => res(new Blob([new Uint8Array(8)])); }));
    const t = await readyScript(speak);
    t.q('[data-local-writer-hear]').click(); await flush();
    t.q('[data-local-writer-discard]').click(); await flush();
    expect(signal.aborted).toBe(true); // synthesis is cancelled when the draft goes away
    finish(); await flush();
    expect(URL.createObjectURL).not.toHaveBeenCalled(); expect(t.q('[data-local-writer-audio]')).toBeNull();
    // a finished preview keeps an object URL until the draft is discarded
    const t2 = await readyScript(vi.fn(async () => new Blob([new Uint8Array(8)])));
    t2.q('[data-local-writer-hear]').click(); await flush();
    expect(t2.q('[data-local-writer-audio]')).toBeTruthy();
    t2.q('[data-local-writer-discard]').click(); await flush();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake'); expect(t2.q('[data-local-writer-audio]')).toBeNull();
  });
  it('changing the prospect or the task drops the preview audio of the draft that is gone', async () => {
    const t = await readyScript(vi.fn(async () => new Blob([new Uint8Array(8)])));
    t.q('[data-local-writer-hear]').click(); await flush();
    t.q('[data-local-writer-task=cta]').click(); await flush();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });
});
