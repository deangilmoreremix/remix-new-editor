// VO-10 slice C review fix: the EDITABLE campaign page's embedded player gets the same held-link and verified-owner-preview controls as the plain renderer.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';
import { sanitizeConfig } from '../templates.js';

beforeAll(() => { globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} }; });
const editor = () => ({ root: { props: {} }, content: [{ type: 'Hero', props: { id: 'h1', headline: 'Generic', subhead: 'Sub', buttons: [], showForm: 'no' } }, { type: 'VideoPlayer', props: { id: 'vp1' } }] });
const page = () => ({ id: 'page_aaaa1111', title: 'T', video_url: `${window.location.origin}/watch/abc12345`, published: true, config: sanitizeConfig({ editor: editor() }) });
let host;
afterEach(() => { host?.remove(); window.history.pushState({}, '', '/'); });
const mount = async (qs, o = {}) => {
  window.history.pushState({}, '', `/p/page_aaaa1111${qs}`);
  host = document.createElement('div'); document.body.append(host);
  await mountVideoPage(host, 'page_aaaa1111', { fetchPage: async () => page(), recordEvent: () => {}, recordInteraction: () => {}, recordHeat: () => {}, noHeat: true, consent: () => 'full', ...o });
  await new Promise((r) => setTimeout(r, 60));
  return host.querySelector('iframe');
};
const Q = '?c=ann12345&firstName=Ann&company=Acme&websiteShotUrl=https%3A%2F%2Fcdn.example%2Fa.jpg';
describe('editable page: embedded outreach player', () => {
  it('is present and personalised for a live link', async () => {
    const f = await mount(Q, { fetchContactPage: async () => ({ tokens: { firstname: 'Ann' }, variant: null }), isOwner: async () => false });
    expect(f).not.toBeNull(); expect(new URL(f.src).searchParams.get('firstName')).toBe('Ann');
  });
  it('a turned-off link drops the personalization in the address', async () => {
    const f = await mount(Q, { fetchContactPage: async () => ({ tokens: {}, variant: null, held: true }), isOwner: async () => false });
    const u = new URL(f.src); for (const k of ['firstName', 'company', 'websiteShotUrl']) expect(u.searchParams.get(k), k).toBeNull();
    expect(u.searchParams.get('c')).toBe('ann12345');
  });
  it('a verified owner preview turns recording and submitting off in the player; a visitor adding ?preview=1 gets the normal player', async () => {
    const own = await mount(`${Q}&preview=1`, { fetchContactPage: async () => ({ tokens: { firstname: 'Ann' }, variant: null }), isOwner: async () => true });
    const u = new URL(own.src); expect(u.searchParams.get('consent')).toBe('off'); expect(u.searchParams.get('preview')).toBe('1'); expect(u.searchParams.get('firstName')).toBe('Ann');
    host.remove();
    const vis = await mount(`${Q}&preview=1`, { fetchContactPage: async () => ({ tokens: { firstname: 'Ann' }, variant: null }), isOwner: async () => false });
    const v = new URL(vis.src); expect(v.searchParams.get('consent')).toBeNull(); expect(v.searchParams.get('preview')).toBeNull();
  });
});
