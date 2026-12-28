// @vitest-environment jsdom
// VP-105 custom link names and VP-111 private pages: the browser side (public lookup by name, canonical address, editor panel, capabilities).
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fetchPublicPage, pageShareUrl, loadCapabilities, getCapabilities, resetCapabilities, listPages } from '../client.js';
import { publishPanel, offeredVisibility, PRIVATE_NOT_YET_NOTE } from '../../../components/landingPages/publishPanel.js';
import { keyKind } from '../../../../netlify/edge-functions/page-meta.js';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';

const cfg = { url: 'https://p.supabase.co', key: 'anon' };
const row = (extra = {}) => ({ id: 'PageAAAA01', title: 'T', video_url: 'https://x.io/v.mp4', config: {}, ...extra });
/** A REST stand-in: answers by the filter in the URL; a `slug` column that is not there answers 400, like PostgREST. */
const rest = ({ pages = [], slugColumn = true } = {}) => vi.fn(async (url) => {
  const u = new URL(url);
  const select = u.searchParams.get('select') || '';
  if (!slugColumn && (/\bslug\b/.test(select) || u.searchParams.has('slug'))) return { ok: false, status: 400, json: async () => ({ code: '42703' }) };
  const id = u.searchParams.get('id'); const slug = u.searchParams.get('slug');
  const hit = pages.filter((p) => (id ? `eq.${p.id}` === id : slug ? `eq.${p.slug}` === slug : false));
  return { ok: true, status: 200, json: async () => hit };
});

beforeEach(() => resetCapabilities());

describe('public lookup by id or custom name', () => {
  it('a page id still works and the claimed name comes back for the address bar', async () => {
    const f = rest({ pages: [row({ slug: 'joes-pizza' })] });
    const p = await fetchPublicPage('PageAAAA01', { ...cfg, fetchImpl: f });
    expect(p.slug).toBe('joes-pizza');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('/p/<name> finds the page that claimed it, in any letter case', async () => {
    const f = rest({ pages: [row({ slug: 'joes-pizza' })] });
    expect((await fetchPublicPage('Joes-Pizza', { ...cfg, fetchImpl: f }))?.id).toBe('PageAAAA01');
    expect(f.mock.calls.at(-1)[0]).toContain('slug=eq.joes-pizza');
  });
  it('an unknown name, a reserved name or nonsense is simply not found (no request for nonsense)', async () => {
    const f = rest({ pages: [row({ slug: 'joes-pizza' })] });
    expect(await fetchPublicPage('nobody-here', { ...cfg, fetchImpl: f })).toBeNull();
    f.mockClear();
    expect(await fetchPublicPage('admin', { ...cfg, fetchImpl: f })).toBeNull();
    expect(await fetchPublicPage('a b!', { ...cfg, fetchImpl: f })).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });
  it('before the migration the id lookup retries without the slug column, and a name finds nothing instead of failing', async () => {
    const f = rest({ pages: [row()], slugColumn: false });
    expect((await fetchPublicPage('PageAAAA01', { ...cfg, fetchImpl: f }))?.id).toBe('PageAAAA01');
    expect(await fetchPublicPage('joes-pizza', { ...cfg, fetchImpl: f })).toBeNull();
  });
  it('a private page is simply absent: the database returns no row, so it is not found', async () => {
    expect(await fetchPublicPage('PagePriv001', { ...cfg, fetchImpl: rest({ pages: [] }) })).toBeNull();
  });
  it('a page id wins over a name that looks like one', async () => {
    const f = rest({ pages: [row({ id: 'abcdefgh12' }), row({ id: 'Other12345', slug: 'abcdefgh12' })] });
    expect((await fetchPublicPage('abcdefgh12', { ...cfg, fetchImpl: f }))?.id).toBe('abcdefgh12');
  });
});

describe('share link', () => {
  it('uses the claimed name, never the typed-but-unclaimed one', () => {
    expect(pageShareUrl({ id: 'PageAAAA01', slug: 'joes-pizza', config: { publish: { slug: 'other-name' } } }, 'https://smartvid.app')).toBe('https://smartvid.app/p/joes-pizza');
    expect(pageShareUrl({ id: 'PageAAAA01', config: { publish: { slug: 'joes-pizza' } } }, 'https://smartvid.app')).toBe('https://smartvid.app/p/PageAAAA01');
  });
});

describe('the edge function understands names too', () => {
  it('keyKind', () => {
    expect(keyKind('PageAAAA01')).toBe('id');
    expect(keyKind('joes')).toBe('slug');
    expect(keyKind('Joes-Pizza')).toBe('id'); // 8 to 32 characters can be a page id: the id is tried first, then the name
    expect(keyKind('joes-pizza-austin-tx')).toBe('id');
    expect(keyKind('ab')).toBe('');
    expect(keyKind('a b')).toBe('');
    expect(keyKind('../x')).toBe('');
  });
});

describe('capabilities', () => {
  const answer = (body, status = 200) => vi.fn(async () => ({ status, json: async () => body }));
  it('reads what the server reports and starts asking for the slug column only then', async () => {
    const fetchImpl = answer({ ok: true, slugs: true, private: true, library: false });
    expect(await loadCapabilities({ fetchImpl, getToken: async () => 'tok' })).toEqual({ slugs: true, private: true, library: false, known: true });
    const select = vi.fn(() => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }));
    await listPages({ from: () => ({ select }) }, 'u1');
    expect(select.mock.calls[0][0]).toMatch(/, slug$/);
  });
  it('without a sign-in, or when the function is not there, nothing is assumed', async () => {
    expect(await loadCapabilities({ fetchImpl: answer({ ok: true, slugs: true }), getToken: async () => null })).toMatchObject({ slugs: false, private: false, known: false });
    expect(await loadCapabilities({ fetchImpl: answer({}, 404), getToken: async () => 'tok' })).toMatchObject({ slugs: false, known: false });
    expect(getCapabilities().private).toBe(false);
    const select = vi.fn(() => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }));
    await listPages({ from: () => ({ select }) }, 'u1');
    expect(select.mock.calls[0][0]).not.toMatch(/slug/);
  });
});

describe('the public page address', () => {
  it('shows the page at its claimed name when opened by id, keeping ?c= and the rest', async () => {
    document.body.innerHTML = '<div id="r"></div>';
    window.history.replaceState(null, '', '/p/PageAAAA01?c=contact123');
    const replaceUrl = vi.fn();
    await mountVideoPage(document.getElementById('r'), 'PageAAAA01', { fetchPage: async () => ({ ...row({ slug: 'joes-pizza' }), config: {} }), fetchContactPage: async () => ({ tokens: {}, variant: null }), recordEvent: () => {}, consent: () => 'off', replaceUrl });
    expect(replaceUrl).toHaveBeenCalledWith('/p/joes-pizza?c=contact123');
  });
  it('does nothing when the page has no claimed name or is already at it', async () => {
    document.body.innerHTML = '<div id="r"></div>';
    const replaceUrl = vi.fn();
    await mountVideoPage(document.getElementById('r'), 'PageAAAA01', { fetchPage: async () => row(), recordEvent: () => {}, consent: () => 'off', replaceUrl });
    await mountVideoPage(document.getElementById('r'), 'joes-pizza', { fetchPage: async () => row({ slug: 'joes-pizza' }), recordEvent: () => {}, consent: () => 'off', replaceUrl });
    expect(replaceUrl).not.toHaveBeenCalled();
  });
});

describe('editor panel', () => {
  const setup = (page, caps = {}) => {
    let current = page; const state = { caps };
    const node = publishPanel({ getPage: () => current, onChange: (c) => { current = { ...current, config: c }; }, getTitle: () => current.title, getCaps: () => state.caps, origin: () => 'https://smartvid.app', pageUrl: (id, p) => pageShareUrl(p || { id }, 'https://smartvid.app') });
    document.body.append(node);
    return { node, state, get: () => current };
  };
  const page = (over = {}) => ({ id: 'PageAAAA01', title: 'Joe\'s Pizza', published: true, config: {}, ...over });
  it('offers private only when the database can hide it, and says why not otherwise', () => {
    const off = setup(page(), { private: false });
    expect([...off.node.querySelector('[data-publish-field="visibility"]').options].map((o) => o.value)).toEqual(['public', 'unlisted']);
    expect(off.node.textContent).toContain(PRIVATE_NOT_YET_NOTE);
    const on = setup(page(), { private: true });
    const sel = on.node.querySelector('[data-publish-field="visibility"]');
    expect([...sel.options].map((o) => o.value)).toEqual(['public', 'unlisted', 'private']);
    sel.value = 'private'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    expect(on.get().config.publish.visibility).toBe('private');
    expect(on.node.textContent).toMatch(/Visitors get "page not found"/);
    expect(offeredVisibility({ private: false }, 'private')).toContain('private'); // a page that is already private keeps showing it
  });
  it('the link name box validates as you type and stores a valid lowercase name', () => {
    const t = setup(page(), { slugs: true });
    const input = t.node.querySelector('[data-publish-field="slug"]');
    input.value = 'Joes Pizza!'; input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(t.node.querySelector('[data-publish-error="slug"]').textContent).toMatch(/letters, numbers/);
    expect(t.get().config.publish?.slug || '').toBe('');
    input.value = 'admin'; input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(t.node.querySelector('[data-publish-error="slug"]').textContent).toMatch(/reserved/);
    input.value = 'Joes-Pizza'; input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(t.node.querySelector('[data-publish-error="slug"]').textContent).toBe('');
    expect(t.get().config.publish.slug).toBe('joes-pizza');
    expect(t.node.querySelector('[data-slug-status]').textContent).toMatch(/Save the page to claim/);
  });
  it('shows the live link once the server has claimed it, and the pending note while custom links are not switched on', () => {
    const claimed = setup(page({ slug: 'joes-pizza', config: { publish: { slug: 'joes-pizza' } } }), { slugs: true });
    expect(claimed.node.querySelector('[data-slug-status]').textContent).toBe('Your link: https://smartvid.app/p/joes-pizza');
    const pending = setup(page({ config: { publish: { slug: 'joes-pizza' } } }), { slugs: false });
    expect(pending.node.querySelector('[data-slug-status]').textContent).toMatch(/goes live when custom links are switched on/);
  });
  it('suggests a name from the title and shows a server refusal next to the field', () => {
    const t = setup(page(), { slugs: true });
    t.node.querySelector('[data-slug-suggest]').click();
    expect(t.get().config.publish.slug).toBe('joe-s-pizza');
    expect(t.node.showError('slug', 'That link name is already taken. Try another one.')).toBe(true);
    expect(t.node.querySelector('[data-publish-error="slug"]').textContent).toMatch(/already taken/);
    expect(t.node.showError('visibility', 'Private pages are not available yet.')).toBe(true);
    expect(t.node.showError('nope', 'x')).toBe(false);
  });
});
