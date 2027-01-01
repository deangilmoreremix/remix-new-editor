// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import {
  stripClipPaths, applyBackdropClipCompat, overflowCanBeVisible, parseObjectPosition, objectFitRect, parseGooFilter, thresholdAlpha,
  splitTabularRun, TNUM_PUNCT, applyRenderCompatFinal17,
} from '../renderCompatFinal17.js';

const mount = (html) => { const root = document.createElement('div'); root.innerHTML = html; document.body.appendChild(root); return root; };
afterEach(() => { document.body.innerHTML = ''; });

describe('final17: backdrop clones lose their clip-path', () => {
  it('strips inline clip-paths from the clone and only from wrappers it has not visited', () => {
    const root = mount('<div data-hf14-bd=""><div id="a" style="clip-path: inset(0 50% 0 0)"><b id="b" style="clip-path: circle(10px)">x</b><i id="c">y</i></div></div><div id="real" style="clip-path: inset(0 50% 0 0)"></div>');
    const n = applyBackdropClipCompat(root);
    expect(n).toBe(2);
    expect(root.querySelector('#a').style.getPropertyValue('clip-path')).toBe('none');
    expect(root.querySelector('#b').style.getPropertyValue('clip-path')).toBe('none');
    expect(root.querySelector('#real').style.getPropertyValue('clip-path')).toContain('inset'); // the real layers keep theirs
    expect(applyBackdropClipCompat(root)).toBe(0); // the wrapper is marked: second pass is a no-op
  });
  it('stripClipPaths reads a rule-driven clip-path through the style getter', () => {
    const clone = document.createElement('div'); clone.innerHTML = '<p>t</p>'; document.body.appendChild(clone);
    const got = stripClipPaths(clone, (e) => (e.tagName === 'P' ? { clipPath: 'inset(0px)' } : { clipPath: 'none' }));
    expect(got).toBe(1);
    expect(clone.querySelector('p').style.getPropertyValue('clip-path')).toBe('none');
  });
});

describe('final17: mask + overflow', () => {
  const base = { overflowX: 'hidden', overflowY: 'hidden', radii: ['0px', '0px', '0px', '0px'], scrollW: 100, clientW: 100, scrollH: 40, clientH: 40 };
  it('overflow may be visible when the content fits and there are no rounded corners', () => {
    expect(overflowCanBeVisible(base)).toBe(true);
    expect(overflowCanBeVisible({ ...base, scrollW: 140 })).toBe(false); // the content is cut by the box
    expect(overflowCanBeVisible({ ...base, radii: ['8px', '0px', '0px', '0px'] })).toBe(false);
    expect(overflowCanBeVisible({ ...base, overflowX: 'visible', overflowY: 'visible' })).toBe(false);
    expect(overflowCanBeVisible({ ...base, scrollW: 101 })).toBe(true); // 1 px of rounding
  });
});

describe('final17: object-position', () => {
  it('parses computed positions', () => {
    expect(parseObjectPosition('50% 15%')).toEqual([{ pct: 0.5 }, { pct: 0.15 }]);
    expect(parseObjectPosition('left top')).toEqual([{ pct: 0 }, { pct: 0 }]);
    expect(parseObjectPosition('10px 20px')).toEqual([{ px: 10 }, { px: 20 }]);
    expect(parseObjectPosition('right')).toEqual([{ pct: 1 }, { pct: 0.5 }]);
    expect(parseObjectPosition('bogus here')).toBeNull();
  });
  it('places a cover picture by the position', () => {
    // 200x400 picture in a 300x200 box: scale 1.5, drawn 300x600, 400 px of overflow in y
    const r50 = objectFitRect('cover', parseObjectPosition('50% 50%'), 300, 200, 200, 400);
    expect(r50).toEqual({ dw: 300, dh: 600, ox: 0, oy: -200 });
    const r15 = objectFitRect('cover', parseObjectPosition('center 15%'), 300, 200, 200, 400);
    expect(r15.oy).toBeCloseTo(-60, 5);
    expect(r15.ox).toBe(0);
    const rc = objectFitRect('contain', parseObjectPosition('0% 0%'), 300, 200, 200, 400);
    expect(rc.dw).toBeCloseTo(100, 5); expect(rc.dh).toBe(200); expect(rc.ox).toBe(0);
    expect(objectFitRect('fill', [{ pct: 0.5 }, { pct: 0.5 }], 10, 10, 5, 5)).toBeNull();
    expect(objectFitRect('cover', [{ pct: 0.5 }, { pct: 0.5 }], 0, 10, 5, 5)).toBeNull();
  });
});

describe('final17: goo filter', () => {
  const filter = (blur, values) => { const root = mount(`<svg><filter id="g"><feGaussianBlur in="SourceGraphic" stdDeviation="${blur}" result="wet"/><feColorMatrix in="wet" type="matrix" values="${values}"/></filter></svg>`); return root.querySelector('filter'); };
  it('reads the blur and the alpha row of a blur + threshold filter', () => {
    expect(parseGooFilter(filter('4.32', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -9'))).toEqual({ std: 4.32, k: 18, b: -9 });
  });
  it('rejects anything else', () => {
    expect(parseGooFilter(filter('4', '0.5 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -9'))).toBeNull(); // colour change
    expect(parseGooFilter(filter('4', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  1 0 0 18 -9'))).toBeNull(); // alpha reads a colour channel
    expect(parseGooFilter(filter('4 8', '1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -9'))).toBeNull(); // anisotropic blur
    expect(parseGooFilter(null)).toBeNull();
    const only = mount('<svg><filter id="h"><feGaussianBlur stdDeviation="2"/></filter></svg>').querySelector('filter');
    expect(parseGooFilter(only)).toBeNull();
  });
  it('thresholds alpha like the matrix: 18 * a - 9, clamped, colour kept', () => {
    const d = new Uint8ClampedArray([255, 255, 255, 0, 255, 255, 255, 128, 255, 255, 255, 140, 10, 20, 30, 255]);
    thresholdAlpha(d, 18, -9);
    expect(d[3]).toBe(0); // 0 -> clamped to 0
    expect(d[7]).toBe(Math.round((18 * (128 / 255) - 9) * 255)); // about 0.04 * 255: the soft edge is cut to nearly nothing
    expect(d[11]).toBe(Math.round((18 * (140 / 255) - 9) * 255)); // 0.549 -> 0.88
    expect(d[15]).toBe(255);
    expect([d[8], d[9], d[10], d[12], d[13], d[14]]).toEqual([255, 255, 255, 10, 20, 30]);
  });
});

describe('final17: tabular punctuation', () => {
  it('splits a run so every tnum punctuation character is its own piece', () => {
    expect(splitTabularRun('1,234.5')).toEqual([{ text: '1', punct: false }, { text: ',', punct: true }, { text: '234', punct: false }, { text: '.', punct: true }, { text: '5', punct: false }]);
    expect(splitTabularRun('K')).toEqual([{ text: 'K', punct: false }]);
    expect(splitTabularRun('')).toEqual([]);
  });
  it('covers the characters Inter changes under tnum and not letters', () => {
    for (const c of ['.', ',', ':', ';', '-', '+', '=', '<', '>', '(', ')', '[', ']', '{', '}']) expect(TNUM_PUNCT.test(c)).toBe(true);
    for (const c of ['K', '5', ' ', '%', '/']) expect(TNUM_PUNCT.test(c)).toBe(false);
  });
});

describe('final17: the combined pass', () => {
  it('runs on a plain tree without throwing and changes nothing', () => {
    const root = mount('<div><p>hello</p><img alt="" /></div>');
    expect(applyRenderCompatFinal17(root, document)).toBe(0);
    expect(root.innerHTML).toBe('<div><p>hello</p><img alt=""></div>');
  });
});
