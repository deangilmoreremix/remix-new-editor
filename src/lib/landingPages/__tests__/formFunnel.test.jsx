// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { watchFormStart, funnelRates, FORM_START, FORM_SUBMIT } from '../formFunnel.js';
import { recordPageEvent, PAGE_EVENT_KINDS } from '../client.js';

describe('form funnel', () => {
  it('fires once on first focus or input and passes nothing along', () => {
    const form = document.createElement('form');
    const input = document.createElement('input'); input.name = 'EMAIL'; form.appendChild(input);
    document.body.appendChild(form);
    const spy = vi.fn();
    watchFormStart(form, spy);
    input.value = 'secret@example.com';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('focusin', { bubbles: true }));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]).toEqual([]);
  });
  it('the wire body for these events carries kind only, never values', async () => {
    const bodies = [];
    const fetchImpl = async (u, o) => { bodies.push(o.body); return { ok: true }; };
    for (const kind of [FORM_START, FORM_SUBMIT]) {
      expect(PAGE_EVENT_KINDS).toContain(kind);
      await recordPageEvent('page1', { kind, contactId: null, value: 'secret@example.com', fields: { EMAIL: 'secret@example.com' } }, { url: 'https://x.test', key: 'k', fetchImpl });
    }
    bodies.forEach((b) => { expect(Object.keys(JSON.parse(b)).sort()).toEqual(['contact_id', 'kind', 'page_id']); expect(b).not.toContain('secret'); });
  });
  it('computes started, completed and abandoned rates', () => {
    expect(funnelRates({ starts: 10, submits: 4 })).toEqual({ started: 10, completed: 4, abandoned: 6, completedRate: 40, abandonedRate: 60 });
    expect(funnelRates({ starts: 2, submits: 5 }).abandoned).toBe(0);
    expect(funnelRates({})).toMatchObject({ started: 0, completedRate: 0 });
    expect(funnelRates({ starts: 'x', submits: -3 })).toMatchObject({ started: 0, completed: 0 });
  });
});
