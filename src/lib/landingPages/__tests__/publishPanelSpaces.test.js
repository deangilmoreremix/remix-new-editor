// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { publishPanel } from '../../../components/landingPages/publishPanel.js';

const setup = () => {
  const state = { page: { id: 'abcd1234efgh', title: 'T', published: false, config: {} } };
  const box = publishPanel({ getPage: () => state.page, onChange: (config) => { state.page = { ...state.page, config }; }, pageUrl: () => 'https://x.test/p/1' });
  document.body.innerHTML = ''; document.body.appendChild(box);
  return { box, state };
};
const type = (el, text) => { el.focus(); let cur = ''; for (const ch of text) { cur += ch; el.value = cur; el.dispatchEvent(new Event('input', { bubbles: true })); cur = el.value; } };

describe('publish text boxes keep spaces while typing', () => {
  it.each(['seoTitle', 'metaDescription', 'ogTitle', 'ogDescription'])('%s survives a refresh (autosave) mid-typing', (key) => {
    const { box, state } = setup();
    const el = box.querySelector(`[data-publish-field="${key}"]`);
    type(el, 'Hello big ');
    box.refresh();                       // what a save does while the owner keeps typing
    expect(el.value).toBe('Hello big ');
    type(el, 'Hello big world');
    expect(el.value).toBe('Hello big world');
    expect(state.page.config.publish[key]).toBe('Hello big world');
    type(el, 'Done  ');
    el.dispatchEvent(new Event('change', { bubbles: true }));   // leaving the box
    expect(el.value).toBe('Done');
  });
  it('a refresh still replaces a box that is not being edited', () => {
    const { box, state } = setup();
    const el = box.querySelector('[data-publish-field="seoTitle"]');
    state.page = { ...state.page, config: { publish: { seoTitle: 'Restored title' } } };
    box.refresh();
    expect(el.value).toBe('Restored title');
  });
});
