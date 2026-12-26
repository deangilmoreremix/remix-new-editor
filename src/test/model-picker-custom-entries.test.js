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
});
