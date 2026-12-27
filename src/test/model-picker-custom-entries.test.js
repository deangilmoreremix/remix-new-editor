// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { mountTemplateModelSelector } from '../lib/modelSelectorUI.js';

const entry = (id, type) => ({ id, name: id, type, family: { provider: 'suno', provider_name: 'Suno' }, variantIds: new Set([id]), searchText: id, variantsByMode: {} });
const entries = [entry('talk', 'speech'), entry('song', 'music')];
const tabs = [{ id: 'speech', label: 'Speech' }, { id: 'music', label: 'Music' }];

let picker;
function open(extra = {}) {
  const anchor = document.body.appendChild(document.createElement('button'));
  picker = mountTemplateModelSelector({ anchor, entries, tabs, selectedModelId: 'song', ...extra });
  picker.open();
  return picker.panel;
}
const ids = (p) => [...p.querySelectorAll('[data-entry-id]')].map((b) => b.dataset.entryId);

afterEach(() => { picker.cleanup(); document.body.innerHTML = ''; });

describe('model picker with custom entries', () => {
  it('shows All plus the given tabs', () => {
    expect([...open().querySelectorAll('[data-category]')].map((b) => b.dataset.category)).toEqual(['all', 'speech', 'music']);
  });
  it('filters by tab', () => {
    const p = open();
    p.querySelector('[data-category="speech"]').click();
    expect(ids(p)).toEqual(['talk']);
  });
  it('marks the selected entry', () => {
    expect(open().querySelector('[data-entry-id="song"]').getAttribute('aria-pressed')).toBe('true');
  });
  it('reports the picked entry', () => {
    const onSelectModel = vi.fn();
    open({ onSelectModel }).querySelector('[data-entry-id="talk"]').click();
    expect(onSelectModel).toHaveBeenCalledWith(entries[0], 'all');
  });
  it('keeps quotes and angle brackets in search', () => {
    const p = open();
    const input = p.querySelector('input');
    input.value = 'a"<b';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(p.querySelector('input').value).toBe('a"<b');
    expect(p.querySelector('b')).toBeNull();
  });
  it('stays on screen when measured mid-animation', () => {
    // While opening, the panel is scaled down, so its visual width is narrower than its layout width.
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ left: 100, right: 440, top: 100, bottom: 120, width: 340, height: 20 }));
    const width = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(358);
    window.innerWidth = 390;
    expect(open().style.left).toBe('16px');
    rect.mockRestore();
    width.mockRestore();
    window.innerWidth = 1024;
  });
  it('keeps keyboard focus on the tab or provider that was pressed', () => {
    const p = open();
    for (const sel of ['[data-category="speech"]', '[data-provider="suno"]']) {
      p.querySelector(sel).focus();
      p.querySelector(sel).click();
      expect(document.activeElement).toBe(p.querySelector(sel));
    }
  });
});
