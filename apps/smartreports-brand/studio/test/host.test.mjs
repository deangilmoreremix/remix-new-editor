// How the studio behaves inside a host page: mount and destroy, hostile text, the handoff buttons, the sign-in rule, the person's key, navigation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, describe, it } from 'node:test';
import { mountSmartReports } from '../index.js';
import { API, buttonByText, buttonsByText, hostPage, json, loggedFetch, startPod, tick, until } from './helpers.mjs';

const EVIL = '<script>window.__pwn=1</script><img src=x onerror="window.__pwn=2"><a href="javascript:window.__pwn=3">x</a>';

describe('mount and destroy', () => {
  let pod;
  before(async () => { pod = await startPod(); });
  after(async () => { await pod.close(); });

  it('leaves nothing behind outside its element: no listeners, timers, styles or nodes, and the host page is not changed while mounted', async () => {
    const h = hostPage();
    const outsideBefore = h.outside();
    const fetch = pod.apiFetch();
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', actions: ['practice'], onAction: async () => '', signIn() {}, openaiKey: () => '' });
    await until(() => h.root.querySelector('.hist button.link'), 'the history');
    h.root.querySelector('.hist button.link').click();   // starts polling and drawing a report
    await until(() => h.root.querySelector('.report'), 'a report');
    assert.deepEqual(h.outside(), outsideBefore, 'while mounted, nothing outside the mount element changed');
    assert.ok(h.root.classList.contains('sr-studio'));
    handle.destroy();
    assert.deepEqual(h.outside(), outsideBefore, 'after destroy, nothing outside the mount element differs');
    assert.equal(h.root.children.length, 0, 'the mount element is empty again');
    assert.ok(!h.root.classList.contains('sr-studio') && h.root.className === 'host-root', 'and its own classes are back');
    assert.deepEqual(h.netListeners(), [], 'no window/document/body listener is left');
    assert.equal(h.pending.size, 0, 'no timer or poll is left');
    const n = fetch.calls.length; await tick(1500);
    assert.equal(fetch.calls.length, n, 'and nothing is requested after destroy');
    handle.destroy(); // twice is fine
  });

  it('destroys in the middle of a running audit without polling on', async () => {
    const h = hostPage(); let polls = 0;
    const fetch = loggedFetch(async (url, init) => {
      if (/\/jobs$/.test(url) && init.method === 'POST') return json({ id: 'a'.repeat(32) }, 202);
      if (/\/jobs\/a{32}$/.test(url)) { polls++; return json({ status: 'running', stage: 'Reading the site', progress: 0.3 }); }
      if (/market\/industries/.test(url)) return json({ industries: [] });
      return json({ jobs: [] });
    });
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit' });
    await until(() => h.root.querySelector('#sr-url'), 'the form');
    h.root.querySelector('#sr-url').value = 'acmeplumbing.example';
    h.root.querySelector('form').dispatchEvent(new h.win.Event('submit', { cancelable: true, bubbles: true }));
    await until(() => polls >= 1, 'the first poll');
    assert.match(h.text(), /Reading the site/);
    handle.destroy();
    const seen = polls; await tick(1600);
    assert.equal(polls, seen, 'polling stopped');
    assert.equal(h.pending.size, 0);
  });

  it('moves between the audit and the market scan inside the studio, with no page load, and tells the host', async () => {
    const h = hostPage(); const moves = [];
    const fetch = loggedFetch(async (url) => (/industries/.test(url) ? json({ industries: [{ tag: 'craft=plumber', plural: 'plumbers' }] }) : json({ jobs: [] })));
    const href = h.win.location.href;
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', onNavigate: (v, p, kind) => { moves.push([v, kind]); } });
    await until(() => h.root.querySelector('#sr-url'), 'the audit form');
    buttonByText(h.root, 'Market scan').click();
    await until(() => h.root.querySelector('#sr-m-place'), 'the market form');
    assert.deepEqual(moves[0], ['market', 'go']);
    assert.equal(h.win.location.href, href, 'the host URL did not change');
    assert.equal(h.root.querySelector('#sr-url'), null, 'the audit screen is gone');
    assert.equal(h.root.querySelector('[aria-current="page"]').textContent, 'Market scan');
    handle.destroy();
  });

  it('lets the host take over a move by returning false from onNavigate', async () => {
    const h = hostPage();
    const fetch = loggedFetch(async () => json({ jobs: [], industries: [] }));
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', onNavigate: () => false });
    await until(() => h.root.querySelector('#sr-url'), 'the form');
    buttonByText(h.root, 'Market scan').click();
    await tick(50);
    assert.ok(h.root.querySelector('#sr-url'), 'still on the audit');
    handle.destroy();
  });

  it('fills the form from the host\'s params (website, business name and town), as text only', async () => {
    const h = hostPage(); const fetch = loggedFetch(async () => json({ jobs: [], industries: [] }));
    mountSmartReports(h.root, { api: API, fetch, view: 'audit', params: new URLSearchParams('audit=https://acmeplumbing.example&name=Acme%20Plumbing%00&place=Austin,%20Texas') });
    await until(() => h.root.querySelector('#sr-url'), 'the form');
    assert.equal(h.root.querySelector('#sr-url').value, 'https://acmeplumbing.example');
    assert.equal(h.root.querySelector('#sr-biz-name').value, 'Acme Plumbing');
    assert.equal(h.root.querySelector('#sr-biz-place').value, 'Austin, Texas');
    const h2 = hostPage(); mountSmartReports(h2.root, { api: API, fetch, params: { audit: 'javascript:alert(1)' } });
    await until(() => h2.root.querySelector('#sr-url'), 'the form');
    assert.equal(h2.root.querySelector('#sr-url').value, '', 'a javascript: address is not even placed in the box');
  });

  it('does not import the heavy screens until they are opened', () => {
    const index = readFileSync(new URL('../index.js', import.meta.url), 'utf8');
    assert.ok(!/^import .* from '\.\/(video|ai)(-app)?\.jsx?'/m.test(index), 'no static import of the video or AI screen');
    assert.match(index, /import\('\.\/video\.js'\)/); assert.match(index, /import\('\.\/ai\.js'\)/);
    const video = readFileSync(new URL('../video.js', import.meta.url), 'utf8');
    assert.match(video, /import\('\.\/video-app\.jsx'\)/);
    const ai = readFileSync(new URL('../ai.js', import.meta.url), 'utf8');
    assert.ok(!/^import .*(@huggingface|web-llm|engine-)/m.test(ai), 'the model libraries are not imported up front');
  });
});

describe('what an audited website says stays text', () => {
  let pod;
  before(async () => {
    pod = await startPod({
      mutate: (r) => {
        r.host = `evil.example ${EVIL}`; r.finalUrl = 'javascript:window.__pwn=4';
        const cat = r.categories[0];
        cat.findings.unshift({ severity: 'fail', text: EVIL, fix: EVIL, source: 'javascript:window.__pwn=5', collectedAt: '2026-06-01T12:00:00.000Z' });
        cat.findings.push({ severity: 'warn', text: 'x'.repeat(300000), fix: 'y'.repeat(5000), source: 'https://ok.example/page' });
        if (r.pages[0]) { r.pages[0].title = EVIL; r.pages[0].url = EVIL; }
        r.business = { ...(r.business || {}), name: EVIL, phones: [EVIL], emails: [EVIL], address: EVIL };
        r.palette = [{ hex: 'red;background:url(javascript:window.__pwn=6)' }, { hex: '#00ff00' }];
        r.priorityFixes = [{ impact: 'high', categoryTitle: EVIL, text: EVIL, fix: EVIL }, ...(r.priorityFixes || [])];
        r.comparison = { status: 'ok', collectedAt: '2026-06-01T12:00:00.000Z', competitors: [{ status: 'audited', name: EVIL, url: 'javascript:window.__pwn=7', host: 'a.example', probe: null }], indicators: [], ahead: [EVIL], behind: [], notes: [EVIL], probe: null };
        r.categories.push({ id: 'footprint', title: 'Public footprint', score: null, grade: '-', findings: [], data: { research: [{ url: 'javascript:window.__pwn=8', label: EVIL, note: EVIL }], news: [{ title: EVIL, domain: EVIL }] } });
      },
    });
  });
  after(async () => { await pod.close(); });

  it('draws script tags, javascript: links, event handlers and huge text as plain text and nothing else', async () => {
    const h = hostPage();
    mountSmartReports(h.root, { api: API, fetch: pod.apiFetch(), view: 'audit', actions: [] });
    await until(() => h.root.querySelector('.hist button.link'), 'the history');
    h.root.querySelector('.hist button.link').click();
    await until(() => h.root.querySelector('.report'), 'the report');
    await tick(200);
    const root = h.root;
    assert.equal(root.querySelectorAll('script').length, 0, 'no <script> element');
    assert.ok(![...root.querySelectorAll('*')].some((el) => [...el.attributes].some((a) => /^on/i.test(a.name))), 'no event-handler attribute');
    assert.ok(![...root.querySelectorAll('a[href], img[src], iframe[src], form[action]')].some((el) => /^\s*(javascript|data|vbscript):/i.test(el.getAttribute('href') || el.getAttribute('src') || el.getAttribute('action'))), 'no javascript:/data: address anywhere');
    assert.ok(![...root.querySelectorAll('img')].some((i) => /^x$/.test(i.getAttribute('src') || '')), 'the <img src=x onerror> in the text was not made into an element');
    assert.ok(![...root.querySelectorAll('[style]')].some((el) => /javascript/i.test(el.getAttribute('style'))), 'no style carries a javascript: address');
    assert.equal(h.win.__pwn, undefined, 'nothing ran');
    assert.ok(!/<script/i.test(root.innerHTML) && !/<img src="x"/i.test(root.innerHTML), 'serialised, the markup is escaped text');
    assert.ok(h.text().includes('<script>window.__pwn=1</script>'), 'the words are on the page, literally');
    assert.ok(h.text().includes('x'.repeat(10000)), 'the very long text is drawn as text');
    assert.equal(root.querySelectorAll('iframe').length, 0);
  });
});

describe('the buttons that open other studios', () => {
  let pod;
  before(async () => { pod = await startPod(); });
  after(async () => { await pod.close(); });

  async function open(cfg) {
    const h = hostPage(); const fetch = pod.apiFetch();
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', params: { id: pod.store.list('me')[0].id }, ...cfg });
    await until(() => h.root.querySelector('.report'), 'the report');
    await until(() => buttonByText(h.root, 'Create outreach message'), 'the actions card');
    await tick(150);
    return { h, handle, fetch };
  }
  const HOST_LABELS = { thumbnail: 'Create personalized thumbnail', 'video-page': 'Create video page', practice: 'Practice sales pitch', personalize: 'Personalize video', outreach: 'Send video outreach' };
  const labelsShown = (root) => Object.entries(HOST_LABELS).filter(([, label]) => buttonByText(root, label)).map(([a]) => a);

  it('offers a studio button only for the actions the host lists, and the two that live in the studio always', async () => {
    const { h, handle } = await open({ actions: ['practice', 'thumbnail', 'format-disk'], onAction: async () => '' });
    assert.ok(buttonByText(h.root, 'Create personalized video') && buttonByText(h.root, 'Create outreach message'));
    assert.deepEqual(labelsShown(h.root).sort(), ['practice', 'thumbnail'], 'only listed and known actions');
    handle.destroy();
    const none = await open({ actions: [] });
    assert.deepEqual(labelsShown(none.h.root), []);
    assert.ok(buttonByText(none.h.root, 'Create personalized video'));
    none.handle.destroy();
  });

  it('calls onAction with the saved audit\'s record, shows the notice it returns, and sends nothing itself', async () => {
    const got = [];
    const { h, fetch } = await open({ actions: ['practice'], onAction: async (a) => { got.push(a); return 'Opening SmartSales AI.'; } });
    const expected = await (await pod.apiFetch()(`${API}/jobs/${pod.store.list('me')[0].id}/handoff`)).json();
    buttonByText(h.root, 'Practice sales pitch').click();
    await until(() => got.length, 'the action');
    assert.deepEqual(Object.keys(got[0]).sort(), ['action', 'payload']);
    assert.equal(got[0].action, 'practice');
    assert.deepEqual(got[0].payload, expected, 'the record is the one the service built from the saved audit');
    await until(() => /Opening SmartSales AI\./.test(h.text()), 'the notice');
    assert.ok(fetch.calls.every((c) => c.url.startsWith(API)), 'nothing but the API base is called');
  });

  it('shows the host\'s own refusal, and draws again when the host\'s list of actions changes later', async () => {
    let list = [];
    const { h, handle } = await open({ actions: () => list, onAction: async () => { throw new Error('That studio is closed.'); } });
    assert.deepEqual(labelsShown(h.root), []);
    list = ['practice']; handle.refreshActions();
    await until(() => buttonByText(h.root, 'Practice sales pitch'), 'the new button');
    buttonByText(h.root, 'Practice sales pitch').click();
    await until(() => /That studio is closed\./.test(h.text()), 'the refusal');
  });

  it('offers Video Outreach only when the website published an email, and never calls onAction for an action it was not given', async () => {
    const { h } = await open({ actions: ['outreach'], onAction: async () => '' });
    const record = await (await pod.apiFetch()(`${API}/jobs/${pod.store.list('me')[0].id}/handoff`)).json();
    assert.equal(Boolean(buttonByText(h.root, HOST_LABELS.outreach)), Boolean(record.business && record.business.email));
    const { send } = await import('../handoff.js');
    let calls = 0;
    assert.match(await send({ actions: ['practice'], onAction: async () => { calls++; return ''; } }, 'thumbnail', {}), /not available/);
    assert.equal(calls, 0);
  });
});

describe('sign-in and the person\'s own key', () => {
  it('asks the host to sign in once when the API answers 401, however many calls fail, and says so plainly', async () => {
    const h = hostPage(); let asked = 0;
    const fetch = loggedFetch(async () => json({ error: 'SIGN_IN_REQUIRED', message: 'Sign in to use SmartReports.' }, 401));
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', signIn: () => { asked++; } });
    await until(() => fetch.calls.length >= 2, 'the first calls');
    await tick(60);
    h.root.querySelector('#sr-url').value = 'acmeplumbing.example';
    h.root.querySelector('form').dispatchEvent(new h.win.Event('submit', { cancelable: true, bubbles: true }));
    await until(() => /Sign in to use SmartReports\./.test(h.text()), 'the message');
    buttonByText(h.root, 'Market scan').click(); await tick(60);
    assert.ok(fetch.calls.length >= 4);
    assert.equal(asked, 1, 'signIn was called once');
    handle.destroy();
  });

  it('sends the key only as the x-openai-key header to the API base, and it never reaches the page, an address or storage', async () => {
    const KEY = 'sk-test-0123456789abcdefSECRET';
    const h = hostPage(); const fetch = loggedFetch(async (url) => (/industries/.test(url) ? json({ industries: [] }) : json({ jobs: [] })));
    const handle = mountSmartReports(h.root, { api: API, fetch, view: 'audit', openaiKey: () => KEY });
    await until(() => fetch.calls.length >= 2, 'calls');
    await tick(50);
    assert.ok(fetch.calls.length >= 2 && fetch.calls.every((c) => c.headers['x-openai-key'] === KEY), 'every call carries the key header');
    assert.ok(fetch.calls.every((c) => !c.url.includes(KEY) && !String(c.body || '').includes(KEY)), 'never in an address or a body');
    assert.ok(fetch.calls.every((c) => Object.entries(c.headers).every(([k, v]) => k === 'x-openai-key' || !String(v).includes(KEY))), 'in no other header');
    assert.ok(!h.dom.serialize().includes(KEY), 'not in the page');
    const store = (s) => JSON.stringify(Object.fromEntries(Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i))])));
    assert.ok(!store(h.win.localStorage).includes(KEY) && !store(h.win.sessionStorage).includes(KEY), 'not in storage');
    assert.ok(!h.win.document.cookie.includes(KEY), 'not in a cookie');
    handle.destroy();
    // No key, no header.
    const h2 = hostPage(); const f2 = loggedFetch(async () => json({ jobs: [], industries: [] }));
    mountSmartReports(h2.root, { api: API, fetch: f2, view: 'audit', openaiKey: () => '' });
    await until(() => f2.calls.length >= 2, 'calls'); assert.ok(f2.calls.every((c) => !('x-openai-key' in c.headers)));
  });
});

describe('the styles', () => {
  const css = readFileSync(new URL('../studio.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Every selector, at any depth of @media, as a flat list.
  function selectors(text) {
    const out = []; let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i); if (open < 0) break;
      const head = text.slice(i, open).trim();
      let depth = 1; let j = open + 1; while (depth && j < text.length) { if (text[j] === '{') depth++; else if (text[j] === '}') depth--; j++; }
      const body = text.slice(open + 1, j - 1);
      if (/^@(media|supports)/.test(head)) out.push(...selectors(body)); else if (!head.startsWith('@')) out.push(...head.split(',').map((s) => s.trim()));
      else out.push(`AT:${head}`);
      i = j;
    }
    return out;
  }
  const all = selectors(css);
  it('has a prefix on every selector, so it cannot change the host page', () => {
    assert.ok(all.length > 200);
    const bad = all.filter((s) => !s.startsWith('AT:') && !/^\.sr-studio(\s|$|[.:#\[])/.test(s));
    assert.deepEqual(bad, []);
  });
  it('has no rules for body, html, :root or the universal selector on its own, no remote fonts and no @import', () => {
    assert.deepEqual(all.filter((s) => /(^|[\s,>+~])(html|body|:root)\b/.test(s) || /^\*/.test(s)), []);
    assert.deepEqual(all.filter((s) => s.startsWith('AT:')), [], 'no at-rules other than @media/@supports (no @import, @font-face, @keyframes)');
    assert.ok(!/@import|@font-face|url\(\s*['"]?https?:/i.test(css), 'nothing is loaded from another site');
    assert.ok(/\.sr-studio\s*\{[^}]*--lime:\s*#d9ff00/.test(css), 'the SmartVideo colour tokens live on .sr-studio');
  });
});
