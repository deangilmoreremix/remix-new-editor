// @vitest-environment jsdom
// Task 06 browser-pass port (from OpenHiggsBolt): optin form + gate + EmailSignup guards, click-demo layer, typed phone numbers, bottom bar tel:/mailto:, placeholder labels.
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { PageContext } from '../editor/context.js';
import { ListBuilderForm, OptinGate, publicOptinConfig, rawAnswers } from '../editor/optinForm.jsx';
import { EmailSignup, CtaBar } from '../editor/components.jsx';
import { CtaButtonRow } from '../editor/CtaKindFields.jsx';
import { kindPatch, buttonHref } from '../editor/ctaKindPicker.js';
import { defaultListBuilder } from '../optin/listBuilder.js';

const ctx = (extra = {}) => ({ page: { id: 'page1234' }, tokens: {}, handlers: {}, preview: false, ...extra });
const mount = (c, node) => { const root = document.createElement('div'); document.body.appendChild(root); const r = createRoot(root); act(() => r.render(<PageContext.Provider value={c}>{node}</PageContext.Provider>)); return { root, r }; };
const cfg = { ...publicOptinConfig(defaultListBuilder('list-builder')), elements: [{ id: 0, label: 'Email', token: 'EMAIL', type: 'email', required: true }], pointerEnabled: false };
beforeEach(() => { document.body.innerHTML = ''; localStorage.clear(); });
afterEach(() => { vi.useRealTimers(); });
const submit = async (form) => { await act(async () => { form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); };

describe('optin form guards', () => {
  it('has an off-screen honeypot (not display:none), no consent box without a notice, and drops guard keys', async () => {
    const onLead = vi.fn(async () => ({}));
    const { root } = mount(ctx({ handlers: { onLead } }), <ListBuilderForm config={cfg} />);
    const form = root.querySelector('form');
    const hp = form.querySelector('input[name="website"]');
    expect(hp.tabIndex).toBe(-1); expect(hp.parentElement.getAttribute('aria-hidden')).toBe('true');
    expect(hp.parentElement.style.display).not.toBe('none'); expect(hp.parentElement.style.left).toBe('-10000px');
    expect(form.querySelector('input[name="pk-consent"]')).toBeNull();
    form.querySelector('input[type="email"]').value = 'a@b.co'; hp.value = 'bot';
    await submit(form);
    expect(onLead).toHaveBeenCalledWith({ EMAIL: 'a@b.co' }, { kind: 'list-builder', hp: 'bot' });
    expect(rawAnswers({ EMAIL: 'x', website: 'y', 'pk-consent': 'on' })).toEqual({ EMAIL: 'x' });
  });
  it('with a consent notice the box blocks the send until ticked, then sends consent: true', async () => {
    const onLead = vi.fn(async () => ({}));
    const { root } = mount(ctx({ page: { id: 'p1', consent: { notice: 'I agree to be contacted.' } }, handlers: { onLead } }), <ListBuilderForm config={cfg} />);
    const form = root.querySelector('form'); form.querySelector('input[type="email"]').value = 'a@b.co';
    await submit(form);
    expect(onLead).not.toHaveBeenCalled(); expect(root.textContent).toContain('accept the consent notice');
    const tick = form.querySelector('input[name="pk-consent"]'); tick.checked = true;
    await submit(form);
    expect(onLead).toHaveBeenCalledWith({ EMAIL: 'a@b.co' }, { kind: 'list-builder', hp: '', consent: true });
  });
  it('the click-demo pointer layer hides on a tap and after the "Show for" seconds', async () => {
    vi.useFakeTimers();
    const demo = { ...cfg, pointerEnabled: true, hintDuration: 3 };
    const { root } = mount(ctx(), <ListBuilderForm config={demo} />);
    const hint = root.querySelector('.pointer-hint, [class*="hint"]') && [...root.querySelectorAll('div')].find((d) => d.classList.contains('on'));
    expect(hint).toBeTruthy();
    act(() => { vi.advanceTimersByTime(3100); });
    expect(hint.classList.contains('off')).toBe(true); expect(hint.classList.contains('on')).toBe(false);
    const again = mount(ctx(), <ListBuilderForm config={demo} />);
    const h2 = [...again.root.querySelectorAll('div')].find((d) => d.classList.contains('on'));
    act(() => { h2.click(); });
    expect(h2.classList.contains('off')).toBe(true);
  });
  it('EmailSignup sends the honeypot and consent, and refuses without the tick', async () => {
    const onLead = vi.fn(async () => ({}));
    const { root } = mount(ctx({ page: { id: 'p1', consent: { notice: 'OK to contact me' } }, handlers: { onLead } }), <EmailSignup />);
    const form = root.querySelector('form'); expect(form.querySelector('input[name="website"]').tabIndex).toBe(-1);
    form.querySelector('input[name="email"]').value = 'a@b.co';
    await submit(form); expect(onLead).not.toHaveBeenCalled();
    form.querySelector('input[name="pk-consent"]').click();
    await submit(form);
    expect(onLead).toHaveBeenCalledWith({ email: 'a@b.co', message: 'Signed up: ' }, { kind: 'lead-form', hp: '', consent: true });
  });
  it('the gate adds the consent box and refuses a send without it', async () => {
    const onLead = vi.fn(async () => ({}));
    mount(ctx({ page: { id: 'gate1', consent: { notice: 'I agree.' } }, handlers: { onLead } }), <OptinGate config={{ ...cfg, enabled: true }} />);
    const form = document.querySelector('[data-pk-gate] form');
    expect(form.querySelector('input[name="pk-consent"]')).toBeTruthy();
    form.querySelector('input[type="email"]').value = 'a@b.co';
    await submit(form);
    expect(onLead).not.toHaveBeenCalled();
    form.querySelector('input[name="pk-consent"]').checked = true;
    await submit(form);
    expect(onLead.mock.calls[0][1]).toMatchObject({ kind: 'list-builder', consent: true });
  });
});

describe('typed phone numbers and the bottom bar', () => {
  it('keeps what is typed key by key, and cleans it to tel: only when the box is left', () => {
    let item = { label: 'Call', url: '', ctaKind: 'call', style: 'primary' };
    const onChange = vi.fn((n) => { item = n; });
    const { root, r } = mount(ctx(), <CtaButtonRow id="b0" item={item} onChange={onChange} onRemove={() => {}} />);
    const box = root.querySelector('#b0-url');
    const set = (v) => { act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, v); box.dispatchEvent(new Event('input', { bubbles: true })); }); };
    for (const v of ['+', '+1', '+1 555', '+1 555 987', '+1 555 987 6543']) { set(v); expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ url: v })); }
    item = { ...item, url: '+1 555 987 6543' };
    act(() => r.render(<PageContext.Provider value={ctx()}><CtaButtonRow id="b0" item={item} onChange={onChange} onRemove={() => {}} /></PageContext.Provider>));
    act(() => { root.querySelector('#b0-url').dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ url: 'tel:+15559876543' }));
  });
  it('a stored tel: value and a still-raw typed number both render as tel:', () => {
    expect(buttonHref({ ctaKind: 'call', url: 'tel:+15559876543' })).toBe('tel:+15559876543');
    expect(buttonHref({ ctaKind: 'call', url: '+1 555 987 6543' })).toBe('tel:+15559876543');
    expect(buttonHref({ ctaKind: 'email', url: 'hi@acme.test' })).toBe('mailto:hi@acme.test');
    expect(buttonHref({ url: 'https://x.test' })).toBe('https://x.test');
  });
  it('the bottom bar of kind Call business / Send email draws tel: / mailto:, never #lead', () => {
    const a = mount(ctx(), <CtaBar label="Call us" url="+1 555 987 6543" ctaKind="call" />).root.querySelector('a');
    expect(a.getAttribute('href')).toBe('tel:+15559876543');
    const b = mount(ctx(), <CtaBar text="Questions?" label="Email us" url="hi@acme.test" ctaKind="email" />).root.querySelector('a');
    expect(b.getAttribute('href')).toBe('mailto:hi@acme.test');
    expect(mount(ctx(), <CtaBar label="Go" url="" />).root.querySelector('a').getAttribute('href')).toBe('#lead');
  });
  it('picking a kind fills a placeholder label (Button, the design default) but never an owner-written one', () => {
    expect(kindPatch({ label: 'Book a Free Consultation' }, 'call').label).toBe('Call business');
    expect(kindPatch({ label: 'Button' }, 'email').label).toBe('Send email');
    expect(kindPatch({ label: 'Talk to Joe' }, 'call').label).toBe('Talk to Joe');
  });
});
