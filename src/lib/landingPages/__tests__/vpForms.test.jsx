// @vitest-environment jsdom
// VP-069 conditional boxes and steps, VP-071 progressive profiling, VP-072 qualification questions, VP-074 lead magnet delivery.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

vi.hoisted(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; });
import { LeadForm } from '../editor/components.jsx';
import { PageContext, AfterSubmitContext } from '../editor/context.js';
import { editorConfig } from '../editor/config.jsx';
import { normalizeOptions } from '../editor/formOptions.jsx';
import { resolveAfterSubmit, EDITOR_AFTER_ACTIONS } from '../afterSubmit.js';
import { sanitizeEditorData } from '../templates.js';

afterEach(cleanup);

const mount = ({ fields, options, tokens = {}, config = {}, after = {}, onLead = vi.fn().mockResolvedValue({}) }) => {
  const ctx = { page: { id: 'pg123456', config }, tokens, handlers: { onLead }, preview: false };
  render(<PageContext.Provider value={ctx}><AfterSubmitContext.Provider value={after}><LeadForm title="T" fields={fields} options={options} submitLabel="Send" /></AfterSubmitContext.Provider></PageContext.Provider>);
  return { onLead };
};
const type = (label, value) => fireEvent.change(screen.getByPlaceholderText(label), { target: { value } });
const submit = async () => { await act(async () => { fireEvent.click(screen.getByRole('button', { name: /^(Send|Next)$/ })); }); };

const BASE = [
  { key: 'email', label: 'Email', type: 'email', required: true, step: 1 },
  { key: 'budget', label: 'Budget', type: 'select', options: 'Under 1k\nOver 1k', required: true, step: 1 },
  { key: 'phone', label: 'Phone', type: 'tel', required: true, step: 2, showIf: { key: 'budget', op: 'equals', value: 'Over 1k' } },
];

describe('VP-069 conditional boxes and steps', () => {
  it('the editor offers a step and an "only show when" rule on every form box', () => {
    const arr = editorConfig.components.Hero.fields.formFields;
    expect(arr.arrayFields.step.options.map((o) => o.value)).toEqual([1, 2, 3, 4]);
    expect(Object.keys(arr.arrayFields.showIf.objectFields)).toEqual(['key', 'op', 'value']);
    expect(arr.arrayFields.showIf.objectFields.op.options.map((o) => o.value)).toEqual(['equals', 'notEquals', 'in', 'exists', 'notExists', 'contains']);
  });
  it('a box with a rule is shown only while the earlier answer matches; a hidden box is never required or sent', async () => {
    const { onLead } = mount({ fields: BASE });
    type('Email', 'ann@example.com');
    fireEvent.change(screen.getByDisplayValue('Budget'), { target: { value: 'Under 1k' } });
    expect(screen.queryByPlaceholderText('Phone')).toBeNull();
    await submit();
    expect(onLead).toHaveBeenCalledTimes(1);
    const sent = onLead.mock.calls[0][0];
    expect(JSON.stringify(sent)).toContain('ann@example.com');
    expect(JSON.stringify(sent)).not.toMatch(/phone/i);
  });
  it('the matching answer adds a step; Back and Next keep the answers; the required hidden-then-shown box blocks sending', async () => {
    const { onLead } = mount({ fields: BASE });
    type('Email', 'ann@example.com');
    fireEvent.change(screen.getByDisplayValue('Budget'), { target: { value: 'Over 1k' } });
    expect(screen.getByText('Step 1 of 2')).toBeTruthy();
    await submit();   // Next
    expect(screen.getByText('Step 2 of 2')).toBeTruthy();
    expect(onLead).not.toHaveBeenCalled();
    await submit();   // Send with the phone box empty
    expect(screen.getByRole('alert').textContent).toMatch(/required/i);
    expect(onLead).not.toHaveBeenCalled();
    type('Phone', '+1 555 123 4567');
    fireEvent.click(screen.getByText('Back'));
    expect(screen.getByDisplayValue('ann@example.com')).toBeTruthy();
    await submit();
    await submit();
    expect(onLead).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(onLead.mock.calls[0][0])).toContain('555 123 4567');
  });
  it('a form that uses none of this renders as before (no step line, native required)', () => {
    mount({ fields: [{ key: 'email', label: 'Email', type: 'email', required: true }] });
    expect(screen.queryByText(/Step \d of/)).toBeNull();
    expect(screen.getByPlaceholderText('Email').required).toBe(true);
  });
});

describe('VP-072 qualification questions', () => {
  it('a preset chosen in the form options is asked last; the form option list names the presets', async () => {
    const f = editorConfig.components.Hero.fields.formOptions.objectFields.qualification;
    expect(f.options.map((o) => o.value)).toEqual(['', 'budget', 'timeframe', 'service']);
    expect(normalizeOptions({ qualification: 'budget' }).qualification).toBe('budget');
    expect(normalizeOptions({ qualification: 'x<script>' }).qualification).toBe('');
    const { onLead } = mount({ fields: [{ key: 'email', label: 'Email', type: 'email', required: true }], options: { qualification: 'budget' } });
    type('Email', 'ann@example.com');
    expect(screen.getByDisplayValue('Budget')).toBeTruthy();
    await submit();
    expect(onLead).toHaveBeenCalledTimes(1);
  });
  it('questions set for the whole page (config.qualification) follow the form\'s own boxes, never repeat one it already asks, and the scoring rules are not rendered', () => {
    mount({
      fields: [{ key: 'email', label: 'Email', type: 'email', required: true }],
      config: { qualification: { fields: [{ key: 'email', label: 'Email again', type: 'text' }, { key: 'teamsize', label: 'Team size', type: 'select', options: [{ label: 'Just me', value: 'solo' }, { label: '2 to 10', value: 'small' }] }], rules: [{ id: 'r1', key: 'teamsize', op: 'equals', value: 'small', points: 20 }] } },
    });
    expect(screen.getByDisplayValue('Team size')).toBeTruthy();
    expect(screen.queryByPlaceholderText('Email again')).toBeNull();
    expect(document.body.textContent).not.toMatch(/points|r1/);
  });
});

describe('VP-071 progressive profiling', () => {
  const FIELDS = [{ key: 'firstname', label: 'First name', type: 'text', required: true }, { key: 'email', label: 'Email', type: 'email', required: true }];
  it('off (the default): a known name is still asked, prefilled, exactly as before', () => {
    mount({ fields: FIELDS, tokens: { firstname: 'Ann' } });
    expect(screen.getByPlaceholderText('First name').value).toBe('Ann');
  });
  it('on: the box the personal link answers is not asked, but its value is sent; an anonymous visitor is asked everything', async () => {
    const known = mount({ fields: FIELDS, options: { progressive: true }, tokens: { firstname: 'Ann' } });
    expect(screen.queryByPlaceholderText('First name')).toBeNull();
    type('Email', 'ann@example.com');
    await submit();
    expect(JSON.stringify(known.onLead.mock.calls[0][0])).toContain('Ann');
    cleanup();
    mount({ fields: FIELDS, options: { progressive: true } });
    expect(screen.getByPlaceholderText('First name')).toBeTruthy();
  });
});

describe('VP-074 lead magnet delivery', () => {
  it('resolveAfterSubmit: download is https only, calendar is a known booking host, scroll is an in-page section', () => {
    expect(resolveAfterSubmit({ afterSubmitAction: 'download', afterSubmitUrl: 'https://files.example.com/guide.pdf' })).toEqual({ action: 'button', url: 'https://files.example.com/guide.pdf', buttonText: 'Download', download: true });
    expect(resolveAfterSubmit({ afterSubmitAction: 'download', afterSubmitUrl: 'http://files.example.com/guide.pdf' }).action).toBe('message');
    expect(resolveAfterSubmit({ afterSubmitAction: 'download', afterSubmitUrl: 'javascript:alert(1)' }).action).toBe('message');
    expect(resolveAfterSubmit({ afterSubmitAction: 'calendar', afterSubmitUrl: 'https://calendly.com/acme/intro', afterSubmitButtonText: 'Pick a time' })).toMatchObject({ action: 'button', buttonText: 'Pick a time', calendar: true });
    expect(resolveAfterSubmit({ afterSubmitAction: 'calendar', afterSubmitUrl: 'https://evil.example.com/book' }).action).toBe('message');
    expect(resolveAfterSubmit({ afterSubmitAction: 'scroll', afterSubmitUrl: '#pricing' })).toEqual({ action: 'scroll', url: '#pricing', buttonText: '' });
    expect(resolveAfterSubmit({ afterSubmitAction: 'scroll', afterSubmitUrl: 'https://x.test' }).action).toBe('message');
    expect(EDITOR_AFTER_ACTIONS).toEqual(['message', 'button', 'redirect', 'download', 'calendar', 'scroll']);
  });
  it('the page-wide setting and each form\'s own setting both list the new choices; an older page keeps its old ones', () => {
    const root = editorConfig.root.fields.afterSubmitAction.options.map((o) => o.value);
    expect(root).toEqual(['message', 'button', 'redirect', 'download', 'calendar', 'scroll']);
    expect(editorConfig.components.Hero.fields.formOptions.objectFields.afterAction.options.map((o) => o.value)).toEqual(root);
  });
  it('after the form is sent the visitor gets the download button (a real link to the file)', async () => {
    mount({ fields: [{ key: 'email', label: 'Email', type: 'email', required: true }], after: { afterSubmitAction: 'download', afterSubmitUrl: 'https://files.example.com/guide.pdf', afterSubmitButtonText: 'Get the guide' } });
    type('Email', 'ann@example.com');
    await submit();
    const a = await screen.findByText('Get the guide');
    expect(a.getAttribute('href')).toBe('https://files.example.com/guide.pdf');
    expect(a.hasAttribute('download')).toBe(true);
    expect(a.getAttribute('data-lead-magnet')).toBe('download');
  });
  it('a form\'s own booking choice wins over the page-wide message; scroll goes to the section', async () => {
    mount({ fields: [{ key: 'email', label: 'Email', type: 'email', required: true }], options: { afterAction: 'calendar', afterUrl: 'https://cal.com/acme/intro', afterButtonText: 'Book a call' } });
    type('Email', 'ann@example.com');
    await submit();
    expect((await screen.findByText('Book a call')).getAttribute('data-lead-magnet')).toBe('calendar');
    cleanup();
    const target = document.createElement('div'); target.id = 'pricing'; target.scrollIntoView = vi.fn(); document.body.appendChild(target);
    mount({ fields: [{ key: 'email', label: 'Email', type: 'email', required: true }], after: { afterSubmitAction: 'scroll', afterSubmitUrl: '#pricing' } });
    type('Email', 'ann@example.com');
    await submit();
    await screen.findByText(/Thanks/);
    expect(target.scrollIntoView).toHaveBeenCalled();
  });
  it('the saved choice survives a save (sanitizeEditorData keeps the form options)', () => {
    const data = { root: { props: { afterSubmitAction: 'download', afterSubmitUrl: 'https://files.example.com/g.pdf' } }, content: [{ type: 'Hero', props: { id: 'h', formOptions: { afterAction: 'scroll', afterUrl: '#faq', qualification: 'budget', progressive: true }, formFields: [{ key: 'a', label: 'A', type: 'text', step: 2, showIf: { key: 'b', op: 'equals', value: 'x' } }] } }], zones: {} };
    const out = sanitizeEditorData(data);
    expect(out.root.props.afterSubmitAction).toBe('download');
    expect(out.content[0].props.formOptions).toMatchObject({ afterAction: 'scroll', qualification: 'budget', progressive: true });
    expect(out.content[0].props.formFields[0]).toMatchObject({ step: 2, showIf: { key: 'b', op: 'equals', value: 'x' } });
  });
});
