// @vitest-environment jsdom
// Conversion action rules (VP-090): "when this answer is X, send the visitor here".
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { sanitizeAfterRules, matchAfterRule, MAX_AFTER_RULES } from '../enhance/sales.js';
import { afterSubmitPlan, normalizeOptions, formOptionsField, FORM_OPTION_DEFAULTS } from '../editor/formOptions.jsx';
import { PageContext } from '../editor/context.js';
import { LeadForm } from '../editor/components.jsx';

const rule = (o = {}) => ({ key: 'name', op: 'is', value: 'vip', action: 'redirect', url: 'https://cal.example.com/vip', buttonText: 'Book the VIP call', ...o });

describe('rules', () => {
  it('keeps only complete, safe rules and at most five', () => {
    const out = sanitizeAfterRules([rule(), rule({ url: 'javascript:alert(1)' }), rule({ key: '1bad key' }), rule({ value: '' }), rule({ op: 'has_answer', value: '' })]);
    expect(out.map((r) => r.op)).toEqual(['is', 'has_answer']);
    expect(sanitizeAfterRules(Array.from({ length: 12 }, () => rule()))).toHaveLength(MAX_AFTER_RULES);
    expect(sanitizeAfterRules('nope')).toEqual([]);
    expect(sanitizeAfterRules([rule({ url: 'http://insecure.example.com' })])).toEqual([]);
  });
  it('first matching rule wins; case and spaces are ignored; nothing is inferred from an empty answer', () => {
    const rules = sanitizeAfterRules([rule({ value: 'Over 20k' }), rule({ key: 'note', op: 'contains', value: 'urgent', action: 'button' })]);
    expect(matchAfterRule(rules, { name: '  over   20K ' })?.action).toBe('redirect');
    expect(matchAfterRule(rules, { note: 'This is URGENT please' })?.action).toBe('button');
    expect(matchAfterRule(rules, { name: 'small' })).toBeNull();
    expect(matchAfterRule(rules, {})).toBeNull();
    expect(matchAfterRule(sanitizeAfterRules([rule({ op: 'is_not', value: 'a' })]), { name: 'b' })).not.toBeNull();
  });
  it('the form options keep them and the plan follows them', () => {
    const o = normalizeOptions({ afterAction: 'button', afterUrl: 'https://a.example.com/thanks', afterRules: [rule(), { junk: 1 }] });
    expect(o.afterRules).toHaveLength(1);
    expect(afterSubmitPlan(o, undefined, { name: 'vip' })).toMatchObject({ action: 'redirect', url: 'https://cal.example.com/vip' });
    expect(afterSubmitPlan(o, undefined, { name: 'other' })).toMatchObject({ action: 'button', url: 'https://a.example.com/thanks' });
    expect(afterSubmitPlan(o)).toMatchObject({ action: 'button' });
    expect(normalizeOptions(undefined).afterRules).toEqual([]);
    expect(FORM_OPTION_DEFAULTS.afterRules).toEqual([]);
    expect(formOptionsField().objectFields.afterRules.max).toBe(MAX_AFTER_RULES);
  });
});

describe('on the page', () => {
  let root; let host;
  afterEach(() => { act(() => root?.unmount()); host?.remove(); });
  const send = async (options, name) => {
    host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host);
    await act(async () => {
      root.render(<PageContext.Provider value={{ page: { video_url: '' }, tokens: {}, handlers: { onLead: async () => ({ stored: true }) }, preview: false }}><LeadForm options={options} successMessage="Thanks" /></PageContext.Provider>);
    });
    host.querySelector('input[name="name"]').value = name;
    host.querySelector('input[name="email"]').value = 'a@b.co';
    await act(async () => { host.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); });
    return host.querySelector('a.pk-after');
  };
  it('a matching answer shows the rule\'s button, any other answer shows the form\'s own button', async () => {
    const options = { afterAction: 'button', afterUrl: 'https://a.example.com/thanks', afterButtonText: 'Normal', afterRules: [rule({ action: 'button', buttonText: 'VIP call' })] };
    const hit = await send(options, 'VIP');
    expect(hit.textContent).toBe('VIP call'); expect(hit.getAttribute('href')).toBe('https://cal.example.com/vip');
    act(() => root.unmount()); host.remove();
    const miss = await send(options, 'someone');
    expect(miss.textContent).toBe('Normal'); expect(miss.getAttribute('href')).toBe('https://a.example.com/thanks');
  });
  it('a form without rules is unchanged', async () => {
    expect(await send({}, 'vip')).toBeNull();
  });
});
