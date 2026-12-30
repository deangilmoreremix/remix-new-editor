// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { editorConfig } from '../editor/config.jsx';
import { PageContext } from '../editor/context.js';
import { CalculatorBlock } from '../editor/salesBlocks.jsx';
import { sanitizeEditorData } from '../templates.js';

const calc = { title: 'Save', inputs: [{ key: 'n', label: 'Calls', unit: 'calls', min: 0, max: 100, step: 1, default: 10 }], resultLabel: 'Hours', resultUnit: 'h', decimals: 1, expression: '{"op":"mul","args":[{"in":"n"},2]}', assumptions: 'An estimate.' };
const ctx = (extra = {}) => ({ page: { id: 'page1234', title: 'Demo' }, tokens: {}, handlers: {}, preview: false, ...extra });
const roots = [];
const mount = (c, p = calc) => { const root = document.createElement('div'); document.body.appendChild(root); const r = createRoot(root); roots.push(r); act(() => r.render(<PageContext.Provider value={c}><CalculatorBlock {...p} /></PageContext.Provider>)); return root; };
const type = (el, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); act(() => { el.dispatchEvent(new Event('input', { bubbles: true })); }); };
beforeEach(() => { roots.splice(0).forEach((r) => { try { act(() => r.unmount()); } catch { /* gone */ } }); document.body.innerHTML = ''; });

describe('CalculatorBlock (VP-088)', () => {
  it('is registered as a section with editable fields and a default that survives sanitising', () => {
    expect(editorConfig.categories.business.components).toEqual(expect.arrayContaining(['CalculatorBlock', 'ProposalAcceptance']));
    expect(Object.keys(editorConfig.components.CalculatorBlock.fields)).toEqual(expect.arrayContaining(['inputs', 'expression', 'assumptions', 'resultLabel']));
    const d = editorConfig.components.CalculatorBlock.defaultProps;
    const out = sanitizeEditorData({ content: [{ type: 'CalculatorBlock', props: { id: 'x', ...d } }] });
    expect(out.content[0].props.expression).toBe(d.expression);
    expect(out.content[0].props.inputs).toHaveLength(2);
  });
  it('calculates with the visitor numbers into a polite live region, with labelled inputs, clamped to the range', () => {
    const root = mount(ctx());
    expect(root.querySelector('[aria-live="polite"]').textContent).toContain('20.0 h');
    expect(root.querySelector('label').textContent).toContain('Calls');
    type(root.querySelector('input[type=number]'), '30'); expect(root.querySelector('[aria-live="polite"]').textContent).toContain('60.0 h');
    type(root.querySelector('input[type=number]'), '9999'); expect(root.querySelector('[aria-live="polite"]').textContent).toContain('200.0 h');
  });
  it('refuses a formula it cannot validate (no eval): nothing on a public page, a hint in the editor', () => {
    expect(renderToString(<PageContext.Provider value={ctx()}><CalculatorBlock {...calc} expression="alert(1)" /></PageContext.Provider>)).toBe('');
    expect(mount(ctx({ preview: true }), { ...calc, expression: 'alert(1)' }).textContent).toContain('needs at least one input');
  });
  it('shows nothing without an assumption line, and says so when a division by zero has no answer', () => {
    expect(renderToString(<PageContext.Provider value={ctx()}><CalculatorBlock {...calc} assumptions="" /></PageContext.Provider>)).toBe('');
    const root = mount(ctx(), { ...calc, expression: '{"op":"div","args":[1,{"in":"n"}]}', inputs: [{ ...calc.inputs[0], default: 0 }] });
    expect(root.querySelector('[aria-live="polite"]').textContent).toContain('Not enough information');
  });
  it('saved data is bounded: at most 6 inputs, a capped formula, markup-free numbers', () => {
    const big = { ...calc, inputs: Array.from({ length: 12 }, (_, i) => ({ key: `k${i}`, label: `Q${i}`, min: 'x', max: 5, step: -1, default: 'y' })), expression: 'x'.repeat(9000) };
    const out = sanitizeEditorData({ content: [{ type: 'CalculatorBlock', props: { id: 'c', ...big } }] }).content[0].props;
    expect(out.inputs).toHaveLength(6); expect(out.expression.length).toBe(4000);
    expect(out.inputs[0]).toMatchObject({ min: 0, step: 1, default: 0 });
  });
});
