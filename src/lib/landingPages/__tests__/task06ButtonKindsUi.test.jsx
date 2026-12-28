// @vitest-environment jsdom
// Task 06 button kinds picker (editor): the eight kinds fill the text (an owner's own text is kept), the destination is validated with
// the same checks the page uses and an inline error shows; "Custom" and saved buttons are untouched. Vitest/jsdom only: not a browser.
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; });
import { kindPatch, kindError, storeDestination, kindPlaceholder } from '../editor/ctaKindPicker.js';
import { CtaButtonRow, ctaButtonsField, resolveCtaBar } from '../editor/CtaKindFields.jsx';
import { CTA_KIND_LIST } from '../enhance/ctaKinds.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('picker helpers', () => {
  it('offers the eight kinds', () => {
    expect(CTA_KIND_LIST.map((k) => k.label)).toEqual(['Book a call', 'Request a consultation', 'Get a quote', 'Contact us', 'Visit website', 'View offer', 'Call business', 'Send email']);
  });
  it('fills the text unless the owner wrote their own; Custom changes nothing else', () => {
    expect(kindPatch({ label: 'Button', url: '' }, 'quote')).toMatchObject({ ctaKind: 'quote', label: 'Get a quote' });
    expect(kindPatch({ label: 'Talk to Joe', url: '' }, 'call').label).toBe('Talk to Joe');
    expect(kindPatch({ label: 'Get a quote', url: '' }, 'call').label).toBe('Call business');
    expect(kindPatch({ label: 'x', url: 'mailto:a@b.co' }, '')).toEqual({ ctaKind: '' });
  });
  it('clears a destination that does not fit the new kind but keeps one that does', () => {
    expect(kindPatch({ label: 'Button', url: 'mailto:a@b.co' }, 'website').url).toBe('');
    expect(kindPatch({ label: 'Button', url: 'https://x.test' }, 'website').url).toBeUndefined();
    expect(kindPatch({ label: 'Button', url: '#contact' }, 'contact').url).toBeUndefined();
  });
  it('validates tel:, mailto:, https and booking links with a plain message', () => {
    expect(kindError('call', '+1 555 123 4567')).toBe(''); expect(storeDestination('call', '+1 555 123 4567')).toMatch(/^tel:\+?1/);
    expect(kindError('call', 'abc')).toMatch(/phone/); expect(kindError('email', 'nope')).toMatch(/email/);
    expect(storeDestination('email', 'hello@biz.com')).toBe('mailto:hello@biz.com');
    expect(kindError('book', 'http://x.test')).toMatch(/https booking/); expect(kindError('book', 'https://calendly.com/a/b')).toBe('');
    expect(kindError('website', 'javascript:alert(1)')).toMatch(/web link/); expect(kindError('website', 'https://u:p@x.test')).not.toBe('');
    expect(kindError('', 'whatever')).toBe(''); expect(kindError('website', '')).toBe('');
    expect(kindPlaceholder('call')).toMatch(/555/);
  });
  it('CtaBar: changing the kind fills the text through resolveData; a saved bar without a kind is left alone', () => {
    expect(resolveCtaBar({ props: { label: 'Button', url: '#lead', ctaKind: 'contact' } }, { changed: { ctaKind: true } }).props.label).toBe('Contact us');
    const same = { label: 'Book a Free Consultation', url: '#lead' };
    expect(resolveCtaBar({ props: same }, { changed: { label: true } }).props).toBe(same);
  });
});

async function mount(node) { const host = document.createElement('div'); document.body.appendChild(host); const root = createRoot(host); await act(async () => { root.render(node); }); return { host, root }; }
const setSelect = (el, v) => { Object.getOwnPropertyDescriptor(globalThis.HTMLSelectElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('change', { bubbles: true })); };
const setInput = (el, v) => { Object.getOwnPropertyDescriptor(globalThis.HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); };

describe('the button row', () => {
  it('picking a kind changes the item; typing a bad destination shows an inline error; a Custom button shows none', async () => {
    let item = { label: 'Button', url: '', style: 'secondary' };
    const onChange = vi.fn((n) => { item = n; });
    const draw = (it) => <CtaButtonRow id="b0" item={it} onChange={onChange} onRemove={() => {}} />;
    const m = await mount(draw(item));
    expect(m.host.querySelectorAll('select[data-cta-kind] option').length).toBe(9);
    await act(async () => { setSelect(m.host.querySelector('select[data-cta-kind]'), 'call'); });
    expect(item).toMatchObject({ ctaKind: 'call', label: 'Call business' });
    await act(async () => { m.root.render(draw({ ...item, url: 'abc' })); });
    expect(m.host.querySelector('[data-cta-error]').textContent).toMatch(/phone/);
    expect(m.host.querySelector('#b0-url').getAttribute('aria-invalid')).toBe('true');
    await act(async () => { setInput(m.host.querySelector('#b0-url'), '+1 555 123 4567'); });
    expect(item.url).toBe('+1 555 123 4567'); // kept as typed while typing
    await act(async () => { m.root.render(draw(item)); });
    await act(async () => { m.host.querySelector('#b0-url').dispatchEvent(new window.FocusEvent('focusout', { bubbles: true })); });
    expect(item.url).toMatch(/^tel:/); // cleaned when the box is left
    await act(async () => { m.root.render(draw({ label: 'Old button', url: 'https://x.test', style: 'primary' })); });
    expect(m.host.querySelector('[data-cta-error]')).toBeNull(); expect(m.host.querySelector('select[data-cta-kind]').value).toBe('');
  });
  it('the Hero/button-card field is a list of such rows with an Add button (max 6)', async () => {
    const f = ctaButtonsField('Buttons'); let list = [{ label: 'Keep me', url: 'https://x.test', style: 'primary' }];
    const m = await mount(<>{f.render({ value: list, onChange: (v) => { list = v; }, name: 'buttons' })}</>);
    expect(m.host.querySelectorAll('select[data-cta-kind]').length).toBe(1);
    await act(async () => { [...m.host.querySelectorAll('button')].find((b) => /Add a button/.test(b.textContent)).click(); });
    expect(list.length).toBe(2); expect(list[0]).toEqual({ label: 'Keep me', url: 'https://x.test', style: 'primary' });
  });
});
