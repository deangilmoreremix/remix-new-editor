// @vitest-environment jsdom
// PR 632 review: each panel added a callback to the module-level status listener set and never removed it, so a panel that was gone kept its
// segment sample buffers alive and kept being called for every status event.
import { describe, it, expect, vi } from 'vitest';

const live = new Set();
vi.mock('../../../lib/outreach/localVoiceover.js', async () => {
  const real = await vi.importActual('../../../lib/outreach/localVoiceover.js');
  return { ...real, onLocalVoiceStatus: (fn) => { live.add(fn); return () => { live.delete(fn); }; } };
});
const { createLocalVoicePanel } = await import('../LocalVoicePanel.js');
const { defaultDraft } = await import('../../../lib/outreach/draft.js');

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const button = (label) => { const b = el('button', '', label); b.type = 'button'; return b; };
function mount() {
  const draft = defaultDraft(); draft.voice = { ...draft.voice, mode: 'local' }; draft.contacts = [{ id: 'c1', firstName: 'Nguyen' }];
  const host = el('div'); document.body.appendChild(host); const ref = {};
  const panel = createLocalVoicePanel({
    getDraft: () => draft, persist: vi.fn(), rerender: () => host.replaceChildren(ref.panel.render()), ui: { el, button },
    previewContact: () => draft.contacts[0], previewLine: () => 'Hi Nguyen!', synth: vi.fn(), saveGreeting: vi.fn(), insertLine: vi.fn(),
    videoSeconds: () => 20, speechStartSec: () => undefined, device: { webAssembly: true, webGpu: true, deviceMemoryGb: 8, cores: 8, indexedDb: true },
  });
  ref.panel = panel; host.replaceChildren(panel.render());
  return { host, panel };
}

describe('LocalVoicePanel status subscription', () => {
  it('subscribes once however often it renders, and destroy() removes the listener', () => {
    live.clear();
    const { host, panel } = mount();
    panel.render(); panel.render();
    expect(live.size).toBe(1);
    expect(typeof panel.destroy).toBe('function');
    panel.destroy();
    expect(live.size).toBe(0);
    panel.destroy(); // idempotent
    host.remove();
  });
  it('lets go by itself when a status event finds its progress box detached, and again subscribes when the step is shown again', () => {
    live.clear();
    const { host, panel } = mount();
    expect(live.size).toBe(1);
    host.remove(); // the studio closed: the panel's elements are no longer in the document
    [...live].forEach((f) => f({ phase: 'idle', message: '', fraction: 0, device: '' }));
    expect(live.size).toBe(0);
    document.body.appendChild(host); host.replaceChildren(panel.render()); // shown again
    expect(live.size).toBe(1);
  });
});
