// @vitest-environment jsdom
/* global DOMParser */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { sendToIsolatedGa, gaFrameHtml, gaClientId } from '../editor/isolatedAnalytics.js';

const frames = () => [...document.querySelectorAll('iframe[data-sv-analytics]')];
let n = 0;
const freshId = () => `G-TEST${String(n += 1).padStart(4, '0')}`; // one frame per id per document
beforeEach(() => { document.body.innerHTML = ''; localStorage.clear(); });

describe('Google Analytics in an isolated frame', () => {
  it('never gives the frame the site\'s origin', () => {
    expect(sendToIsolatedGa(freshId(), { pageView: true })).toBe(true);
    expect(frames()[0].getAttribute('sandbox')).toBe('allow-scripts');
    expect(document.querySelectorAll('script')).toHaveLength(0);
  });
  it('refuses anything that is not a G- id', () => {
    for (const id of ['GTM-ABCD12', 'AW-123456789', 'g-abcd1234', 'G-AB"onload', 'G-ABCD1234&l=x', '', null]) expect(sendToIsolatedGa(id, {})).toBe(false);
    expect(frames()).toHaveLength(0);
  });
  it('starts once per id, then passes later events on after the frame has loaded', () => {
    const id = freshId(); sendToIsolatedGa(id, { event: 'generate_lead' }); sendToIsolatedGa(id, { event: 'generate_lead' });
    expect(frames()).toHaveLength(1);
    const post = vi.fn(); Object.defineProperty(frames()[0], 'contentWindow', { value: { postMessage: post } });
    expect(post).not.toHaveBeenCalled();
    frames()[0].dispatchEvent(new Event('load')); expect(post.mock.calls).toEqual([[{ svGaEvent: 'generate_lead' }, '*']]);
    sendToIsolatedGa(id, { event: 'generate_lead' }); expect(post).toHaveBeenCalledTimes(2);
  });
  it('text from the page cannot end the frame\'s script', () => {
    const html = gaFrameHtml('G-ABCD1234', { page_title: '</script><script>alert(1)</script>\u2028', page_location: 'https://x.test/?a=<b>&c' });
    expect(new DOMParser().parseFromString(html, 'text/html').querySelectorAll('script')).toHaveLength(2); expect(html).not.toContain('\u2028'); expect(html).not.toContain('alert(1)</script>');
  });
  it('keeps one client id per visitor, and carries over the one Google Analytics had set before', () => {
    const win = { localStorage, document: { cookie: 'a=1; _ga=GA1.1.123456789.1700000000; b=2' } };
    expect(gaClientId(win)).toBe('123456789.1700000000'); expect(gaClientId({ localStorage, document: { cookie: '' } })).toBe('123456789.1700000000');
    localStorage.setItem('sv_ga_client', '"}</script>'); expect(gaClientId({ localStorage, document: { cookie: '' } })).toMatch(/^\d+\.\d+$/);
    expect(gaClientId({ get localStorage() { throw new Error('blocked'); }, document: { cookie: '' } })).toMatch(/^\d+\.\d+$/);
  });
});

describe('the frame and the address of the page', () => {
  it('cannot read a referrer of its own, whatever the browser would give it', () => {
    const script = /<script>([\s\S]*?)<\/script>/.exec(gaFrameHtml('G-ABCD1234', {}))[1];
    const doc = Object.create({ get referrer() { return 'https://site.test/p?firstname=Secret'; } });
    new Function('window', 'document', 'addEventListener', 'parent', 'dataLayer', `${script.replace('window.dataLayer=[];', 'var dataLayer=[];')}`)({}, doc, () => {}, {}, []);
    expect(doc.referrer).toBe('');
  });
});

describe('what leaves the page', () => {
  it('drops personal details from the address and the referrer, and keeps campaign tags', () => {
    let html = '';
    const doc = { title: '', cookie: '', referrer: 'https://site.test/q?email=a@b.test', createElement: (tag) => document.createElement(tag), body: { appendChild: (f) => { html = f.srcdoc; } } };
    const win = { localStorage, location: { href: 'https://site.test/p?firstname=Ann&c=7&utm_source=g#x' }, document: doc };
    sendToIsolatedGa(freshId(), { win, pageView: true });
    expect(html).toContain('https://site.test/p?utm_source=g');
    expect(html).toContain('https://site.test/q');
    expect(html).not.toMatch(/Ann|firstname|a@b\.test|c=7/);
  });
});

describe('the base address of the frame', () => {
  const baseOf = (html) => new DOMParser().parseFromString(html, 'text/html').querySelector('base').getAttribute('href');
  it('is the cleaned page address, never the full one', () => {
    expect(baseOf(gaFrameHtml('G-ABCD1234', { page_location: 'https://site.test/p?utm_source=g&utm_medium=e' }))).toBe('https://site.test/p?utm_source=g&utm_medium=e');
    expect(baseOf(gaFrameHtml('G-ABCD1234', {}))).toBe('about:blank');
  });
});
