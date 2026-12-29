// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyTextContextCompat, applyShadowCopySlackCompat, applyRenderCompatFinal22, collectRun, segmentGuard, fillTextGuard, COPY_SLACK } from '../renderCompatFinal22.js';

const mount = (html) => { document.body.innerHTML = `<div id="r">${html}</div>`; return document.getElementById('r'); };
const yes = () => true;
const no = () => false;

describe('applyTextContextCompat', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('wraps every word node of an inline run when the probe says the ink depends on its neighbours', () => {
    const r = mount('<div id="l"><span>shine</span> <span>like</span> <span>the</span></div>');
    expect(applyTextContextCompat(r, document, yes)).toBe(3);
    const w = r.querySelectorAll('[data-hf22-ctx]');
    expect(w.length).toBe(3);
    expect(w[0].textContent).toBe('shine');
    expect(r.textContent).toBe('shine like the');
  });

  it('wraps nothing when the probe says no, and is undone and redone on every run', () => {
    const r = mount('<div><span>a</span> <span>b</span></div>');
    expect(applyTextContextCompat(r, document, no)).toBe(0);
    expect(applyTextContextCompat(r, document, yes)).toBe(2);
    expect(applyTextContextCompat(r, document, yes)).toBe(2);
    expect(r.querySelectorAll('[data-hf22-ctx]').length).toBe(2);
    expect(applyTextContextCompat(r, document, no)).toBe(0);
    expect(r.querySelectorAll('[data-hf22-ctx]').length).toBe(0);
    expect(r.textContent).toBe('a b');
  });

  it('skips a lone word with no neighbours and style text', () => {
    const r = mount('<style>.x{color:red}</style><div><span>alone</span></div>');
    expect(applyTextContextCompat(r, document, yes)).toBe(0);
  });

  it('passes the text before and after the word to the probe, with text-transform applied', () => {
    const r = mount('<div style="text-transform:uppercase"><span>one</span> <span>two</span></div>');
    const seen = [];
    applyTextContextCompat(r, document, (st, b, t, a) => { seen.push([b, t, a]); return false; });
    expect(seen[0]).toEqual(['', 'one', ' two'].map((x) => x));
    expect(seen.length).toBe(2);
  });
});

describe('collectRun', () => {
  it('stops at hard breaks and leaves out inline-block children', () => {
    const r = mount('<div id="b">a<br>b<span style="display:inline-block">c</span>d</div>');
    const run = collectRun(document.getElementById('b'), window);
    expect(run.map((n) => (n ? n.nodeValue : null))).toEqual(['a', null, 'b', null, 'd']);
  });
});

describe('segmentGuard / fillTextGuard', () => {
  it('draws a word with its run around it, clipped to its own box', () => {
    const r = mount('<div><span>shine</span> <span>like</span></div>');
    applyTextContextCompat(r, document, yes);
    const wrap = r.querySelectorAll('[data-hf22-ctx]')[1];
    const tmp = document.createElement('span');
    wrap.insertBefore(tmp, wrap.firstChild); tmp.appendChild(wrap.childNodes[1]); tmp.textContent = 'like';
    const guarded = segmentGuard(globalThis.Intl.Segmenter.prototype.segment);
    // installPatches() ran in applyTextContextCompat (document is the active doc): the guard above wraps the patched one, both pass the context through
    const res = guarded.call(new Intl.Segmenter('en', { granularity: 'word' }), 'like');
    expect(Array.isArray(res)).toBe(true);
    const calls = [];
    const ctx = {
      textAlign: 'left', filter: 'none', font: '72px Caveat', calls,
      save() { calls.push('save'); }, restore() { calls.push('restore'); },
      measureText(t) { return { width: t.length * 10 }; },
      beginPath() {}, rect(...a) { calls.push(['rect', ...a]); }, clip() { calls.push('clip'); },
    };
    const orig = function (t, x, y) { calls.push(['fill', t, x, y]); };
    fillTextGuard(orig).call(ctx, 'like', 100, 50);
    const fill = calls.find((c) => Array.isArray(c) && c[0] === 'fill');
    expect(fill[1].endsWith('like')).toBe(true);
    expect(fill[1].length).toBeGreaterThan(4); // the context is part of the drawn string
    expect(fill[2]).toBeLessThan(100); // origin moved back by the advance of the context
    expect(calls).toContain('clip');
  });

  it('draws as before when nothing is active', () => {
    const calls = [];
    const ctx = { textAlign: 'left', filter: 'none' };
    fillTextGuard((t, x, y) => calls.push([t, x, y])).call(ctx, 'zzz', 1, 2);
    expect(calls).toEqual([['zzz', 1, 2]]);
  });
});

describe('applyShadowCopySlackCompat', () => {
  const copy = (align) => mount(`<div style="text-align:${align}"><div data-hf-ts-copy style="position:absolute;left:0px;right:0px;text-align:${align}">x</div></div>`).querySelector('[data-hf-ts-copy]');
  it('widens a centred copy on both sides and a left aligned copy on the right', () => {
    let c = copy('center');
    expect(applyShadowCopySlackCompat(document.getElementById('r'), document)).toBe(1);
    expect(c.style.left).toBe(`${-COPY_SLACK / 2}px`); expect(c.style.right).toBe(`${-COPY_SLACK / 2}px`);
    c = copy('left');
    applyShadowCopySlackCompat(document.getElementById('r'), document);
    expect(c.style.left).toBe('0px'); expect(c.style.right).toBe(`${-COPY_SLACK}px`);
    c = copy('right');
    applyShadowCopySlackCompat(document.getElementById('r'), document);
    expect(c.style.left).toBe(`${-COPY_SLACK}px`); expect(c.style.right).toBe('0px');
  });

  it('gives the boxes back on the next run', () => {
    const c = copy('center');
    const r = document.getElementById('r');
    applyShadowCopySlackCompat(r, document);
    applyShadowCopySlackCompat(r, document);
    expect(c.style.left).toBe(`${-COPY_SLACK / 2}px`);
    expect(applyRenderCompatFinal22(r, document)).toBeGreaterThanOrEqual(1);
  });
});
