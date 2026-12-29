// @vitest-environment jsdom
// VO-10 slice C: `?preview=1` on a personal link is honoured ONLY for the signed-in owner of the page (decided by the page server, never by the address): that visit records
// nothing and submits nothing. A visitor who adds it gets no bypass and is counted like any other. The prospect's own thumbnail is that link's video poster.
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';
import { defaultConfig } from '../templates.js';
import { isPageOwner } from '../client.js';

const VIDEO = 'https://x.supabase.co/storage/v1/object/public/uploads/u/clip.mp4';
const THUMB = 'https://cdn.example/thumbs/ann.jpg';
const page = { id: 'abc12345', title: 'Launch', video_url: VIDEO, poster_url: 'https://x/p.jpg', config: defaultConfig('sales') };
const go = (qs) => window.history.replaceState(null, '', `/p/abc12345${qs}`);
beforeEach(() => { try { sessionStorage.clear(); } catch { /* none */ } });

const mount = async (deps = {}) => {
  const recordEvent = vi.fn(); const recordInteraction = vi.fn(); const submitLead = vi.fn(async () => ({ stored: true }));
  const root = document.createElement('div');
  await mountVideoPage(root, 'abc12345', { fetchPage: async () => page, fetchContactPage: async () => ({ tokens: { firstname: 'Ann' }, variant: { headline: 'Ann, a video for Acme', poster: THUMB } }), recordEvent, recordInteraction, submitLead, noHeat: true, isOwner: async () => false, consent: () => 'full', ...deps });
  return { root, recordEvent, recordInteraction, submitLead };
};
const send = (root) => {
  const form = root.querySelector('form');
  form.querySelector('[name=name]').value = 'Ann'; form.querySelector('[name=email]').value = 'a@b.co';
  form.dispatchEvent(new Event('submit', { cancelable: true }));
};
const kinds = (fn) => fn.mock.calls.map((c) => c[1]?.kind);

describe('?preview=1', () => {
  it('a public visitor who adds it gets no bypass: the visit is recorded and a form can be sent', async () => {
    go('?c=ann12345&preview=1');
    const isOwner = vi.fn(async () => false);
    const m = await mount({ isOwner });
    expect(isOwner).toHaveBeenCalledOnce();
    expect(kinds(m.recordEvent)).toContain('view');
    expect(m.recordInteraction.mock.calls.flatMap((c) => c[1].events.map((e) => e.kind))).toContain('view');
    send(m.root); await new Promise((r) => setTimeout(r, 0));
    expect(m.submitLead).toHaveBeenCalledOnce();
  });

  it('the signed-in owner previewing a personal link: nothing is recorded, no visit id is made and a form submit is refused', async () => {
    go('?c=ann12345&preview=1');
    // The test environment's sessionStorage is an empty stub (reads always give null), so what is checked is that nothing was WRITTEN under the visit-id key.
    sessionStorage.setItem.mockClear();
    const m = await mount({ isOwner: async () => true });
    expect(m.recordEvent).not.toHaveBeenCalled(); expect(m.recordInteraction).not.toHaveBeenCalled();
    expect(sessionStorage.setItem.mock.calls.filter(([k]) => String(k).includes('vp-s-abc12345'))).toEqual([]);
    send(m.root); await new Promise((r) => setTimeout(r, 0));
    expect(m.submitLead).not.toHaveBeenCalled();
  });

  it('is honoured even when the owner has Do Not Track on (still nothing recorded or submitted), and asks the server who the viewer is', async () => {
    go('?c=ann12345&preview=1');
    const isOwner = vi.fn(async () => true);
    const m = await mount({ consent: () => 'off', isOwner });
    expect(isOwner).toHaveBeenCalledOnce(); expect(m.recordEvent).not.toHaveBeenCalled();
    send(m.root); await new Promise((r) => setTimeout(r, 0));
    expect(m.submitLead).not.toHaveBeenCalled();
  });

  it('only a personal link can be previewed: without ?c= the flag does nothing', async () => {
    go('?preview=1');
    const isOwner = vi.fn(async () => false);
    const m = await mount({ isOwner });
    expect(kinds(m.recordEvent)).toContain('view');
  });

  it('the address alone never decides: a visitor whose owner check fails is counted', async () => {
    go('?c=ann12345&preview=1');
    // The real owner check meets a failed request: it must answer "not the owner" (never throw), so the visitor is counted exactly as usual.
    const m = await mount({ isOwner: (id) => isPageOwner(id, { getToken: async () => 'tok', fetchImpl: async () => { throw new Error('offline'); } }) });
    expect(kinds(m.recordEvent)).toContain('view');
  });
});

describe('the prospect\u2019s own thumbnail is the video poster of their link', () => {
  it('shows on the page for that contact, and the page\u2019s own picture otherwise', async () => {
    go('?c=ann12345');
    const mine = await mount();
    const poster = (root) => root.querySelector('video')?.getAttribute('poster') ?? root.querySelector('[poster]')?.getAttribute('poster') ?? '';
    expect(poster(mine.root)).toBe(THUMB);
    go('');
    const other = await mount({ fetchContactPage: undefined, fetchTokens: async () => ({}) });
    expect(poster(other.root)).toBe('https://x/p.jpg');
  });
});

describe('owner preview of a held link, and the embedded player', () => {
  const PLAYER = () => `${window.location.origin}/watch/abc12345`;
  const mountWith = async (deps = {}) => {
    const fetchContactPage = vi.fn(async () => ({ tokens: { firstname: 'Ann' }, variant: { headline: 'Ann, a video for Acme' } }));
    const root = document.createElement('div');
    await mountVideoPage(root, 'abc12345', { fetchPage: async () => ({ ...page, video_url: PLAYER() }), fetchContactPage, recordEvent: vi.fn(), recordInteraction: vi.fn(), submitLead: vi.fn(), noHeat: true, ...deps });
    return { root, fetchContactPage };
  };
  it('the owner previewing asks the server for the held variant WITH preview, after the owner check; the verified owner check comes first', async () => {
    go('?c=ann12345&preview=1');
    const order = [];
    const isOwner = vi.fn(async () => { order.push('owner'); return true; });
    const m = await mountWith({ isOwner, fetchContactPage: vi.fn(async (...a) => { order.push('contact'); void a; return { tokens: {}, variant: null }; }) });
    expect(order).toEqual(['owner', 'contact']);
  });
  it('passes preview:true to the contact read only for a verified owner; a visitor who adds ?preview=1 is read like anyone', async () => {
    go('?c=ann12345&preview=1');
    const own = await mountWith({ isOwner: async () => true });
    expect(own.fetchContactPage.mock.calls[0][2]).toMatchObject({ preview: true });
    const vis = await mountWith({ isOwner: async () => false });
    expect(vis.fetchContactPage.mock.calls[0][2]?.preview).toBeFalsy();
    go('?c=ann12345');
    const plain = await mountWith({ isOwner: async () => true });
    expect(plain.fetchContactPage.mock.calls[0][2]?.preview).toBeFalsy();
  });
  it('the embedded /watch player of an owner preview records nothing and cannot submit (consent off + preview); a visitor\u2019s player is unchanged', async () => {
    go('?c=ann12345&preview=1');
    const own = await mountWith({ isOwner: async () => true });
    const u = new URL(own.root.querySelector('iframe').src);
    expect(u.searchParams.get('consent')).toBe('off'); expect(u.searchParams.get('preview')).toBe('1'); expect(u.searchParams.get('embed')).toBe('1'); expect(u.searchParams.get('c')).toBe('ann12345');
    const vis = await mountWith({ isOwner: async () => false });
    const v = new URL(vis.root.querySelector('iframe').src);
    expect(v.searchParams.get('consent')).toBeNull(); expect(v.searchParams.get('preview')).toBeNull();
  });
  it('a turned-off (held) link ignores the name, company and website background in its address, on the page and in the embedded player', async () => {
    go('?c=ann12345&firstName=Ann&firstname=Ann&company=Acme&websiteShotUrl=https%3A%2F%2Fcdn.example%2Fa.jpg');
    const held = await mountWith({ fetchContactPage: vi.fn(async () => ({ tokens: {}, variant: null, held: true })) });
    expect(held.root.textContent).not.toContain('Ann');
    const u = new URL(held.root.querySelector('iframe').src);
    for (const k of ['firstName', 'company', 'websiteShotUrl']) expect(u.searchParams.get(k), k).toBeNull();
    expect(u.searchParams.get('c')).toBe('ann12345');
    const live = await mountWith({ fetchContactPage: vi.fn(async () => ({ tokens: { firstname: 'Ann' }, variant: null })) });
    expect(new URL(live.root.querySelector('iframe').src).searchParams.get('firstName')).toBe('Ann');
  });
});
