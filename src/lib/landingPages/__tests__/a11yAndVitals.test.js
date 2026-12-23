// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { auditDocument } from '../enhance/qualityGate.js';
import { auditKeyboard, auditForms, auditMotion, auditAnchors, auditClippedText } from '../enhance/a11yAudit.js';
import { clsFrom, inpFrom, lcpFrom, rateVital, observeVitals } from '../enhance/performance.js';
import { TEMPLATES } from '../templates.js';

// The real jsdom document: a detached one does not parse <style>, a real editor preview frame does.
const mk = (html) => { document.head.innerHTML = ''; document.body.innerHTML = html; return document; };
const run = (fn, html) => { const issues = []; const d = mk(html); fn(d, d.defaultView || window, (severity, rule, message, el) => issues.push({ severity, rule, el })); return issues; };
const rules = (issues) => issues.map((i) => i.rule);

describe('keyboard access (VP-043)', () => {
  it('flags a positive tabindex, a div acting as a button, a removed outline, a video without controls and an untitled frame', () => {
    const r = rules(run(auditKeyboard, `<a href="#a" tabindex="3">x</a><div role="button">Buy</div><button style="outline:none">b</button>
      <video src="v.mp4"></video><iframe src="https://e.test"></iframe><a href="https://e.test" target="_blank">out</a>`));
    expect(r).toEqual(expect.arrayContaining(['positive-tabindex', 'not-keyboard-reachable', 'focus-outline-removed', 'video-no-controls', 'iframe-title', 'blank-no-noopener']));
  });
  it('accepts real controls, focusable custom buttons, a muted looping background video and titled frames', () => {
    expect(run(auditKeyboard, `<button>ok</button><div role="button" tabindex="0">ok</div><video controls src="v.mp4"></video>
      <video autoplay muted loop playsinline src="b.mp4"></video><iframe title="Map" src="https://e.test"></iframe><a href="/x" target="_blank">x</a>`)).toEqual([]);
  });
  it('skips hidden things', () => { expect(run(auditKeyboard, '<div aria-hidden="true"><div role="button">x</div></div>')).toEqual([]); });
});

describe('in-page links', () => {
  it('flags a #link whose target is missing, not one that exists', () => {
    expect(rules(run(auditAnchors, '<a href="#nope">go</a><a href="#here">ok</a><section id="here"></section><a href="#">top</a>'))).toEqual(['anchor-missing']);
  });
});

describe('form accessibility (VP-043)', () => {
  it('flags a form with no send button, an unnamed radio group, placeholder-only labels and missing autocomplete', () => {
    const r = rules(run(auditForms, `<form><input type="email" placeholder="Email"><input type="radio" name="s" value="a"><input type="radio" name="s" value="b"></form>`));
    expect(r).toEqual(expect.arrayContaining(['form-no-submit', 'choice-group-unnamed', 'placeholder-only-label', 'autocomplete-missing']));
  });
  it('passes a labelled form with a button, a fieldset and autocomplete', () => {
    expect(run(auditForms, `<form><label for="e">Email *</label><input id="e" type="email" autocomplete="email" required>
      <fieldset><legend>Size</legend><input type="radio" name="s" aria-label="S"><input type="radio" name="s" aria-label="M"></fieldset><button>Send</button></form>`)).toEqual([]);
  });
  it('notes a required box with no visual cue', () => {
    expect(rules(run(auditForms, '<form><label for="n">Name</label><input id="n" name="x" required autocomplete="name"><button>Go</button></form>'))).toEqual(['required-not-shown']);
  });
});

describe('reduced motion (VP-133)', () => {
  it('flags moving content, sound autoplay, and animation CSS with no prefers-reduced-motion rule', () => {
    const d = mk('<marquee>hi</marquee><video autoplay src="v.mp4"></video><style>@keyframes spin{from{opacity:0}to{opacity:1}} .a{animation:spin 1s infinite}</style>');
    const out = []; auditMotion(d, window, (s, rule) => out.push(rule));
    expect(out).toEqual(expect.arrayContaining(['moving-content', 'autoplay-with-sound', 'reduced-motion-missing']));
  });
  it('is quiet when the page has a reduced-motion rule', () => {
    const d = mk('<style>@keyframes spin{from{opacity:0}to{opacity:1}} @media (prefers-reduced-motion: reduce){.a{animation:none}}</style>');
    const out = []; auditMotion(d, window, (s, rule) => out.push(rule));
    expect(out).toEqual([]);
  });
});

describe('clipped text', () => {
  it('flags overflow-hidden boxes whose text is larger than the box (needs layout, so sizes are faked here) and ignores ellipsis', () => {
    const d = mk('<div id="a" style="overflow-x:hidden">Long words here</div><div id="b" style="overflow-x:hidden;text-overflow:ellipsis">Long</div>');
    for (const id of ['a', 'b']) { const el = d.getElementById(id); Object.defineProperty(el, 'clientWidth', { value: 50 }); Object.defineProperty(el, 'scrollWidth', { value: 120 }); Object.defineProperty(el, 'clientHeight', { value: 20 }); Object.defineProperty(el, 'scrollHeight', { value: 20 }); }
    const out = []; auditClippedText(d, window, (s, rule, m, el) => out.push(el.id));
    expect(out).toEqual(['a']);
  });
  it('reports nothing without layout (jsdom sizes are 0)', () => { expect(run(auditClippedText, '<div style="overflow:hidden">x</div>')).toEqual([]); });
});

describe('auditDocument includes the extra rules and never makes them critical', () => {
  it('merges them into the one report', () => {
    const d = mk('<main><h1>T</h1><a href="#gone">x</a><video src="v.mp4"></video></main>');
    const r = auditDocument(d, window);
    expect(r.issues.map((i) => i.rule)).toEqual(expect.arrayContaining(['anchor-missing', 'video-no-controls']));
    expect(r.ok).toBe(true);
  });
  it('a failing rule does not hide the others', () => {
    const d = mk('<a href="#gone">x</a>');
    d.querySelectorAll = ((orig) => function (sel) { if (/tabindex/.test(sel)) throw new Error('boom'); return orig.call(this, sel); })(d.querySelectorAll);
    expect(auditDocument(d, window).issues.map((i) => i.rule)).toContain('anchor-missing');
  });
  it('shipped designs rendered as static markup stay free of critical issues', () => {
    TEMPLATES.slice(0, 3).forEach((t) => expect(auditDocument(mk(`<h1>${t.id}</h1>`), window).critical).toEqual([]));
  });
});

describe('web vitals with PerformanceObserver (VP-130)', () => {
  it('rates by the published thresholds', () => {
    expect([rateVital('lcp', 2000), rateVital('lcp', 3000), rateVital('lcp', 5000), rateVital('cls', 0.05), rateVital('inp', 600), rateVital('lcp', null), rateVital('nope', 1)]).toEqual(['good', 'needs-improvement', 'poor', 'good', 'poor', null, null]);
  });
  it('takes the last LCP entry', () => { expect(lcpFrom([{ startTime: 900 }, { startTime: 1800.4 }])).toBe(1800); expect(lcpFrom([])).toBeNull(); });
  it('computes CLS as the worst session window and ignores shifts after input', () => {
    const e = (startTime, value, hadRecentInput = false) => ({ startTime, value, hadRecentInput });
    // window 1: 0.05 + 0.04 (0s,0.5s); window 2 starts after a 1s+ gap: 0.2 -> worst = 0.2; the input-caused shift is dropped
    expect(clsFrom([e(0, 0.05), e(500, 0.04), e(3000, 0.2), e(3200, 0.9, true)])).toBe(0.2);
    expect(clsFrom([e(0, 0.1), e(400, 0.1)])).toBe(0.2);
    expect(clsFrom([])).toBeNull();
  });
  it('computes INP from the slowest interaction', () => {
    expect(inpFrom([{ interactionId: 1, duration: 80 }, { interactionId: 1, duration: 120 }, { interactionId: 2, duration: 300 }, { interactionId: 0, duration: 999 }])).toBe(300);
    expect(inpFrom([{ interactionId: 0, duration: 50 }])).toBeNull();
  });
  it('observes each supported type with buffered:true and reads queued records on snapshot', () => {
    const seen = [];
    class PO { static supportedEntryTypes = ['largest-contentful-paint', 'layout-shift']; constructor(cb) { this.cb = cb; } observe(o) { seen.push(o); } takeRecords() { return this.type === 'x' ? [] : [{ startTime: 1200, value: 0.02, hadRecentInput: false }]; } disconnect() { this.gone = true; } }
    const v = observeVitals({ win: { PerformanceObserver: PO } });
    expect(seen).toEqual([{ type: 'largest-contentful-paint', buffered: true }, { type: 'layout-shift', buffered: true }]);
    const s = v.snapshot();
    expect(s).toMatchObject({ lcp: 1200, cls: 0.02, inp: null, unsupported: ['event'] });
    expect(s.ratings).toMatchObject({ lcp: 'good', cls: 'good', inp: null });
    v.stop();
  });
  it('degrades to nulls when the browser has no PerformanceObserver', () => {
    const s = observeVitals({ win: {} }).snapshot();
    expect(s).toMatchObject({ lcp: null, cls: null, inp: null }); expect(s.unsupported).toHaveLength(3);
  });
});
