// The audit screen end to end against the real pod routes: start -> poll -> report -> exports -> downloads, in a jsdom host page.
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mountSmartReports } from '../index.js';
import { API, buttonByText, hostPage, startPod, tick, until } from './helpers.mjs';

describe('the audit screen against the real routes', () => {
  let pod;
  before(async () => { pod = await startPod(); });
  after(async () => { await pod.close(); });

  const SECTIONS = ['New business audit', 'Business overview', 'Competitors', 'Website and marketing findings', 'Marketing opportunities', 'Reports and downloads', 'Sales proposal', 'Recent audits'];

  it('runs a free audit from the form and draws the same eight sections, the six reports and the exports', async () => {
    const h = hostPage(); const log = [];
    const fetch = pod.apiFetch({ log });
    const handle = mountSmartReports(h.root, { api: API, fetch, openaiKey: () => '', view: 'audit', actions: [], signIn() {} });
    await until(() => h.root.querySelector('#sr-url'), 'the form');
    h.root.querySelector('#sr-url').value = 'acmeplumbing.example';
    h.root.querySelector('form').dispatchEvent(new h.win.Event('submit', { cancelable: true, bubbles: true }));
    await until(() => h.root.querySelector('.report'), 'the finished report');
    const text = h.text();
    for (const t of SECTIONS) assert.ok(text.includes(t), `has "${t}"`);
    assert.deepEqual([...h.root.querySelectorAll('.jump a')].map((a) => a.textContent), ['New audit', 'Overview', 'Competitors', 'Findings', 'Opportunities', 'Reports', 'Proposal', 'History']);
    for (const t of ['Comprehensive Business Audit', 'Competitor Intelligence Report', 'Website and Conversion Audit', 'Marketing Opportunity Report', '90-Day Marketing Action Plan', 'Personalized Sales Proposal', 'Complete package', 'Brand kit (detected from the site)']) assert.ok(text.includes(t), t);
    for (const t of ['Word', 'PowerPoint', 'Excel']) assert.ok([...h.root.querySelectorAll('button')].some((b) => b.textContent === t), `a ${t} button`);
    assert.ok(h.root.querySelector('#sr-reports') && h.root.querySelector('#sr-proposal'));
    // Every request went to the same-origin API base, through cfg.fetch, with the page-only header.
    assert.ok(log.length > 5 && log.every((c) => c.url.startsWith(API)), 'only the API base is called');
    assert.ok(fetch.calls.filter((c) => c.method !== 'GET').every((c) => c.headers['x-requested-with'] === 'smartreports'));
    // The screenshot was fetched through cfg.fetch and shown from a blob address.
    await until(() => h.root.querySelector('img.shot')?.getAttribute('src')?.startsWith('blob:'), 'the screenshot');
    // The proposal editor and the recommendations loaded their own parts.
    await until(() => h.root.querySelector('#sr-proposal .pro-body h4'), 'the proposal editor');
    handle.destroy();
  });

  it('downloads Word, PowerPoint, Excel, the package, the brand kit and the sales text with cfg.fetch, then saves each as a file', async () => {
    const h = hostPage(); const fetch = pod.apiFetch();
    const id = pod.store.list('me')[0].id;
    mountSmartReports(h.root, { api: API, fetch, view: 'audit', params: { id }, actions: [] });
    await until(() => h.root.querySelector('.report'), 'the report');
    await until(() => h.root.querySelector('#sr-proposal .pro-body h4'), 'the proposal');
    const before = fetch.calls.length;
    const want = [['Word', /export\.docx$/, /\.docx$/], ['PowerPoint', /export\.pptx$/, /\.pptx$/], ['Excel', /export\.xlsx$/, /\.xlsx$/]];
    for (const [label, urlRe, nameRe] of want) {
      const btn = [...h.root.querySelectorAll('.hero button')].find((b) => b.textContent === label);
      assert.ok(btn, label); btn.click();
      await until(() => h.saved.some((s) => nameRe.test(s.download)), `${label} file`);
      assert.ok(fetch.calls.slice(before).some((c) => urlRe.test(c.url.split('?')[0])), `${label} fetched through cfg.fetch`);
    }
    for (const label of ['Download the package (zip)', 'Web page', 'JSON', 'Download all as text']) {
      const n = h.saved.length; buttonByText(h.root, label).click();
      await until(() => h.saved.length > n, label);
    }
    assert.ok(h.saved.every((s) => s.href.startsWith('blob:')), 'every file is saved from a blob, never from a link to the service');
    assert.ok(!h.root.querySelector('a[download]'), 'no plain download links that would need cookies');
    assert.ok(h.saved.some((s) => /\.zip$/.test(s.download)));
  });

  it('shows a report page in an inert frame (no scripts, no third site) and prints it from there', async () => {
    const h = hostPage(); const fetch = pod.apiFetch();
    const id = pod.store.list('me')[0].id;
    mountSmartReports(h.root, { api: API, fetch, view: 'audit', params: { id }, actions: [] });
    await until(() => h.root.querySelector('#sr-reports'), 'the reports card');
    const view = [...h.root.querySelectorAll('#sr-reports button')].find((b) => b.textContent === 'View');
    view.click();
    const frame = await until(() => h.root.querySelector('iframe.sr-viewer-frame'), 'the viewer');
    const sandbox = frame.getAttribute('sandbox');
    assert.ok(!/allow-scripts/.test(sandbox) && !/allow-top-navigation|allow-popups|allow-forms/.test(sandbox), sandbox);
    assert.equal(frame.getAttribute('src'), null, 'the page is the frame\'s own document, not an address a host policy must allow');
    assert.match(frame.getAttribute('srcdoc'), /<html|<!doctype/i);
    assert.ok(fetch.calls.some((c) => /reports\/all\.html\?view=1$/.test(c.url)));
    assert.equal(h.root.querySelectorAll('iframe').length, 1, 'only the inert report frame, never SmartReports itself');
    h.root.querySelector('.sr-viewer button.ghost').click(); // Close
    assert.equal(h.root.querySelector('.sr-viewer'), null);
  });

  it('opens an earlier audit from the history and keeps an agency name in the host page\'s own storage only', async () => {
    const h = hostPage(); const fetch = pod.apiFetch();
    mountSmartReports(h.root, { api: API, fetch, view: 'audit', actions: [] });
    await until(() => h.root.querySelector('.hist button.link'), 'the history');
    h.root.querySelector('.hist button.link').click();
    await until(() => h.root.querySelector('.report'), 'the report from history');
    await until(() => h.root.querySelector('#sr-reports input[placeholder="Your agency name"]'), 'the branding fields');
    const agency = h.root.querySelector('#sr-reports input[placeholder="Your agency name"]');
    agency.value = 'Bright Reach'; agency.dispatchEvent(new h.win.Event('input', { bubbles: true }));
    assert.equal(JSON.parse(h.win.localStorage.getItem('smartreports.agency')).agency, 'Bright Reach');
    // The agency name goes into the next report link the way it always did.
    const n = fetch.calls.length;
    [...h.root.querySelectorAll('#sr-reports button')].find((b) => b.textContent === 'View').click();
    await until(() => fetch.calls.slice(n).some((c) => /agency=Bright%20Reach/.test(c.url)), 'the branded report request');
  });

  it('two people never see each other\'s audits through the same screens', async () => {
    const mine = hostPage(); const theirs = hostPage();
    mountSmartReports(mine.root, { api: API, fetch: pod.apiFetch({ user: 'me' }), view: 'audit' });
    mountSmartReports(theirs.root, { api: API, fetch: pod.apiFetch({ user: 'someone-else' }), view: 'audit' });
    await until(() => mine.root.querySelector('.hist button.link'), 'my history');
    await until(() => /Audits you run appear here/.test(theirs.text()), 'their (empty) history');
    await tick(100);
    assert.equal(theirs.root.querySelectorAll('.hist button.link').length, 0);
    assert.match(theirs.text(), /Audits you run appear here for 60 days/);
  });
});
