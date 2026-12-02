import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createPersonalizeStore } from '../personalizeStore.js';
import { startPersonalizeRails, stopPersonalizeRails } from '../personalizeRails.js';
import { defaultDraft } from '../personalizeDraft.js';

const CARD = (extra = '', frameExtra = '') => `
  <article class="mmx-card" ${extra}>
    <div data-mmx-card-media><div class="mmx-frame" ${frameExtra} style="width:380px;height:214px"><video></video></div></div>
    <h3>Title</h3>
    <div data-mmx-card-actions><button class="view">View prompt</button><button class="pz">Personalize</button></div>
  </article>`;

let store;
const tick = (ms = 200) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; }
    observe(el) { this.cb([{ target: el, isIntersecting: true }]); }
    unobserve() {}
    disconnect() {}
  };
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} };
  store = createPersonalizeStore({ load: defaultDraft, save: () => {} });
});

afterEach(() => {
  stopPersonalizeRails();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('personalize sidebar on template cards', () => {
  it('adds one collapsed sidebar inside each template card frame', async () => {
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('.mmx-frame > [data-pz-rail]')).toHaveLength(2);
    const tab = document.querySelector('[data-pz-rail] button');
    expect(tab.getAttribute('aria-expanded')).toBe('false');
    expect(document.querySelector('[data-pz-rail] [role=group]').style.display).toBe('none');
  });

  it('does not touch the card\'s buttons, title or any markup outside the video frame', () => {
    document.body.innerHTML = CARD();
    const card = document.querySelector('.mmx-card');
    const before = [...card.children].map((c) => c.querySelector('.mmx-frame') ? '' : c.outerHTML).join('|');
    startPersonalizeRails({ store });
    const after = [...card.children].map((c) => c.querySelector('.mmx-frame') ? '' : c.outerHTML).join('|');
    expect(after).toBe(before);
    expect(card.querySelector('[data-mmx-card-actions]').outerHTML).toContain('View prompt');
  });

  it('skips before/after cards (card or frame opted out) and non-template frames', () => {
    document.body.innerHTML = CARD('data-no-personalize') + CARD('', 'data-no-personalize') +
      '<div class="mmx-frame" id="hero"></div><div class="landing-video"></div>';
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(0);
  });

  it('expands on click, focuses the first input, closes on Escape and returns focus', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    const tab = document.querySelector('[data-pz-rail] button');
    tab.click();
    const panel = document.querySelector('[data-pz-rail] [role=group]');
    expect(panel.style.display).toBe('block');
    expect(tab.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement.id).toMatch(/-firstName$/);
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(panel.style.display).toBe('none');
    expect(document.activeElement).toBe(tab);
  });

  it('typing in one card personalizes every card (shared state, live overlays)', async () => {
    document.body.innerHTML = CARD() + CARD();
    startPersonalizeRails({ store });
    document.querySelector('[data-pz-rail] button').click();
    const input = document.querySelector('[data-pz-rail] input[id$="-firstName"]');
    input.value = 'Jordan';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await tick();
    const frames = [...document.querySelectorAll('.mmx-frame')];
    expect(frames.every((f) => f.querySelector('[data-pz-overlay]')?.textContent.includes('Jordan'))).toBe(true);
    const otherInput = document.querySelectorAll('[data-pz-rail] input[id$="-firstName"]')[1];
    expect(otherInput.value).toBe('Jordan');
  });

  it('keeps clicks and keys inside the sidebar from reaching a clickable card', () => {
    document.body.innerHTML = CARD();
    const card = document.querySelector('.mmx-card');
    const seen = [];
    ['click', 'keydown'].forEach((t) => card.addEventListener(t, () => seen.push(t)));
    startPersonalizeRails({ store });
    const tab = document.querySelector('[data-pz-rail] button');
    tab.click();
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect(seen).toEqual([]);
  });

  it('Clear removes the overlays; later frames still get a sidebar', async () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    store.useSample();
    await tick();
    expect(document.querySelector('[data-pz-overlay]')).not.toBeNull();
    store.clear();
    await tick();
    expect(document.querySelector('[data-pz-overlay]')).toBeNull();
    document.body.insertAdjacentHTML('beforeend', CARD());
    await tick();
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(2);
  });

  it('is idempotent', () => {
    document.body.innerHTML = CARD();
    startPersonalizeRails({ store });
    startPersonalizeRails({ store });
    expect(document.querySelectorAll('[data-pz-rail]')).toHaveLength(1);
  });
});
