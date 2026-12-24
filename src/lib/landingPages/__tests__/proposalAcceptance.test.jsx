// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { editorConfig } from '../editor/config.jsx';
import { PageContext } from '../editor/context.js';
import { ProposalAcceptance } from '../editor/salesBlocks.jsx';
import { ACK_NOTICE, hashText } from '../enhance/sales.js';
import { sanitizeEditorData } from '../templates.js';

const props = { title: 'Your proposal', proposalText: 'Hello {{firstname}}.\nWe will do the work.', version: 3, consentLabel: '', buttonLabel: '', successText: '' };
const ctx = (extra = {}) => ({ page: { id: 'page1234', video_url: '', title: 'Demo' }, tokens: { firstname: 'Maya' }, handlers: {}, preview: false, ...extra });
const roots = [];
const mount = (c, p = props) => { const root = document.createElement('div'); document.body.appendChild(root); const r = createRoot(root); roots.push(r); act(() => r.render(<PageContext.Provider value={c}><ProposalAcceptance {...p} /></PageContext.Provider>)); return root; };
const type = (el, value) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, value); act(() => { el.dispatchEvent(new Event('input', { bubbles: true })); }); };
const click = (el) => act(() => { el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); });
const submit = (root) => act(async () => { root.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); });
beforeEach(() => { roots.splice(0).forEach((r) => { try { act(() => r.unmount()); } catch { /* gone */ } }); document.body.innerHTML = ''; });

describe('ProposalAcceptance block (VP-089)', () => {
  it('is registered as a section with editable fields', () => {
    expect(editorConfig.components.ProposalAcceptance).toBeTruthy();
    expect(editorConfig.categories.business.components).toContain('ProposalAcceptance');
    expect(Object.keys(editorConfig.components.ProposalAcceptance.fields)).toEqual(expect.arrayContaining(['title', 'proposalText', 'version', 'consentLabel', 'buttonLabel']));
    const d = editorConfig.components.ProposalAcceptance.defaultProps;
    expect(sanitizeEditorData({ content: [{ type: 'ProposalAcceptance', props: { id: 'x', ...d } }] })).not.toBeNull();
  });

  it('shows the notice that this is not a legally binding signature, and fills the proposal tokens', () => {
    const root = mount(ctx());
    expect(root.textContent).toContain(ACK_NOTICE);
    expect(root.textContent).toContain('Hello Maya.');
  });

  it('renders on the server without browser APIs', () => {
    const html = renderToString(<PageContext.Provider value={ctx()}><ProposalAcceptance {...props} /></PageContext.Provider>);
    expect(html).toContain('Accept this proposal');
  });

  it('refuses without the tick box and without a name, and sends nothing', async () => {
    const onLead = vi.fn(async () => ({ ok: true }));
    const root = mount(ctx({ handlers: { onLead } }));
    await submit(root);
    expect(root.querySelector('[role=alert]').textContent).toBe('Tick the box to confirm');
    click(root.querySelector('input[type=checkbox]'));
    await submit(root);
    expect(root.querySelector('[role=alert]').textContent).toBe('Type your name');
    expect(onLead).not.toHaveBeenCalled();
  });

  it('records name, time, version and the id of the exact text shown', async () => {
    const onLead = vi.fn(async () => ({ ok: true }));
    const onInteraction = vi.fn();
    const root = mount(ctx({ handlers: { onLead, onInteraction } }));
    type(root.querySelector('input:not([type])'), 'Maya Chen');
    click(root.querySelector('input[type=checkbox]'));
    await submit(root);
    expect(onLead).toHaveBeenCalledTimes(1);
    const [answers, meta] = onLead.mock.calls[0];
    expect(meta).toEqual({ kind: 'lead-form' });
    expect(answers['ACKNOWLEDGED BY']).toBe('Maya Chen');
    expect(answers['PROPOSAL VERSION']).toBe('3');
    expect(answers['PROPOSAL TEXT ID']).toBe(hashText('Hello Maya.\nWe will do the work.'));
    expect(new Date(answers['ACKNOWLEDGED AT']).toISOString()).toBe(answers['ACKNOWLEDGED AT']);
    expect(answers.NOTICE).toContain('not a legally binding');
    expect(Object.keys(answers).every((k) => /^[A-Za-z0-9 _.-]{1,64}$/.test(k)) && Object.keys(answers).length <= 12).toBe(true);
    expect(onInteraction).toHaveBeenCalledWith('proposal', { version: 3 });
    expect(root.querySelector('[role=status]').textContent).toContain('recorded');
    expect(root.querySelector('form')).toBeNull();
  });

  it('shows the server error and lets the visitor try again', async () => {
    const onLead = vi.fn(async () => ({ error: 'Could not save your details' }));
    const root = mount(ctx({ handlers: { onLead } }));
    type(root.querySelector('input:not([type])'), 'Maya Chen');
    click(root.querySelector('input[type=checkbox]'));
    await submit(root);
    expect(root.querySelector('[role=alert]').textContent).toBe('Could not save your details');
    await submit(root);
    expect(onLead).toHaveBeenCalledTimes(2);
  });

  it('sends nothing from the editor preview', async () => {
    const onLead = vi.fn();
    const root = mount(ctx({ preview: true, handlers: { onLead } }));
    expect(root.querySelector('button[type=submit]').disabled).toBe(true);
    await submit(root);
    expect(onLead).not.toHaveBeenCalled();
  });

  it('hides itself on a public page with no proposal text, but guides the editor', () => {
    expect(mount(ctx(), { ...props, proposalText: '' }).textContent).toBe('');
    expect(mount(ctx({ preview: true }), { ...props, proposalText: '' }).textContent).toContain('Add the proposal text');
  });
});

describe('ProposalAcceptance saved data is bounded', () => {
  it('caps the text and clamps the version', () => {
    const out = sanitizeEditorData({ content: [{ type: 'ProposalAcceptance', props: { id: 'p', ...props, proposalText: 'a'.repeat(20000), version: 99999, buttonLabel: 'b'.repeat(500) } }] }).content[0].props;
    expect(out.proposalText.length).toBe(8000); expect(out.version).toBe(999); expect(out.buttonLabel.length).toBe(60);
  });
});
