// @vitest-environment jsdom
// Task 06 lead form client: consent tick when the page has a consent notice (required, sent), safe visitor messages for required / consent /
// rate-limit / network failures, a retry that does not send twice, and the email sign-up path. Vitest/jsdom only: not a browser.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { LeadForm, EmailSignup, leadErrorText } from '../editor/components.jsx';
import { PageContext } from '../editor/context.js';
import { submitPageLead, submissionIdFor } from '../client.js';

const NOTICE = 'I agree to be contacted about my enquiry.';
const FIELDS = [{ key: 'name', label: 'Name', type: 'text' }, { key: 'email', label: 'Email', type: 'email' }];
const ctx = (extra = {}, notice = NOTICE) => ({ page: { id: 'page1234', config: notice ? { consent: { notice } } : {} }, tokens: {}, handlers: {}, preview: false, ...extra });
const roots = [];
const mount = (c, node) => { const root = document.createElement('div'); document.body.appendChild(root); const r = createRoot(root); roots.push(r); act(() => r.render(<PageContext.Provider value={c}>{node}</PageContext.Provider>)); return root; };
const submit = async (root) => { await act(async () => { root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); }); };
const tick = async (root, on = true) => { await act(async () => { const c = root.querySelector('[data-pk-consent]'); if (c.checked !== on) c.click(); }); };
beforeEach(() => { roots.splice(0).forEach((r) => { try { act(() => r.unmount()); } catch { /* gone */ } }); document.body.innerHTML = ''; });

describe('consent', () => {
  it('no consent notice on the page: no checkbox and the submit call is exactly as before', async () => {
    const onLead = vi.fn(async () => ({}));
    const root = mount(ctx({ handlers: { onLead } }, ''), <LeadForm fields={FIELDS} />);
    expect(root.querySelector('[data-pk-consent]')).toBeNull();
    await submit(root); expect(onLead).toHaveBeenCalledWith(expect.any(Object), { kind: 'lead-form' });
  });
  it('with a notice the tick is required: nothing is sent until it is ticked, then consent is sent', async () => {
    const onLead = vi.fn(async () => ({}));
    const root = mount(ctx({ handlers: { onLead } }), <LeadForm fields={FIELDS} />);
    expect(root.querySelector('[data-pk-consent]')).not.toBeNull(); expect(root.textContent).toContain(NOTICE);
    await submit(root);
    expect(onLead).not.toHaveBeenCalled(); expect(root.querySelector('.pk-status').textContent).toBe('Please accept the consent notice to continue.');
    await tick(root); expect(root.querySelector('.pk-status').textContent).toBe('');
    await submit(root);
    expect(onLead).toHaveBeenCalledTimes(1); expect(onLead.mock.calls[0][1]).toEqual({ kind: 'lead-form', consent: true });
    expect(onLead.mock.calls[0][0]).not.toHaveProperty('pk-consent');
  });
  it('the email sign-up path asks for it too', async () => {
    const onLead = vi.fn(async () => ({}));
    const root = mount(ctx({ handlers: { onLead } }), <EmailSignup source="hero" />);
    root.querySelector('input[name=email]').value = 'a@b.co';
    await submit(root); expect(onLead).not.toHaveBeenCalled(); expect(root.querySelector('.pk-status').textContent).toMatch(/consent/);
    await tick(root); await submit(root);
    expect(onLead.mock.calls[0][1]).toMatchObject({ consent: true });
  });
});

describe('visitor messages', () => {
  it('map known failures to safe text and never echo anything else', () => {
    expect(leadErrorText({ error: 'Please fill in: Phone, Budget.' })).toBe('Please fill in: Phone, Budget.');
    expect(leadErrorText({ status: 429, error: 'Too many submissions — try again shortly' })).toMatch(/Too many attempts/);
    expect(leadErrorText({ code: 'NETWORK', error: 'Failed to fetch' })).toMatch(/Could not reach the server/);
    expect(leadErrorText({ error: 'That email address doesn\'t look reachable. Please check it.' })).toBe('Please enter a valid email address.');
    expect(leadErrorText({ error: 'duplicate key value violates unique constraint "x_pkey"' })).toBe('Could not send. Please try again.');
    expect(leadErrorText({ error: 'secret stack trace' }, 'Custom failure')).toBe('Custom failure');
  });
  it('shows the message in the form and the visitor can try again; the retry of the same answers is the same submission', async () => {
    let n = 0;
    const onLead = vi.fn(async () => (++n === 1 ? { error: 'Too many submissions — try again shortly', status: 429 } : {}));
    const root = mount(ctx({ handlers: { onLead } }, ''), <LeadForm fields={FIELDS} />);
    await submit(root);
    expect(root.querySelector('.pk-status').textContent).toMatch(/Too many attempts/); expect(root.querySelector('form')).not.toBeNull();
    await submit(root); expect(onLead).toHaveBeenCalledTimes(2); expect(root.querySelector('.pk-thanks')).not.toBeNull();
    expect(submissionIdFor('p1', 'lead-form', { a: '1' })).toBe(submissionIdFor('p1', 'lead-form', { a: '1' }));
    expect(submissionIdFor('p1', 'lead-form', { a: '1' })).not.toBe(submissionIdFor('p1', 'lead-form', { a: '2' }));
  });
  it('a thrown network failure is shown as a safe message and does not break the form', async () => {
    const onLead = vi.fn(async () => { throw new Error('boom'); });
    const root = mount(ctx({ handlers: { onLead } }, ''), <LeadForm fields={FIELDS} />);
    await submit(root);
    expect(root.querySelector('.pk-status').textContent).toMatch(/Could not reach the server/);
  });
});

describe('submitPageLead', () => {
  const cfg = { url: 'https://x.supabase.test', key: 'k' };
  it('sends consent when given and reports status and code on a refusal; a network error is NETWORK', async () => {
    const ok = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, stored: true }) }));
    await submitPageLead({ pageId: 'abc12345', data: { email: 'a@b.co' }, consent: true }, { ...cfg, fetchImpl: ok });
    expect(JSON.parse(ok.mock.calls[0][1].body).consent).toBe(true);
    const ok2 = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }));
    await submitPageLead({ pageId: 'abc12345', data: { email: 'a@b.co' } }, { ...cfg, fetchImpl: ok2 });
    expect(JSON.parse(ok2.mock.calls[0][1].body)).not.toHaveProperty('consent');
    const r = await submitPageLead({ pageId: 'abc12345', data: {} }, { ...cfg, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({ ok: false, error: 'Too many submissions — try again shortly' }) }) });
    expect(r).toMatchObject({ stored: false, status: 429 });
    expect((await submitPageLead({ pageId: 'abc12345', data: {} }, { ...cfg, fetchImpl: async () => { throw new Error('offline'); } })).code).toBe('NETWORK');
  });
});
