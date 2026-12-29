// @vitest-environment jsdom
// Task 07 (VP-091/092/094/095): what the PUBLIC page records. The owner looking at their own live page is not a visitor, a lead is counted only
// after the server stored it, an embedded video names its player, and a visitor with Do Not Track records nothing.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';
import { defaultConfig } from '../templates.js';
import { isPageOwner } from '../client.js';

const VIDEO = 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip.mp4';
const page = { id: 'abc12345', title: 'Launch', video_url: VIDEO, poster_url: 'https://x/p.jpg', config: defaultConfig('sales') };
beforeEach(() => { window.history.replaceState(null, '', '/p/abc12345'); try { sessionStorage.clear(); } catch { /* none */ } });

const mount = async (deps = {}) => {
  const recordEvent = vi.fn(); const recordInteraction = vi.fn();
  const root = document.createElement('div');
  await mountVideoPage(root, 'abc12345', { fetchPage: async () => page, fetchTokens: async () => ({}), recordEvent, recordInteraction, noHeat: true, isOwner: async () => false, consent: () => 'full', ...deps });
  return { root, recordEvent, recordInteraction };
};
const fillAndSend = (root) => {
  const form = root.querySelector('form');
  form.querySelector('[name=name]').value = 'Ann'; form.querySelector('[name=email]').value = 'a@b.co';
  form.dispatchEvent(new Event('submit', { cancelable: true }));
};
const kinds = (fn) => fn.mock.calls.map((c) => c[1]?.kind);

describe('who is counted', () => {
  it('a visitor: the page view goes to the totals and to the stored visit events', async () => {
    const m = await mount();
    expect(kinds(m.recordEvent)).toContain('view');
    expect(m.recordInteraction.mock.calls.flatMap((c) => c[1].events.map((e) => e.kind))).toContain('view');
  });
  it('the signed-in owner of the page is not a visitor: nothing is recorded and no visit id is made', async () => {
    const m = await mount({ isOwner: async () => true });
    expect(m.recordEvent).not.toHaveBeenCalled();
    expect(m.recordInteraction).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('vp-s-abc12345') ?? null).toBeNull();
  });
  it('Do Not Track records nothing and never asks who the viewer is', async () => {
    const isOwner = vi.fn(async () => false);
    const m = await mount({ consent: () => 'off', isOwner });
    expect(m.recordEvent).not.toHaveBeenCalled(); expect(m.recordInteraction).not.toHaveBeenCalled(); expect(isOwner).not.toHaveBeenCalled();
  });
  it('a viewer with no sign-in never makes the owner request', async () => {
    const fetchImpl = vi.fn();
    expect(await isPageOwner('abc12345', { getToken: async () => null, fetchImpl })).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
    const ok = vi.fn(async () => ({ status: 200, json: async () => ({ ok: true, owner: true }) }));
    expect(await isPageOwner('abc12345', { getToken: async () => 'tok', fetchImpl: ok })).toBe(true);
    const down = vi.fn(async () => { throw new Error('offline'); });
    expect(await isPageOwner('abc12345', { getToken: async () => 'tok', fetchImpl: down })).toBe(false);   // a failure counts the visit
  });
});

describe('a lead is counted only after the server stored it', () => {
  it('stored: form_submit is counted, no browser "lead" event, and the visit id travels with the submission', async () => {
    const submitLead = vi.fn(async () => ({ stored: true, error: null }));
    const m = await mount({ submitLead });
    fillAndSend(m.root);
    await vi.waitFor(() => expect(kinds(m.recordEvent)).toContain('form_submit'));
    expect(kinds(m.recordEvent)).not.toContain('lead');   // the lead count is written by lead-capture (service role)
    expect(submitLead.mock.calls[0][0].session).toMatch(/^[A-Za-z0-9_-]{6,40}$/);
  });
  it('refused (error) or not stored: never counted', async () => {
    for (const result of [{ stored: false, error: 'Please fill in: Email.' }, { stored: false, error: null }]) {
      const submitLead = vi.fn(async () => result);
      const m = await mount({ submitLead });
      fillAndSend(m.root);
      await vi.waitFor(() => expect(submitLead).toHaveBeenCalled());
      await new Promise((r) => setTimeout(r, 20));
      expect(kinds(m.recordEvent)).not.toContain('lead');
    }
  });
});
