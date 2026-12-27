// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import {
  diagonalMatrixGain, filterUrlId, applyColorMatrixFilterCompat, backdropFilterFunctions, cutAfterPath, parseInsetLayer, borderSidePolygons, interWeight,
  applyRenderCompatFinal14,
} from '../renderCompatFinal14.js';
import { INTER_TNUM_DIGITS } from '../interTnumDigits.js';

const mount = (html) => { const root = document.createElement('div'); root.innerHTML = html; document.body.appendChild(root); return root; };
afterEach(() => { document.body.innerHTML = ''; });

describe('final14: diagonal feColorMatrix', () => {
  it('reads the gain of a per-channel matrix and rejects anything else', () => {
    expect(diagonalMatrixGain('1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0')).toEqual([1, 0, 0]);
    expect(diagonalMatrixGain('0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0')).toEqual([0, 1, 0]);
    expect(diagonalMatrixGain('0.5 0 0 0 0  0 0.5 0 0 0  0 0 0.5 0 0  0 0 0 1 0')).toEqual([0.5, 0.5, 0.5]);
    expect(diagonalMatrixGain('1 1 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0')).toBeNull(); // channel mixing
    expect(diagonalMatrixGain('1 0 0 0 0.2  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0')).toBeNull(); // offset
    expect(diagonalMatrixGain('1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 2 0')).toBeNull(); // alpha gain
    expect(diagonalMatrixGain('1 0 0')).toBeNull();
  });
  it('parses url(#id) filter values', () => {
    expect(filterUrlId('url("#a-red")')).toBe('a-red');
    expect(filterUrlId("url('about:srcdoc#x')")).toBe('x');
    expect(filterUrlId('blur(4px)')).toBeNull();
    expect(filterUrlId('none')).toBeNull();
  });
  it('replaces the url filter by a multiply overlay and gives everything back on the next pass', () => {
    const root = mount('<svg width="0" height="0"><filter id="fr"><feColorMatrix type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"/></filter></svg><div id="c" style="position:absolute;filter:url(#fr)"><b>x</b></div>');
    const c = root.querySelector('#c');
    // jsdom does not resolve url filters in getComputedStyle: patch it for the one element
    const real = window.getComputedStyle;
    window.getComputedStyle = (el, p) => { const cs = real(el, p); return el === c ? new Proxy(cs, { get: (t, k) => (k === 'filter' ? 'url("#fr")' : Reflect.get(t, k)) }) : cs; };
    try {
      expect(applyColorMatrixFilterCompat(root, document)).toBe(1);
      expect(c.style.filter).toBe('none');
      const ov = c.querySelector('[data-hf14-cm-ov]');
      expect(ov.style.mixBlendMode).toBe('multiply');
      expect(ov.style.background).toContain('rgb(255, 0, 0)');
      expect(applyColorMatrixFilterCompat(root, document)).toBe(1); // idempotent: one overlay, not two
      expect(c.querySelectorAll('[data-hf14-cm-ov]').length).toBe(1);
    } finally { window.getComputedStyle = real; }
  });
});

describe('final14: backdrop filter', () => {
  it('accepts plain filter functions only', () => {
    expect(backdropFilterFunctions('blur(20px)')).toBe('blur(20px)');
    expect(backdropFilterFunctions('blur(10px) saturate(1.8)')).toBe('blur(10px) saturate(1.8)');
    expect(backdropFilterFunctions('none')).toBeNull();
    expect(backdropFilterFunctions('url(#x)')).toBeNull();
  });
  it('cuts the clone at the element: everything later in document order goes', () => {
    const root = mount('<div id="r"><section><i id="a"></i><b id="el"></b><u id="later"></u></section><p id="after"></p></div>').firstChild;
    const el = root.querySelector('#el');
    const path = []; for (let n = el; n !== root; n = n.parentNode) path.unshift([...n.parentNode.childNodes].indexOf(n));
    const clone = root.cloneNode(true);
    expect(cutAfterPath(clone, path)).toBe(true);
    expect(clone.querySelector('#a')).not.toBeNull();
    expect(clone.querySelector('#el')).toBeNull();
    expect(clone.querySelector('#later')).toBeNull();
    expect(clone.querySelector('#after')).toBeNull();
  });
});

describe('final14: inset shadows', () => {
  it('parses an inset layer with blur and spread', () => {
    expect(parseInsetLayer('rgba(246, 240, 255, 0.9) 0px 0px 8px 4px inset')).toEqual({ color: 'rgba(246, 240, 255, 0.9)', x: 0, y: 0, blur: 8, spread: 4 });
    expect(parseInsetLayer('inset 2px 3px 0px red')).toBeNull(); // no parseable colour function: left to the renderer
    expect(parseInsetLayer('0px 0px 8px 4px rgba(0,0,0,.5)')).toBeNull(); // an outer shadow
  });
});

describe('final14: border side joins', () => {
  it('covers a rounded ring: each side is a triangle to the point where its two join lines meet (the centre of an even border)', () => {
    const [top, right, bottom, left] = borderSidePolygons(400, 400, [60, 60, 60, 60]);
    for (const p of [top, right, bottom, left]) expect(p.length).toBe(3);
    expect(top[2][0]).toBeCloseTo(200); expect(top[2][1]).toBeCloseTo(200);
    expect(right[2][0]).toBeCloseTo(200); expect(left[2][1]).toBeCloseTo(200);
    expect(top.slice(0, 2)).toEqual([[0, 0], [400, 0]]);
  });
});

describe('final14: Inter tabular digits', () => {
  it('has an outline for every digit at every weight', () => {
    for (const w of [100, 200, 300, 400, 500, 600, 700, 800, 900]) {
      expect(INTER_TNUM_DIGITS[w].length).toBe(10);
      for (const [adv, d] of INTER_TNUM_DIGITS[w]) { expect(adv).toBeGreaterThan(900); expect(d).toMatch(/^M.*Z$/); }
    }
  });
  it('the tabular one has a foot bar: it is wider than the proportional glyph', () => {
    const adv = INTER_TNUM_DIGITS[700][1][0];
    expect(adv).toBeGreaterThan(1200); // tnum advance (1324) against the proportional 883
  });
  it('maps CSS weights to the nearest table weight', () => {
    expect(interWeight('700')).toBe(700); expect(interWeight(450)).toBe(500); expect(interWeight('normal')).toBe(400); expect(interWeight(2000)).toBe(900); expect(interWeight(1)).toBe(100);
  });
});

describe('final14: entry point', () => {
  it('runs on a plain subtree without touching it', () => {
    const root = mount('<div><p>hello 123</p></div>');
    const html = root.innerHTML;
    expect(applyRenderCompatFinal14(root, document)).toBe(0);
    expect(root.innerHTML).toBe(html);
  });
});
