import { describe, it, expect, afterEach, vi } from 'vitest';
import { applyPaintOrderCompat } from '../renderCompat.js';
import { applyOpacityGroupCompat, applyTextWrapperSpanCompat, applyHiddenSubtreeCompat, applyHiddenDashCompat, dashPaintsAnything, applySvgVarPaintCompat, applyTabularNumsCompat, applyRenderCompatFinal13, spanSelectorForRenderer } from '../renderCompatFinal13.js';

const mount = (html) => { const root = document.createElement('div'); root.innerHTML = html; document.body.appendChild(root); return root; };
afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

describe('final13: opacity groups (mk-placeholder-grid)', () => {
  it('adds one multiply marker to a faded element and none to an opaque or hidden one', () => {
    const root = mount('<div id="a" style="opacity:.5"><p>x</p></div><div id="b" style="opacity:1"></div><div id="c" style="opacity:0"></div>');
    expect(applyOpacityGroupCompat(root)).toBe(1);
    expect(root.querySelector('#a > [data-hf-opacity-group]').style.mixBlendMode).toBe('multiply');
    expect(root.querySelector('#b > [data-hf-opacity-group]')).toBeNull();
    expect(root.querySelector('#c > [data-hf-opacity-group]')).toBeNull();
  });
  it('is idempotent', () => {
    const root = mount('<div style="opacity:.5"></div>');
    applyOpacityGroupCompat(root);
    expect(applyOpacityGroupCompat(root)).toBe(0);
    expect(root.querySelectorAll('[data-hf-opacity-group]').length).toBe(1);
  });
});

describe('final13: the renderer text wrapper span (avatar-group-hover, rgb-glitch-text, tilt-card)', () => {
  it('rewrites only the tag span in a selector', () => {
    expect(spanSelectorForRenderer('.g span')).toBe('.g span[data-hf-sp]');
    expect(spanSelectorForRenderer('.g span:first-child, .g strong')).toBe('.g span[data-hf-sp]:first-child, .g strong');
    expect(spanSelectorForRenderer('.g > span + span')).toBe('.g > span[data-hf-sp] + span[data-hf-sp]');
    expect(spanSelectorForRenderer(':is(span, em)')).toBe(':is(span[data-hf-sp], em)');
    expect(spanSelectorForRenderer('.span, #span, .g .sp, [data-x=span], spans')).toBe('.span, #span, .g .sp, [data-x=span], spans');
    expect(spanSelectorForRenderer('.g span[data-hf-sp]')).toBe('.g span[data-hf-sp]');
  });
  it('marks every real span, once, and a wrapper without the mark cannot match a rewritten rule', () => {
    const root = mount('<div class="g"><span>a</span><strong>b</strong></div>');
    expect(applyTextWrapperSpanCompat(root)).toBe(1);
    expect(applyTextWrapperSpanCompat(root)).toBe(0);
    const wrapper = document.createElement('span'); root.querySelector('strong').appendChild(wrapper);
    expect(root.querySelector('span').matches('.g span[data-hf-sp]')).toBe(true);
    expect(wrapper.matches('.g span[data-hf-sp]')).toBe(false);
  });
  it('leaves sheets outside the block alone', () => {
    const outside = document.createElement('style'); outside.textContent = '.o span { color: red }'; document.head.appendChild(outside);
    const root = mount('<div class="o"><span>a</span></div>');
    applyTextWrapperSpanCompat(root);
    expect(outside.sheet.cssRules[0].selectorText).toBe('.o span');
    outside.remove();
  });
});

describe('final13: whitespace text nodes survive the paint-order reorder (hw-title)', () => {
  it('puts each space back after the element it followed', () => {
    const root = mount('<div id="line"><div id="copy" style="position:absolute"></div><span>a</span> <span>b</span> <span>c</span></div>');
    const line = root.querySelector('#line');
    line.insertBefore(line.querySelector('#copy'), line.firstChild);
    applyPaintOrderCompat(root);
    const seq = [...line.childNodes].map((n) => (n.nodeType === 3 ? '_' : n.id || n.textContent));
    expect(seq.join('')).toBe('a_b_ccopy'); // the absolute copy moves after the flow children, the spaces stay between the words
  });
});

describe('final13: visibility hidden (code-slice-hero)', () => {
  it('makes an inline-hidden subtree transparent and gives the opacity back when it is shown again', () => {
    const root = mount('<div id="f" style="visibility:hidden"><img></div><div id="s" style="visibility:hidden"><i style="visibility:visible"></i></div>');
    expect(applyHiddenSubtreeCompat(root)).toBe(1);
    expect(root.querySelector('#f').style.opacity).toBe('0');
    expect(root.querySelector('#s').style.opacity).toBe(''); // a visible descendant: left alone
    root.querySelector('#f').style.visibility = 'visible';
    applyHiddenSubtreeCompat(root);
    expect(root.querySelector('#f').style.opacity).toBe('');
  });
  it('keeps an author opacity', () => {
    const root = mount('<div style="visibility:hidden;opacity:.4"></div>');
    applyHiddenSubtreeCompat(root); applyHiddenSubtreeCompat(root);
    expect(root.firstChild.style.opacity).toBe('0');
    root.firstChild.style.visibility = 'visible'; applyHiddenSubtreeCompat(root);
    expect(root.firstChild.style.opacity).toBe('0.4');
  });
});

describe('final13: hidden dashed strokes (hw-title speck)', () => {
  it('knows when a dash pattern paints nothing', () => {
    expect(dashPaintsAnything([100], 100, 100)).toBe(false); // dash L, offset L: hidden
    expect(dashPaintsAnything([100], 0, 100)).toBe(true);
    expect(dashPaintsAnything([100], 50, 100)).toBe(true);
    expect(dashPaintsAnything([5, 5], 0, 100)).toBe(true);
    expect(dashPaintsAnything([0], 0, 10)).toBe(true); // no period: left alone
  });
  it('sets stroke-opacity 0 only for round-capped paths that paint nothing, and restores', () => {
    const root = mount('<svg><path id="p" d="M0 0 L100 0"></path></svg>');
    const p = root.querySelector('#p'); p.getTotalLength = () => 100;
    const real = window.getComputedStyle.bind(window); let offset = '100';
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, ...a) => (el === p ? { strokeDasharray: '100', strokeDashoffset: offset, strokeLinecap: 'round' } : real(el, ...a)));
    expect(applyHiddenDashCompat(root)).toBe(1);
    expect(p.style.strokeOpacity).toBe('0');
    offset = '0';
    expect(applyHiddenDashCompat(root)).toBe(0);
    expect(p.style.strokeOpacity).toBe('');
  });
});

describe('final13: var() in svg paint (magnetic-cursor)', () => {
  it('resolves an inline var() fill to the computed colour and re-reads the authored text', () => {
    const root = mount('<svg><rect id="r" style="fill: rgba(var(--c), .5)"></rect></svg>');
    const r = root.querySelector('#r');
    const real = window.getComputedStyle.bind(window);
    let colour = 'rgba(90, 94, 106, 0.5)';
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, ...a) => {
      const cs = real(el, ...a);
      return el === r ? { getPropertyValue: (p) => (p === 'fill' ? (r.style.getPropertyValue('fill').includes('var(') ? colour : r.style.getPropertyValue('fill')) : cs.getPropertyValue(p)) } : cs;
    });
    expect(applySvgVarPaintCompat(root)).toBe(1);
    expect(r.style.getPropertyValue('fill')).toBe(colour);
    colour = 'rgba(1, 2, 3, 0.5)'; // the variable changed: the authored text is the source again
    expect(applySvgVarPaintCompat(root)).toBe(1);
    expect(r.style.getPropertyValue('fill')).toBe(colour);
    expect(r.dataset.hfVarFill).toContain('var(--c)');
  });
  it('ignores paint without var()', () => {
    const root = mount('<svg><rect style="fill: red"></rect></svg>');
    expect(applySvgVarPaintCompat(root)).toBe(0);
  });
});

describe('final13: tabular-nums (conic-progress-ring)', () => {
  it('wraps the digits of a tabular-nums text in one fixed-width cell group', () => {
    const root = mount('<div id="n" style="font-variant-numeric:tabular-nums">100%</div>');
    const n = root.querySelector('#n'); const real = window.getComputedStyle.bind(window);
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el, ...a) => { const cs = real(el, ...a); return el === n ? new Proxy(cs, { get: (t, k) => (k === 'fontVariantNumeric' ? 'tabular-nums' : typeof t[k] === 'function' ? t[k].bind(t) : t[k]) }) : cs; });
    expect(applyTabularNumsCompat(root)).toBe(1);
    expect(n.querySelectorAll('hf-n[data-hf-tnum-cell]').length).toBe(3);
    expect(n.querySelectorAll(':scope > hf-n[data-hf-tnum]').length).toBe(1);
    expect(n.textContent).toBe('100%');
    expect(applyTabularNumsCompat(root)).toBe(0); // the cells are not wrapped again
  });
});

describe('final13: the combined pass', () => {
  it('runs on a plain block without throwing and returns a number', () => {
    const root = mount('<div><span>a</span><svg><path d="M0 0"></path></svg></div>');
    expect(typeof applyRenderCompatFinal13(root)).toBe('number');
  });
});
