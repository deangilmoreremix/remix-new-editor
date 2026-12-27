// Public page: offers that ended stop showing, the contact's approved variant is applied, PackagesCard renders approved plans.
import { describe, it, expect, afterEach, beforeAll } from 'vitest';
import { mountVideoPage } from '../../../pages/VideoPage.jsx';
import { sanitizeConfig } from '../templates.js';

beforeAll(() => { globalThis.ResizeObserver ||= class { observe() {} unobserve() {} disconnect() {} }; });
const past = new Date(Date.now() - 86400000).toISOString();
const future = new Date(Date.now() + 5 * 86400000).toISOString();
const editor = (offerEnds) => ({
  root: { props: {} },
  content: [
    { type: 'Hero', props: { id: 'h1', headline: 'Generic headline', subhead: 'Generic sub', buttons: [], showForm: 'no' } },
    { type: 'PackagesCard', props: { id: 'p1', title: 'Choose your plan', offerFrom: '', offerLabel: 'Sale', offerEndsAt: offerEnds, plans: [{ name: 'Starter', price: '10', currency: 'USD', interval: 'month', features: 'One', url: '', highlighted: false }] } },
  ],
});
const page = (offerEnds) => ({ id: 'page_aaaa1111', title: 'T', video_url: 'https://example.com/v.mp4', published: true, config: sanitizeConfig({ editor: editor(offerEnds) }) });
const deps = (o = {}) => ({ fetchPage: async () => o.page, recordEvent: () => {}, recordInteraction: () => {}, recordHeat: () => {}, noHeat: true, consent: () => 'off', ...o });

let host;
afterEach(() => { host?.remove(); });
const mount = async (o) => { host = document.createElement('div'); document.body.append(host); await mountVideoPage(host, 'page_aaaa1111', deps(o)); await new Promise((r) => setTimeout(r, 30)); return host; };

describe('public page', () => {
  it('renders the package plans', async () => {
    const h = await mount({ page: page('') });
    expect(h.textContent).toContain('Starter');
    expect(h.textContent).toContain('Choose your plan');
  });
  it('an offer clock whose end has passed after publishing is not shown as running', async () => {
    const live = await mount({ page: page(future) });
    expect(live.querySelector('.pk-count-wrap')).not.toBeNull();
    live.remove();
    const ended = await mount({ page: page(past) });
    expect(ended.textContent).not.toContain('Sale');
    expect(ended.querySelector('[role="timer"]')).toBeNull();
  });
  it('the contact variant (allow-listed fields) changes the headline; other data is not read', async () => {
    window.history.pushState({}, '', '/p/page_aaaa1111?c=contact_abc123');
    const h = await mount({ page: page(''), fetchContactPage: async () => ({ tokens: {}, variant: { headline: 'Hello Ann, here is your video', email: 'secret@x.com' } }) });
    window.history.pushState({}, '', '/');
    expect(h.textContent).toContain('Hello Ann, here is your video');
    expect(h.textContent).not.toContain('Generic headline');
    expect(h.textContent).not.toContain('secret@x.com');
  });
});
