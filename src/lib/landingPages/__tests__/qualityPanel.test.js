// "Check this page" box (VP-042/043/044/125/130/132/134): data checks, rendered audit, broken files, picture size, speed.
import { describe, it, expect } from 'vitest';
import { qualityPanel, qualitySummary, collectAssets, dataReport, auditRenderedPage, FIX_HINTS } from '../../../components/landingPages/qualityPanel.js';
import { defaultConfig, sanitizeConfig, TEMPLATES } from '../templates.js';

const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));
const page = (over = {}) => ({ id: 'abcd1234efgh', title: 'Acme', video_url: 'https://cdn.example.com/v.mp4', poster_url: '', published: false, config: defaultConfig('editable-leadiq', { title: 'Acme' }), ...over });

describe('data checks', () => {
  it('a shipped editor design has no blocking problem; an empty editor page does', () => {
    expect(qualitySummary(dataReport(page())).blocking).toBe(false);
    const empty = page({ config: { ...defaultConfig('editable-leadiq', { title: 'x' }), editor: { content: [], root: { props: {} } } } });
    const s = qualitySummary(dataReport(empty));
    expect(s.blocking).toBe(true); expect(s.text).toBe('1 problem to fix before publishing');
  });
  it('a classic template page has no sections to check and is never called empty', () => {
    const classic = TEMPLATES.find((t) => !t.editable);
    const r = dataReport(page({ config: sanitizeConfig(defaultConfig(classic.id, { title: 'x' })) }));
    expect(r.issues).toEqual([]); expect(qualitySummary(r).text).toBe('All checks passed');
  });
  it('flags a broken token and a dangerous link as must-fix, with a how-to-fix hint', () => {
    const cfg = defaultConfig('editable-leadiq', { title: 'Acme' });
    const hero = cfg.editor.content.find((c) => c.type === 'Hero');
    hero.props.headline = 'Hello {{firstname';
    const r = dataReport(page({ config: cfg }));
    expect(r.issues.some((i) => i.rule === 'broken-token' && i.severity === 'critical')).toBe(true);
    expect(FIX_HINTS['broken-token']).toMatch(/placeholder/);
  });
});

describe('collectAssets', () => {
  it('finds pictures and videos, keeps http ones so they can be reported, ignores everything else', () => {
    const a = collectAssets({ content: [{ props: { photo: 'https://a.test/x.png', videoUrl: 'http://a.test/v.mp4', text: 'hello', link: 'https://a.test/page' } }] }, { video_url: 'https://a.test/main.mp4', poster_url: 'https://a.test/poster.jpg' });
    expect(a).toEqual(expect.arrayContaining([{ url: 'https://a.test/main.mp4', type: 'video' }, { url: 'https://a.test/poster.jpg', type: 'image' }, { url: 'https://a.test/x.png', type: 'image' }, { url: 'http://a.test/v.mp4', type: 'video' }]));
    expect(a.some((x) => x.url === 'https://a.test/page')).toBe(false);
  });
});

describe('panel', () => {
  const make = (over = {}) => {
    const node = qualityPanel({ getPage: () => page(over.page), render: over.render || (async () => null), probe: over.probe || (async () => ({})), optimise: over.optimise, measure: over.measure, vitals: over.vitals });
    document.body.append(node); return node;
  };
  it('shows the summary, groups by severity and merges the rendered audit', async () => {
    const node = make({ render: async () => ({ issues: [{ severity: 'warning', rule: 'text-contrast', message: 'Text is hard to read (2.0:1, needs 4.5:1).' }, { severity: 'info', rule: 'heading-skip', message: 'Heading jumps from level 1 to 3.' }] }) });
    await node.run();
    expect(node.querySelector('[data-quality-summary]').textContent).toMatch(/Ready to publish, with \d+ suggestion/);
    expect(node.querySelector('[data-severity="warning"]').textContent).toMatch(/Worth fixing[\s\S]*How to fix: Pick a darker text/);
    expect(node.querySelector('[data-severity="info"]').textContent).toMatch(/Tips/);
    node.remove();
  });
  it('blocks (red summary) on a must-fix problem', async () => {
    const node = make({ page: { config: { ...defaultConfig('editable-leadiq', { title: 'x' }), editor: { content: [], root: { props: {} } } } } });
    await node.run();
    expect(node.querySelector('[data-quality-summary]').textContent).toMatch(/to fix before publishing/);
    expect(node.querySelector('[data-severity="critical"]').textContent).toMatch(/Must fix \(1\)/);
    node.remove();
  });
  it('lists broken and insecure files', async () => {
    const node = make({ page: { video_url: 'http://insecure.test/v.mp4' }, probe: async (items) => Object.fromEntries(items.map((i) => [i.url, /insecure/.test(i.url) ? { ok: false, status: 'blocked' } : { ok: true, status: 'ok' }])) });
    await node.run();
    expect(node.querySelector('[data-broken-assets]').textContent).toMatch(/Not a secure \(https\) link: http:\/\/insecure\.test\/v\.mp4/);
    node.remove();
    const ok = make({ probe: async (items) => Object.fromEntries(items.map((i) => [i.url, { ok: true, status: 'ok' }])) });
    await ok.run();
    expect(ok.querySelector('[data-quality-assets]').textContent).toMatch(/Every picture and video loads/);
    ok.remove();
  });
  it('offers a smaller copy of a picture as a download and says plainly when it kept the original', async () => {
    let call = 0;
    const node = make({ optimise: async () => (++call === 1 ? { changed: true, blob: new Blob([new Uint8Array(1000)]), type: 'image/webp', width: 800, height: 600 } : { changed: false, reason: 'not-smaller' }) });
    expect(node.querySelector('input[type=file]')).toBeNull();   // no file box in the window until the button opens it
    const input = node.optimiseInput;
    const file = new File([new Uint8Array(5000)], 'cake.png', { type: 'image/png' });
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change')); await tick();
    const out = node.querySelector('[data-optimise-result]');
    expect(out.textContent).toMatch(/cake\.png: 5 KB to 1 KB \(800 x 600\)/);
    expect(out.querySelector('a').getAttribute('download')).toBe('cake.webp');
    input.dispatchEvent(new Event('change')); await tick();
    expect(out.textContent).toMatch(/kept as is \(it is already small\)/);
    node.remove();
  });
  it('shows only measured numbers and labels them as this device', () => {
    const node = make({ measure: () => ({ navigation: { load: 1200, ttfb: 90 }, paint: { 'first-contentful-paint': 500 }, lcp: null, cls: null, resources: { count: 12, bytes: 204800 }, limitations: ['Largest-paint timing is not available here.'] }), vitals: () => ({ snapshot: () => ({ lcp: 800, cls: 0.02, inp: null, ratings: { lcp: 'good' }, unsupported: [] }), stop() {} }) });
    node.querySelector('summary').click();
    [...node.querySelectorAll('button')].find((b) => b.textContent === 'Measure').click();
    const t = node.querySelector('[data-diagnostics]').textContent;
    expect(t).toMatch(/Page loaded in1200 ms/); expect(t).toMatch(/Largest content shown800 ms \(good\)/); expect(t).toMatch(/Layout shift0\.02/);
    expect(t).not.toMatch(/Largest-paint timing is not available/); expect(t).toMatch(/not what every visitor will see/);
    node.remove();
  });
});

describe('auditRenderedPage', () => {
  it('mounts the sections in a hidden frame, audits that document and always removes the frame', async () => {
    let mounted = null; let destroyed = false;
    const mount = (container, args) => { mounted = args; container.innerHTML = '<main><h1>One</h1><h1>Two</h1><img src="x.png"></main>'; return { destroy: () => { destroyed = true; } }; };
    const r = await auditRenderedPage(page(), { mount, settleMs: 0 });
    expect(mounted.preview).toBe(true); expect(mounted.data.content.length).toBeGreaterThan(0); expect(destroyed).toBe(true);
    expect(r.issues.some((i) => i.rule === 'multiple-h1')).toBe(true);
    expect(r.issues.some((i) => i.rule === 'img-alt-missing')).toBe(true);
    expect(document.querySelectorAll('iframe[title="Page check (hidden)"]').length).toBe(0);
  });
  it('returns null for a classic page and when mounting fails', async () => {
    expect(await auditRenderedPage(page({ config: { template: 'clean' } }))).toBeNull();
    expect(await auditRenderedPage(page(), { mount: () => { throw new Error('boom'); }, settleMs: 0 })).toBeNull();
    expect(document.querySelectorAll('iframe[title="Page check (hidden)"]').length).toBe(0);
  });
});
