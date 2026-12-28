// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyReachScopeCompat, inPrecomposedLayer, applyRenderCompatFinal23 } from '../renderCompatFinal23.js';

const mount = (html) => { document.body.innerHTML = `<div id="r">${html}</div>`; return document.getElementById('r'); };
const reach = 'data-hf21-ts';
const mark = (el, orig = '') => { el.setAttribute(reach, orig); el.style.boxShadow = `${orig ? orig + ', ' : ''}0px 0px 9px 0px rgba(0, 0, 0, 0)`; };

describe('slice final32 renderCompatFinal23: reach shadow only where a layer needs it', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  it('takes the extra shadow off a plain text element', () => {
    const r = mount('<div id="a" style="text-shadow: 0 2px 4px #000">Hi</div>');
    mark(r.querySelector('#a'));
    expect(applyReachScopeCompat(r, document)).toBe(1);
    const a = r.querySelector('#a');
    expect(a.hasAttribute(reach)).toBe(false);
    expect(a.style.boxShadow).toBe('');
  });
  it('restores a box-shadow the element had before', () => {
    const r = mount('<div id="a">Hi</div>');
    const a = r.querySelector('#a'); mark(a, '1px 1px 2px rgb(1, 2, 3)');
    applyReachScopeCompat(r, document);
    expect(a.style.boxShadow).toBe('1px 1px 2px rgb(1, 2, 3)');
  });
  it('keeps it in a filter, opacity or blend layer, and on blurred text-shadow copies', () => {
    const r = mount('<div style="filter: blur(2px)"><span id="a">x</span></div><div style="opacity: .5"><span id="b">y</span></div><div style="mix-blend-mode: screen"><span id="c">z</span></div><span id="d" data-hf-ts-copy="1">w</span>');
    for (const id of ['a', 'b', 'c', 'd']) mark(r.querySelector('#' + id));
    expect(applyReachScopeCompat(r, document)).toBe(0);
    for (const id of ['a', 'b', 'c', 'd']) expect(r.querySelector('#' + id).hasAttribute(reach)).toBe(true);
    expect(inPrecomposedLayer(r.querySelector('#a'), r, document)).toBe(true);
  });
  it('is a no-op without marked elements and through the hook', () => {
    const r = mount('<div>plain</div>');
    expect(applyRenderCompatFinal23(r, document)).toBe(0);
    expect(applyRenderCompatFinal23(null, document)).toBe(0);
  });
});
