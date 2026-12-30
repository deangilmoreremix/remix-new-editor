// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applySvgTextContextUnwrap, applyRadialLayerOrder, applyRenderCompatFinal26 } from '../renderCompatFinal26.js';

const NS = 'http://www.w3.org/2000/svg';
// the HTML parser would move an HTML <span> out of an <svg>, so the markup is built with the DOM (as the final22 pass does)
const wrapper = (text, id) => { const w = document.createElementNS('http://www.w3.org/1999/xhtml', 'span'); w.setAttribute('data-hf22-ctx', id); w.appendChild(document.createTextNode(text)); return w; };
const el = (tag, ...kids) => { const e = document.createElementNS(NS, tag); for (const k of kids) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k); return e; };
const mount = () => { document.body.innerHTML = '<div id="r"></div>'; return document.getElementById('r'); };

describe('slice final41 renderCompatFinal26: final22 context wrappers do not belong inside inline svg text', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('puts the text nodes of an svg textPath back and keeps the tspans', () => {
    const r = mount();
    r.appendChild(el('svg', el('text', el('textPath', el('tspan', 'c'), el('tspan', wrapper('o', 1)), el('tspan', wrapper('m', 2))))));
    expect(applySvgTextContextUnwrap(r)).toBe(2);
    expect(r.querySelectorAll('[data-hf22-ctx]').length).toBe(0);
    expect([...r.querySelectorAll('tspan')].map((t) => t.textContent).join('')).toBe('com');
    for (const t of r.querySelectorAll('tspan')) { expect(t.childNodes.length).toBe(1); expect(t.firstChild.nodeType).toBe(3); }
  });
  it('leaves wrappers in HTML text alone (the renderer draws those word by word)', () => {
    const r = mount();
    const p = document.createElement('p'); p.appendChild(wrapper('hello', 3)); p.appendChild(document.createTextNode(' world')); r.appendChild(p);
    r.appendChild(el('svg', el('text', wrapper('x', 4))));
    expect(applyRenderCompatFinal26(r)).toBe(1);
    expect(r.querySelectorAll('p [data-hf22-ctx]').length).toBe(1);
    expect(r.querySelector('svg text').textContent).toBe('x');
  });
  it('is re-runnable and tolerates empty input', () => {
    expect(applySvgTextContextUnwrap(null)).toBe(0);
    const r = mount();
    r.appendChild(el('svg', el('text', el('tspan', wrapper('a', 5)))));
    expect(applySvgTextContextUnwrap(r)).toBe(1);
    expect(applySvgTextContextUnwrap(r)).toBe(0);
  });
});

describe('slice final41 renderCompatFinal26: rasterRadials gradient images stay behind the content', () => {
  const layer = (...attrs) => { const i = document.createElement('img'); i.setAttribute('data-hf-layer', ''); for (const a of attrs) i.setAttribute(a, ''); return i; };
  beforeEach(() => { document.body.innerHTML = ''; });
  it('moves an image that paint-order sorting appended after the content back to the front', () => {
    const r = mount(); r.setAttribute('data-hf-layers', '1');
    const mountDiv = document.createElement('div'); const img = layer();
    r.append(mountDiv, img);
    expect(applyRadialLayerOrder(r)).toBe(1);
    expect(r.firstElementChild).toBe(img);
    expect(r.lastElementChild).toBe(mountDiv);
  });
  it('is a no-op when the image is already first (style / script siblings do not count) and when called again', () => {
    const r = mount(); r.setAttribute('data-hf-layers', '1');
    const st = document.createElement('style'); const img = layer(); const d = document.createElement('div');
    r.append(st, img, d);
    expect(applyRadialLayerOrder(r)).toBe(0);
    expect(applyRadialLayerOrder(r)).toBe(0);
  });
  it('leaves the other layer kinds (blur glows, backgrounds, swarm, url, video) and unmarked parents alone', () => {
    const r = mount(); r.setAttribute('data-hf-layers', '1');
    const d = document.createElement('div'); const kinds = ['data-hf-bg', 'data-hf-swarm', 'data-hf-urlbg', 'data-hf-video-frame'].map((a) => layer(a));
    r.append(d, ...kinds);
    expect(applyRadialLayerOrder(r)).toBe(0);
    expect(r.firstElementChild).toBe(d);
    const q = document.createElement('div'); const plain = document.createElement('div'); q.append(plain, layer()); r.append(q);
    expect(applyRadialLayerOrder(r)).toBe(0);
    expect(q.firstElementChild).toBe(plain);
  });
  it('keeps several images in their own order and handles nested marked elements through the combined hook', () => {
    const r = mount(); const outer = document.createElement('div'); outer.setAttribute('data-hf-layers', '1'); r.append(outer);
    const a = layer(), b = layer(), c = document.createElement('div'); outer.append(c, a, b);
    expect(applyRenderCompatFinal26(r)).toBe(2);
    expect([...outer.children]).toEqual([a, b, c]);
  });
});
