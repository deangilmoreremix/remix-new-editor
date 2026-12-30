import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchContactTokens, recordPageInteraction, updatePage, setContactLinkOff, submitPageLead } from '../client.js';
import { renderLandingPage } from '../render.js';
import { defaultConfig } from '../templates.js';
import { contactsPanel } from '../../../components/landingPages/contactsPanel.js';

const cfg = { url: 'https://x.supabase.co', key: 'anon' };
const FN = '/.netlify/functions/landing-pages-server';
const reply = (status, body) => ({ ok: status < 400, status, json: async () => body });
const isFn = (u) => String(u).includes('landing-pages-server');

describe('public page: personalization through the server function', () => {
  it('uses the function answer (public fields only) and never calls the RPC', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { ok: true, tokens: { firstname: 'Ann' }, variant: null }));
    expect(await fetchContactTokens('abc12345', 'contact_01', { ...cfg, fetchImpl })).toEqual({ firstname: 'Ann' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe(FN);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ action: 'contact', pageId: 'abc12345', contactId: 'contact_01' });
  });
  it('a turned-off link (empty answer) gives the generic page and does NOT fall back to the RPC', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { ok: true, tokens: {}, variant: null }));
    expect(await fetchContactTokens('abc12345', 'contact_01', { ...cfg, fetchImpl })).toEqual({});
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('a refusal from the function (rate limit, bad id) is final: generic page, no RPC', async () => {
    const fetchImpl = vi.fn(async () => reply(429, { ok: false, error: { code: 'RATE_LIMITED', message: 'x' } }));
    expect(await fetchContactTokens('abc12345', 'contact_01', { ...cfg, fetchImpl })).toEqual({});
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['network error', async (u) => { if (isFn(u)) throw new Error('offline'); return reply(200, { firstname: 'Bo' }); }],
    ['404 (not deployed)', async (u) => (isFn(u) ? reply(404, {}) : reply(200, { firstname: 'Bo' }))],
    ['503 not configured', async (u) => (isFn(u) ? reply(503, { ok: false, error: { code: 'NOT_CONFIGURED' } }) : reply(200, { firstname: 'Bo' }))],
    ['HTML instead of JSON', async (u) => (isFn(u) ? { ok: true, status: 200, json: async () => { throw new Error('not json'); } } : reply(200, { firstname: 'Bo' }))],
  ])('falls back to the existing RPC when the function is unreachable: %s', async (_n, fetchImpl) => {
    const spy = vi.fn(fetchImpl);
    expect(await fetchContactTokens('abc12345', 'contact_01', { ...cfg, fetchImpl: spy })).toEqual({ firstname: 'Bo' });
    expect(spy.mock.calls[1][0]).toContain('/rest/v1/rpc/landing_page_contact_tokens');
  });
  it('an invalid contact id is never looked up anywhere', async () => {
    const fetchImpl = vi.fn();
    expect(await fetchContactTokens('abc12345', 'no', { ...cfg, fetchImpl })).toEqual({});
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('public page: interaction events through the server function', () => {
  const args = { session: 'sess123456', events: [{ kind: 'cue_shown', componentId: 'c1' }], contactId: 'contact_01' };
  it('sends the batch to the events action with the contact', async () => {
    const fetchImpl = vi.fn(async () => reply(200, { ok: true, accepted: 1, stored: true }));
    await recordPageInteraction('abc12345', args, { ...cfg, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toMatchObject({ action: 'events', pageId: 'abc12345', session: 'sess123456', contactId: 'contact_01', events: args.events });
    expect(fetchImpl.mock.calls[0][1].keepalive).toBe(true);
  });
  it('a rate-limit answer drops the batch: no RPC retry that would bypass the limit', async () => {
    const fetchImpl = vi.fn(async () => reply(429, { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many events' } }));
    await recordPageInteraction('abc12345', args, { ...cfg, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
  it('falls back to the existing RPC only when the function is unreachable', async () => {
    const fetchImpl = vi.fn(async (u) => { if (isFn(u)) throw new Error('offline'); return reply(200, {}); });
    await recordPageInteraction('abc12345', args, { ...cfg, fetchImpl });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0]).toContain('/rest/v1/rpc/record_page_interaction');
  });
});

describe('editor save through the server function', () => {
  const row = { id: 'p1', title: 'T', published: true, config: {} };
  const makeClient = () => {
    const seen = { updates: [] };
    const q = {
      update: (r) => { seen.updates.push(r); return q; }, select: () => q, eq: () => q,
      single: async () => ({ data: { ...row, ...(seen.updates.at(-1) || {}) }, error: null }),
      in: async () => ({ data: [], error: null }),
    };
    return { seen, client: { from: () => q } };
  };
  const token = async () => 'tok';

  it('sends title/config/published to the save action with the owner token and reads the row back', async () => {
    const { client, seen } = makeClient();
    const fetchImpl = vi.fn(async () => reply(200, { ok: true, page: { id: 'p1' } }));
    const out = await updatePage(client, 'p1', { title: 'New', config: { editor: { content: [] } }, published: true }, { getToken: token, fetchImpl });
    expect(fetchImpl.mock.calls[0][0]).toBe(FN);
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body)).toEqual({ action: 'save', pageId: 'p1', patch: { title: 'New', config: { editor: { content: [] } }, published: true } });
    expect(seen.updates).toEqual([]); // no direct write
    expect(out.id).toBe('p1');
  });
  it('writes video and schedule fields directly, after the gate said yes', async () => {
    const { client, seen } = makeClient();
    const fetchImpl = vi.fn(async () => reply(200, { ok: true, page: {} }));
    await updatePage(client, 'p1', { title: 'T', videoUrl: 'https://cdn.test/v.mp4' }, { getToken: token, fetchImpl });
    expect(seen.updates).toEqual([{ video_url: 'https://cdn.test/v.mp4' }]);
  });
  it('a gate rejection throws the function message and NEVER falls back to the direct write', async () => {
    const { client, seen } = makeClient();
    const fetchImpl = vi.fn(async () => reply(422, { ok: false, error: { code: 'PUBLISH_BLOCKED', message: 'This page cannot be published yet. Add a headline.', issues: [{ id: 'h' }] } }));
    await expect(updatePage(client, 'p1', { config: {}, published: true }, { getToken: token, fetchImpl })).rejects.toMatchObject({ message: expect.stringMatching(/cannot be published yet/), code: 'PUBLISH_BLOCKED', status: 422 });
    expect(seen.updates).toEqual([]);
  });
  it('falls back to the direct row-security write only when the function is unreachable', async () => {
    const { client, seen } = makeClient();
    const fetchImpl = vi.fn(async () => { throw new Error('offline'); });
    await updatePage(client, 'p1', { title: 'T2' }, { getToken: token, fetchImpl });
    expect(seen.updates).toEqual([{ title: 'T2' }]);
  });
  it('a signed-out / unidentified caller (no token, or 401) keeps today\'s direct write', async () => {
    const a = makeClient();
    const never = vi.fn();
    await updatePage(a.client, 'p1', { title: 'A' }, { getToken: async () => null, fetchImpl: never });
    expect(never).not.toHaveBeenCalled();
    expect(a.seen.updates).toEqual([{ title: 'A' }]);
    const b = makeClient();
    await updatePage(b.client, 'p1', { title: 'B' }, { getToken: token, fetchImpl: async () => reply(401, { ok: false, error: { code: 'UNAUTHORIZED', message: 'x' } }) });
    expect(b.seen.updates).toEqual([{ title: 'B' }]);
  });
  it('a patch with nothing the function gates (only video/schedule) is not sent to it', async () => {
    const { client } = makeClient();
    const fetchImpl = vi.fn();
    await updatePage(client, 'p1', { videoUrl: 'https://cdn.test/v.mp4' }, { getToken: token, fetchImpl });
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe('owner: turn a personal link off / on', () => {
  const opts = (fetchImpl) => ({ getToken: async () => 'tok', fetchImpl });
  it('revoke and restore call the matching action with the token', async () => {
    const fetchImpl = vi.fn(async (_u, init) => reply(200, { ok: true, revoked: JSON.parse(init.body).action === 'revoke' }));
    expect(await setContactLinkOff('abc12345', 'contact_01', true, opts(fetchImpl))).toBe(true);
    expect(await setContactLinkOff('abc12345', 'contact_01', false, opts(fetchImpl))).toBe(false);
    expect(fetchImpl.mock.calls.map((c) => JSON.parse(c[1].body).action)).toEqual(['revoke', 'restore']);
    expect(fetchImpl.mock.calls[0][1].headers.Authorization).toBe('Bearer tok');
  });
  it('fails visibly (throws) when unreachable, refused or signed out: never a silent success', async () => {
    await expect(setContactLinkOff('abc12345', 'contact_01', true, opts(async () => { throw new Error('offline'); }))).rejects.toThrow(/not changed/);
    await expect(setContactLinkOff('abc12345', 'contact_01', true, opts(async () => reply(404, { ok: false, error: { code: 'NOT_FOUND', message: 'Contact not found' } })))).rejects.toThrow(/not changed/);
    await expect(setContactLinkOff('abc12345', 'contact_01', true, opts(async () => reply(403, { ok: false, error: { code: 'NOT_FOUND', message: 'Contact not found' } })))).rejects.toThrow('Contact not found');
    await expect(setContactLinkOff('abc12345', 'contact_01', true, { getToken: async () => null, fetchImpl: vi.fn() })).rejects.toThrow(/Sign in/);
  });

  describe('contacts table', () => {
    beforeEach(() => { document.body.replaceChildren(); });
    const mount = (contacts, setLinkOff) => {
      const chain = { select: () => chain, eq: () => chain, order: async () => ({ data: contacts, error: null }), rpc: null };
      const client = { from: () => chain, rpc: async () => ({ data: [], error: null }) };
      const toast = vi.fn();
      const root = contactsPanel({ page: { id: 'abc12345' }, getClient: async () => client, toast, copy: vi.fn(), setLinkOff });
      document.body.appendChild(root);
      return { root, toast };
    };
    const buttons = (root, label) => [...root.querySelectorAll('button')].filter((b) => b.textContent === label);

    it('shows Turn link off, calls revoke, and reloads', async () => {
      const setLinkOff = vi.fn(async () => true);
      const { root, toast } = mount([{ id: 'contact_01', fields: { firstname: 'Ann' } }], setLinkOff);
      await vi.waitFor(() => expect(buttons(root, 'Turn link off')).toHaveLength(1));
      buttons(root, 'Turn link off')[0].click();
      await vi.waitFor(() => expect(setLinkOff).toHaveBeenCalledWith('abc12345', 'contact_01', true));
      await vi.waitFor(() => expect(toast).toHaveBeenCalledWith('Personal link turned off', 'success'));
    });
    it('a revoked contact shows the state and offers Turn link on', async () => {
      const setLinkOff = vi.fn(async () => false);
      const { root } = mount([{ id: 'contact_01', fields: { firstname: 'Ann', linkRevoked: true } }], setLinkOff);
      await vi.waitFor(() => expect(buttons(root, 'Turn link on')).toHaveLength(1));
      expect(root.textContent).toMatch(/Personal link is off/);
      buttons(root, 'Turn link on')[0].click();
      await vi.waitFor(() => expect(setLinkOff).toHaveBeenCalledWith('abc12345', 'contact_01', false));
    });
    it('shows the error and keeps the button usable when the change fails', async () => {
      const setLinkOff = vi.fn(async () => { throw new Error('Could not reach the server, so the link was not changed.'); });
      const { root, toast } = mount([{ id: 'contact_01', fields: { firstname: 'Ann' } }], setLinkOff);
      await vi.waitFor(() => expect(buttons(root, 'Turn link off')).toHaveLength(1));
      const btn = buttons(root, 'Turn link off')[0];
      btn.click();
      await vi.waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/not changed/), 'error'));
      expect(btn.disabled).toBe(false);
    });
  });
});

describe('lead flow (unit level)', () => {
  const page = (config) => ({ id: 'abc12345', title: 'T', video_url: 'https://x.io/v.mp4', config });
  it('submitPageLead carries the page id and the contact id, and reports a refusal as an error', async () => {
    const ok = vi.fn(async () => reply(200, { ok: true, stored: true }));
    expect(await submitPageLead({ pageId: 'abc12345', contactId: 'contact_01', data: { email: 'a@b.co' } }, { ...cfg, fetchImpl: ok })).toEqual({ stored: true, error: null });
    expect(JSON.parse(ok.mock.calls[0][1].body)).toMatchObject({ pageId: 'abc12345', contactId: 'contact_01' });
    expect(await submitPageLead({ pageId: 'abc12345', data: {} }, { ...cfg, fetchImpl: async () => reply(400, { ok: false, error: 'Empty submission' }) })).toEqual({ stored: false, error: 'Empty submission', status: 400 });
    expect((await submitPageLead({ pageId: 'abc12345', data: { a: 1 } }, { ...cfg, fetchImpl: async () => { throw new Error('offline'); } })).error).toBe('offline');
  });
  it('invalid input is rejected with a visible message and nothing is sent', async () => {
    const onLead = vi.fn(async () => ({ stored: true, error: null }));
    const v = renderLandingPage({ page: page(defaultConfig('sales')), handlers: { onLead } });
    const form = v.root.querySelector('form');
    document.body.appendChild(v.root);
    form.querySelector('[name=name]').value = '';
    form.querySelector('[name=email]').value = 'not-an-email';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(v.root.querySelector('.vp-status').textContent).toMatch(/required fields|email/i));
    expect(onLead).not.toHaveBeenCalled();
    expect(form.isConnected).toBe(true);
  });
  it('a failed submit shows an error and re-enables the button', async () => {
    const v = renderLandingPage({ page: page(defaultConfig('sales')), handlers: { onLead: async () => ({ stored: false, error: 'HTTP 500' }) } });
    const form = v.root.querySelector('form');
    form.querySelector('[name=name]').value = 'Ann';
    form.querySelector('[name=email]').value = 'a@b.co';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(v.root.querySelector('.vp-status').textContent).toMatch(/could not send/i));
    expect(v.root.querySelector('.vp-submit').disabled).toBe(false);
  });
});
