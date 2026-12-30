// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest';
import { applyPseudoVisibilityCompat, authoredPseudoHidden, pseudoRuleBase, applyRenderCompatFinal24, applyStaleShadowCompat, applyRenderCompatFinal24Pre, reactInlineStyle } from '../renderCompatFinal24.js';

const mount = (css, html) => { document.head.innerHTML = `<style>${css}</style>`; document.body.innerHTML = `<div id="r">${html}</div>`; return document.getElementById('r'); };
const span = (which, vis) => `<span data-hf-pseudo="${which}" style="visibility: ${vis}; width: 5px"></span>`;

describe('slice final34 renderCompatFinal24: pseudo-element copies keep the author visibility, not the scaffold one', () => {
  beforeEach(() => { document.head.innerHTML = ''; document.body.innerHTML = ''; });
  it('parses the base selector of a pseudo rule', () => {
    expect(pseudoRuleBase('#a .b::before', 'before')).toBe('#a .b');
    expect(pseudoRuleBase('.b:after', 'after')).toBe('.b');
    expect(pseudoRuleBase('::after', 'after')).toBe('*');
    expect(pseudoRuleBase('.b::before', 'after')).toBeNull();
    expect(pseudoRuleBase('.b', 'before')).toBeNull();
  });
  it('removes the inline visibility the scaffold put on a copy with no authored hiding', () => {
    const r = mount('.b::before { content: ""; width: 4px }', `<div class="b">${span('before', 'hidden')}${span('after', 'hidden')}</div>`);
    expect(applyPseudoVisibilityCompat(r, document)).toBe(2);
    for (const s of r.querySelectorAll('[data-hf-pseudo]')) expect(s.style.visibility).toBe('');
    expect(r.querySelector('span').style.width).toBe('5px');
  });
  it('keeps a copy that the author hides in the ::before / ::after rule itself', () => {
    const r = mount('.b::before { content: ""; visibility: hidden } .b::after { content: ""; visibility: visible }', `<div class="b">${span('before', 'hidden')}${span('after', 'hidden')}</div>`);
    expect(authoredPseudoHidden(r.querySelector('.b'), 'before', document)).toBe(true);
    expect(authoredPseudoHidden(r.querySelector('.b'), 'after', document)).toBe(false);
    expect(applyPseudoVisibilityCompat(r, document)).toBe(1);
    const [b, a] = r.querySelectorAll('[data-hf-pseudo]');
    expect(b.style.visibility).toBe('hidden');
    expect(a.style.visibility).toBe('');
  });
  it('leaves visible copies and real elements alone; no-op without a root', () => {
    const r = mount('', `<div class="b" style="visibility: hidden">${span('before', 'visible')}</div>`);
    expect(applyPseudoVisibilityCompat(r, document)).toBe(0);
    expect(r.querySelector('.b').style.visibility).toBe('hidden');
    expect(applyRenderCompatFinal24(null, document)).toBe(0);
  });
});

describe('slice final34 renderCompatFinal24: the recorded text-shadow follows what React wrote', () => {
  const unit = (rec, inline, react) => {
    const r = mount('', '<span id="a">x</span>');
    const a = r.querySelector('#a');
    a.setAttribute('data-hf-ts', JSON.stringify(rec)); a.style.textShadow = inline;
    if (react !== undefined) a['__reactProps$abc'] = { style: react };
    return { r, a };
  };
  it('finds the React style of an element', () => {
    const { a } = unit({ shadow: '' }, 'none', { textShadow: 'none' });
    expect(reactInlineStyle(a)).toEqual({ textShadow: 'none' });
    expect(reactInlineStyle(document.body)).toBeNull();
  });
  it('records `none` when React turned the shadow off (lit -> unlit), so the old glow is not given back', () => {
    const rec = { shadow: '0px 0px 4px rgb(244, 114, 182)', position: null };
    const { r, a } = unit(rec, 'none', { textShadow: 'none' });
    expect(applyStaleShadowCompat(r)).toBe(1);
    expect(JSON.parse(a.getAttribute('data-hf-ts')).shadow).toBe('none');
    expect(JSON.parse(a.getAttribute('data-hf-ts')).position).toBeNull();
    expect(applyStaleShadowCompat(r)).toBe(0);
  });
  it('leaves the record alone when React still wants the shadow, when React has no text-shadow prop, or the element is not React-managed', () => {
    const rec = { shadow: '0px 0px 4px red' };
    for (const react of [{ textShadow: '0px 0px 4px red' }, { color: 'red' }, undefined]) {
      const { r, a } = unit(rec, 'none', react);
      expect(applyStaleShadowCompat(r)).toBe(0);
      expect(JSON.parse(a.getAttribute('data-hf-ts')).shadow).toBe('0px 0px 4px red');
    }
  });
  it('ignores a real inline shadow, a broken record, and a missing root; the pre hook calls it', () => {
    const { r } = unit({ shadow: 'x' }, '1px 1px 2px red', { textShadow: 'none' });
    expect(applyStaleShadowCompat(r)).toBe(0);
    const { r: r2, a: a2 } = unit({ shadow: 'x' }, 'none', { textShadow: 'none' }); a2.setAttribute('data-hf-ts', '{nope');
    expect(applyStaleShadowCompat(r2)).toBe(0);
    expect(applyStaleShadowCompat(null)).toBe(0);
    const { r: r3 } = unit({ shadow: 'x' }, 'none', { textShadow: 'none' });
    expect(applyRenderCompatFinal24Pre(r3)).toBe(1);
  });
});
