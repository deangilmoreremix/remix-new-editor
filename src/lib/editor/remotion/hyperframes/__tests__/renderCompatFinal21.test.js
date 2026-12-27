// @vitest-environment jsdom
import { describe, it, expect, afterEach, vi } from 'vitest';
import { MAX_REACH_ELEMENTS, blurCopyReach, textShadowReach, applyTextShadowReachCompat, pngSizeOfDataUrl, registerMaskImage, guardedDrawImage, applyRenderCompatFinal21 } from '../renderCompatFinal21.js';

afterEach(() => { document.body.innerHTML = ''; });

// a real 7 x 3 PNG header (signature + IHDR) as base64, enough for the size reader
const pngUrl = (w, h) => {
  const b = new Uint8Array(24);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h);
  let s = ''; for (const x of b) s += String.fromCharCode(x);
  return `data:image/png;base64,${btoa(s)}AAAA`;
};

describe('final26: text-shadow reach', () => {
  it('is the largest offset plus blur over the shadow list', () => {
    expect(textShadowReach('none')).toBe(0);
    expect(textShadowReach('rgb(229, 248, 250) 0px 0px 40px, rgba(229, 248, 250, 0.7) 0px 0px 80px, rgba(229, 248, 250, 0.5) 0px 0px 140px')).toBe(140);
    expect(textShadowReach('rgba(0, 0, 0, 0.5) 3px -10px 4px')).toBe(14);
    expect(textShadowReach('2px 2px red')).toBe(2);
    expect(textShadowReach('')).toBe(0);
  });
  it('adds a transparent box-shadow to text with a text-shadow, undoes it on the next pass, keeps an existing box-shadow', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div id="a" style="text-shadow:0 0 20px red">glow</div><div id="b" style="text-shadow:0 0 10px red;box-shadow:0 0 3px blue">x</div><div id="c">plain</div><div id="d" style="text-shadow:0 0 9px red"></div>';
    document.body.appendChild(root);
    expect(applyTextShadowReachCompat(root, document)).toBe(2);
    expect(root.querySelector('#a').style.boxShadow).toMatch(/22px/);
    expect(root.querySelector('#b').style.boxShadow).toMatch(/blue.*12px|12px.*rgba\(0, 0, 0, 0\)/);
    expect(root.querySelector('#c').style.boxShadow).toBe('');
    expect(root.querySelector('#d').style.boxShadow).toBe('');
    root.querySelector('#a').style.textShadow = 'none';
    expect(applyTextShadowReachCompat(root, document)).toBe(1);
    expect(root.querySelector('#a').style.boxShadow).toBe('');
    expect(root.querySelector('#a').hasAttribute('data-hf21-ts')).toBe(false);
    expect(applyRenderCompatFinal21(null)).toBe(0);
  });
});

describe('final26: element cap', () => {
  it('leaves a scene with hundreds of shadowed elements alone (render time)', () => {
    const root = document.createElement('div');
    root.innerHTML = Array.from({ length: MAX_REACH_ELEMENTS + 1 }, () => '<span style="display:block;text-shadow:0 0 8px red">1</span>').join('');
    document.body.appendChild(root);
    expect(applyTextShadowReachCompat(root, document)).toBe(0);
    expect(root.querySelector('span').style.boxShadow).toBe('');
    root.lastChild.remove();
    expect(applyTextShadowReachCompat(root, document)).toBe(MAX_REACH_ELEMENTS);
  });
});

describe('final26: halo of a text-shadow copy', () => {
  it('is the offset plus three sigma, and the copy gets the transparent box-shadow', () => {
    const root = document.createElement('div');
    root.innerHTML = '<div id="e"><div data-hf-ts-copy style="transform: translate(4px, -10px); filter: blur(70px);">9</div><div data-hf-ts-copy style="filter: blur(0px)">9</div></div>';
    document.body.appendChild(root);
    const c = root.querySelectorAll('[data-hf-ts-copy]');
    expect(blurCopyReach(c[0])).toBe(220);
    expect(blurCopyReach(c[1])).toBe(0);
    expect(applyTextShadowReachCompat(root, document)).toBe(1);
    expect(c[0].style.boxShadow).toMatch(/222px/);
    expect(c[1].style.boxShadow).toBe('');
  });
});

describe('final26: mask draw guard', () => {
  it('reads the pixel size from a PNG data URL and refuses other data', () => {
    expect(pngSizeOfDataUrl(pngUrl(300, 100))).toEqual({ w: 300, h: 100 });
    expect(pngSizeOfDataUrl('data:image/svg+xml,<svg/>')).toBeNull();
    expect(pngSizeOfDataUrl('data:image/png;base64,@@@@')).toBeNull();
    expect(registerMaskImage('nope')).toBe(false);
  });
  it('draws a registered mask with the identity transform when the layer transform leaked, and leaves everything else alone', () => {
    expect(registerMaskImage(pngUrl(216, 121))).toBe(true);
    const calls = [];
    const mk = (op, m) => ({
      globalCompositeOperation: op, getTransform: () => m, save: vi.fn(() => calls.push('save')), restore: vi.fn(() => calls.push('restore')),
      setTransform: vi.fn((...a) => calls.push(`set:${a.join(',')}`)),
    });
    const orig = vi.fn(function () { calls.push('draw'); });
    const g = guardedDrawImage(orig);
    const leaked = { a: 1.5, b: 0, c: 0, d: 1.5, e: 0, f: 0 }, id = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
    g.call(mk('destination-in', leaked), { width: 216, height: 121 }, 5, 5, 216, 121);
    expect(calls).toEqual(['save', 'set:1,0,0,1,0,0', 'draw', 'restore']);
    calls.length = 0;
    g.call(mk('destination-in', id), { width: 216, height: 121 }, 5, 5);
    g.call(mk('source-over', leaked), { width: 216, height: 121 }, 0, 0);
    g.call(mk('destination-in', leaked), { width: 17, height: 9 }, 0, 0);
    expect(calls).toEqual(['draw', 'draw', 'draw']);
    expect(orig).toHaveBeenCalledTimes(4);
  });
});
