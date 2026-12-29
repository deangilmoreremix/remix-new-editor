// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyOffFrameGroupCompat, applyRenderCompatFinal25, boxOutside, layoutBoxIn } from '../renderCompatFinal25.js';

// jsdom has no layout: give elements the offset geometry a browser would report.
const geo = (el, { l = 0, t = 0, w = 0, h = 0, parent = null }) => {
  Object.defineProperty(el, 'offsetLeft', { value: l, configurable: true });
  Object.defineProperty(el, 'offsetTop', { value: t, configurable: true });
  Object.defineProperty(el, 'offsetWidth', { value: w, configurable: true });
  Object.defineProperty(el, 'offsetHeight', { value: h, configurable: true });
  Object.defineProperty(el, 'offsetParent', { value: parent, configurable: true });
};
const build = (cardTop) => {
  document.body.innerHTML = '<div class="remotion-scaffold-x"><div id="host"><div id="card"><i data-hf-opacity-group></i></div></div></div>';
  const sc = document.querySelector('.remotion-scaffold-x'), host = document.getElementById('host'), card = document.getElementById('card');
  Object.defineProperty(sc, 'clientWidth', { value: 1920, configurable: true });
  Object.defineProperty(sc, 'clientHeight', { value: 1080, configurable: true });
  geo(host, { w: 1080, h: 1920, parent: sc });
  geo(card, { l: 170, t: cardTop, w: 741, h: 170, parent: host });
  return { sc, host, card };
};

describe('slice final40 renderCompatFinal25: no opacity-group marker on an element whose layout box is outside the frame', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('boxOutside: below, right, above, left and inside', () => {
    expect(boxOutside({ x: 0, y: 1080, w: 10, h: 10 }, 1920, 1080)).toBe(true);
    expect(boxOutside({ x: 1920, y: 0, w: 10, h: 10 }, 1920, 1080)).toBe(true);
    expect(boxOutside({ x: 0, y: -20, w: 10, h: 20 }, 1920, 1080)).toBe(true);
    expect(boxOutside({ x: -10, y: 0, w: 10, h: 10 }, 1920, 1080)).toBe(true);
    expect(boxOutside({ x: 0, y: 1070, w: 10, h: 10 }, 1920, 1080)).toBe(false);
  });
  it('layoutBoxIn sums the offsets up to the scaffold and gives null for a detached chain', () => {
    const { sc, card } = build(1590);
    expect(layoutBoxIn(card, sc)).toEqual({ x: 170, y: 1590, w: 741, h: 170 });
    const lone = document.createElement('div'); geo(lone, { parent: null });
    expect(layoutBoxIn(lone, sc)).toBeNull();
  });
  it('removes the marker of a card whose layout box is below the frame (instagram-follow: layout y 1590 in a 1080 high frame)', () => {
    const { sc, card } = build(1590);
    expect(applyOffFrameGroupCompat(sc.firstElementChild)).toBe(1);
    expect(card.querySelector('[data-hf-opacity-group]')).toBeNull();
  });
  it('keeps the marker when the layout box touches the frame, and is re-runnable', () => {
    const { host, card } = build(900);
    expect(applyRenderCompatFinal25(host)).toBe(0);
    expect(card.querySelector('[data-hf-opacity-group]')).not.toBeNull();
    expect(applyRenderCompatFinal25(host)).toBe(0);
  });
  it('does nothing without a scaffold ancestor or without markers', () => {
    document.body.innerHTML = '<div id="r"><div><i data-hf-opacity-group></i></div></div>';
    expect(applyOffFrameGroupCompat(document.getElementById('r'))).toBe(0);
    expect(applyOffFrameGroupCompat(null)).toBe(0);
    expect(document.querySelector('[data-hf-opacity-group]')).not.toBeNull();
  });
});
