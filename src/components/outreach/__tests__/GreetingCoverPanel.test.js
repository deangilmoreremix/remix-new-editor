// @vitest-environment jsdom
// VO-09: the settings panel under "Lip sync" (jsdom, no browser: the real layout was not checked here).
import { describe, it, expect, vi } from 'vitest';
import { createGreetingCoverPanel } from '../../../components/outreach/GreetingCoverPanel.js';
import { defaultDraft } from '../../../lib/outreach/draft.js';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };
const toggle = (on, onChange, { label } = {}) => { const b = el('button'); b.type = 'button'; b.setAttribute('role', 'switch'); b.setAttribute('aria-label', label || ''); b.setAttribute('aria-checked', String(on)); b.addEventListener('click', () => onChange(!on)); return b; };
function mount(patch = {}) {
  const draft = defaultDraft(); Object.assign(draft, patch);
  const persist = vi.fn(); const host = el('div'); document.body.replaceChildren(host);
  const ref = {};
  const rerender = () => { host.replaceChildren(ref.panel.render()); };
  ref.panel = createGreetingCoverPanel({ getDraft: () => draft, persist, rerender, ui: { el, toggle } });
  rerender();
  return { draft, persist, host };
}
const q = (s) => document.querySelector(s);

describe('greeting cover panel', () => {
  it('explains itself, says the greeting is synthetic, and everything is off by default', () => {
    const { host, draft } = mount();
    expect(host.textContent).toContain('Covers the presenter while the personalised greeting plays, so no lip-sync is needed. The greeting is a synthetic voice. The picture cover shows a dark card with the prospect\u2019s approved picture (no name); the name appears only if you switch on the Name card. Nothing here changes your mouth or face.');
    expect(q('[data-greeting-name-card] [role=switch]').getAttribute('aria-checked')).toBe('false');
    expect(q('[data-greeting-cover-mode]').value).toBe('none');
    expect(q('[data-greeting-disclosure] [role=switch]').getAttribute('aria-checked')).toBe('false');
    expect(draft.greetingCover).toBeUndefined(); // nothing is written until the customer chooses
  });
  it('choosing is saved, resets the made campaign, and shows the options', () => {
    const { draft, persist } = mount({ campaign: { id: 'x' } });
    q('[data-greeting-name-card] [role=switch]').click();
    expect(draft.greetingCover.nameCard.on).toBe(true); expect(draft.campaign).toBe(null); expect(persist).toHaveBeenCalled();
    expect(q('[data-greeting-card-style]')).toBeTruthy(); expect(q('[data-greeting-card-position]')).toBeTruthy();
    const mode = q('[data-greeting-cover-mode]'); mode.value = 'cutaway'; mode.dispatchEvent(new Event('change'));
    expect(draft.greetingCover.mode).toBe('cutaway'); expect(q('[data-greeting-cover-asset]')).toBeTruthy();
    q('[data-greeting-disclosure] [role=switch]').click();
    expect(draft.greetingCover.disclosure.on).toBe(true);
  });
  it('shows nothing for "same audio" campaigns (no greeting to cover), and says why a cover is not used with lip-sync', () => {
    const same = mount({ kind: 'same' }); expect(same.host.textContent).toBe('');
    const { draft } = mount({ greetingCover: { mode: 'cutaway' }, voice: { ...defaultDraft().voice, lipsync: true } });
    expect(draft.greetingCover.mode).toBe('cutaway');
    expect(q('[data-greeting-cover-problem]').textContent).toMatch(/Lip-sync is on/);
  });
});
