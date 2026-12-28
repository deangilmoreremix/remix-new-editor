// @vitest-environment node
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { runAxeInJsdom, runHtmlValidate } from '../a11yRun.js';
import { buildA11yPlan } from '../a11yPlan.js';
import { domProbe } from '../domProbe.js';
import { boxesFromProbe, drawAnnotations } from '../annotate.js';
import { buildAuditReport, reportToCsv, reportToMarkdown } from '../report.js';
import { reportToPrintHtml } from '../reportHtml.js';
import { crawlSite } from '../crawler.js';
import { GOOD, BAD, memoryFetcher } from './fixtures.js';

describe('accessibility', () => {
  it('axe-core on the jsdom DOM finds missing alt, lang, names; html-validate finds markup errors', async () => {
    const axe = await runAxeInJsdom(BAD, 'https://s.test/');
    expect(axe.ok).toBe(true);
    expect(axe.violations.map((v) => v.id)).toEqual(expect.arrayContaining(['image-alt', 'html-has-lang']));
    expect(axe.violations.find((v) => v.id === 'image-alt').nodes[0].html).toContain('<img');
    const hv = await runHtmlValidate(BAD);
    expect(hv.ok).toBe(true); expect(hv.messages.length).toBeGreaterThan(0);
    const plan = buildA11yPlan({ axe, htmlValidate: hv, url: 'https://s.test/' });
    expect(plan.items[0].severity).toBe('high');
    expect(plan.notes.join(' ')).toMatch(/colour-contrast .* need a real browser/);
    expect([...plan.items.map((i) => ({ high: 0, medium: 1, low: 2 })[i.severity])]).toEqual([...plan.items.map((i) => ({ high: 0, medium: 1, low: 2 })[i.severity])].sort());
  });
  it('a clean page has no critical axe violations', async () => {
    const axe = await runAxeInJsdom(GOOD, 'https://s.test/');
    expect(axe.violations.filter((v) => v.impact === 'critical')).toEqual([]);
  });
});

describe('screenshot annotation data', () => {
  it('domProbe reports a missing-alt image, a tiny tap target, low contrast, and no CTA in the first screen', () => {
    const dom = new JSDOM('<body style="color:#777;background:#fff"><p id="p" style="color:#aaa;background:#fff">Faint text here</p><img id="im" src="a.png"><a id="t" href="/x">x</a></body>', { pretendToBeVisual: true, runScripts: 'outside-only' });
    const w = dom.window;
    const rects = { im: [10, 300, 200, 100], t: [5, 5, 20, 20], p: [0, 50, 300, 20] };
    w.HTMLElement.prototype.getBoundingClientRect = function r() { const [x, y, width, height] = rects[this.id] || [0, 0, 0, 0]; return { left: x, top: y, right: x + width, bottom: y + height, width, height }; };
    w.Object.defineProperty(w, 'innerWidth', { value: 390 }); w.Object.defineProperty(w, 'innerHeight', { value: 844 });
    const probe = w.eval(`(${domProbe.toString()})({minTap:44})`);
    expect(probe.noAlt).toHaveLength(1);
    expect(probe.tapTargets.map((t) => t.label)).toEqual(['x']);
    expect(probe.contrast[0]).toMatchObject({ need: 4.5 });
    expect(probe.contrast[0].ratio).toBeLessThan(4.5);
    expect(probe.ctaInFirstScreen).toBe(false);
    const boxes = boxesFromProbe(probe);
    expect(boxes.map((b) => b.kind).sort()).toEqual(['low-contrast', 'no-alt', 'no-cta', 'tap-target']);
  });
  it('drawAnnotations draws one rectangle per box on any 2d context', () => {
    const calls = []; const ctx = new Proxy({ measureText: () => ({ width: 10 }) }, { get: (t, k) => (k in t ? t[k] : (...a) => calls.push([k, ...a])), set: () => true });
    drawAnnotations(ctx, [{ kind: 'no-alt', x: 1, y: 2, w: 30, h: 40, text: 't' }, { kind: 'tap-target', x: 5, y: 5, w: 10, h: 10, text: 'u' }], { scale: 2 });
    expect(calls.filter((c) => c[0] === 'strokeRect').map((c) => c.slice(1))).toEqual([[2, 4, 60, 80], [10, 10, 20, 20]]);
  });
});

describe('report exports', () => {
  it('Markdown, CSV and print HTML carry the checklist, evidence and every disclaimer; CSV is injection-safe', async () => {
    const crawl = await crawlSite({ startUrl: 'https://site.test/', fetcher: memoryFetcher({ '/': { html: BAD.replace('<title>', '<title>=HYPERLINK("x") ') } }).fetcher });
    const report = buildAuditReport(crawl, { a11y: { axe: await runAxeInJsdom(BAD), htmlValidate: await runHtmlValidate(BAD) } });
    const md = reportToMarkdown(report); const csv = reportToCsv(report); const html = reportToPrintHtml(report);
    expect(md).toMatch(/## High priority/); expect(md).toMatch(/Evidence: `<img/); expect(md).toMatch(/not evidence that the site is losing/); expect(md).toMatch(/cannot provide Google search volumes or ranking history/); expect(md).toMatch(/Heuristic, not measured/);
    expect(csv.split('\r\n')[0]).toBe('priority,area,issue,detail,recommendation,page,evidence');
    expect(csv.split('\r\n').length).toBe(report.checklist.length + 1);
    expect(csv).not.toMatch(/(^|,)"?=HYPERLINK/m);
    expect(html).toMatch(/<h1>Website audit: https:\/\/site.test<\/h1>/); expect(html).not.toMatch(/<img src="\/x.png">/);
  });
});
