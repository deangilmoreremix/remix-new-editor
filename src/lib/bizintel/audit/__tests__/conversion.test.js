// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { extractPage } from '../pageExtract.js';
import { buildConversionRecommendations, CONVERSION_DISCLAIMER } from '../conversion.js';
import { buildSpeedPlan, SPEED_LABEL } from '../speedPlan.js';
import { GOOD, NO_CTA } from './fixtures.js';

const FORBIDDEN = /\b(losing|lost (revenue|sales|customers|leads)|costing you|you are missing out|wasting|driving (customers|visitors) away|proven|guarantee[sd]?)\b/i;

describe('conversion recommendations', () => {
  it('a site with no CTA, form, phone or booking gets recommendations for each', () => {
    const r = buildConversionRecommendations([extractPage(NO_CTA, 'https://s.test/')]);
    expect(r.items.map((i) => i.id)).toEqual(expect.arrayContaining(['no-cta', 'no-form', 'no-phone', 'no-booking', 'no-contact-page']));
    expect(r.items.every((i) => i.kind === 'recommendation')).toBe(true);
  });
  it('never words an item as a proven cause of lost revenue, and carries the disclaimer', () => {
    const r = buildConversionRecommendations([extractPage(NO_CTA, 'https://s.test/'), extractPage('<html><head><title>x</title></head><body><a href="tel:1">c</a>(512) 555-0100</body></html>', 'https://s.test/p')], { tinyTapTargets: 5 });
    for (const i of r.items) expect(`${i.title} ${i.detail} ${i.fix}`).not.toMatch(FORBIDDEN);
    expect(r.disclaimer).toBe(CONVERSION_DISCLAIMER);
    expect(CONVERSION_DISCLAIMER).toMatch(/not evidence that the site is losing visitors, enquiries or revenue/);
  });
  it('a page with phone, booking, form and CTAs raises no high-priority recommendation', () => {
    const r = buildConversionRecommendations([extractPage(GOOD, 'https://s.test/')]);
    expect(r.items.filter((i) => i.severity === 'high')).toEqual([]);
  });
  it('flags a phone number that is not a tap-to-call link', () => {
    const r = buildConversionRecommendations([extractPage('<html><head><title>x</title><meta name="viewport" content="width=device-width"></head><body>Call (512) 555-0100 <a href="/book">Book now</a></body></html>', 'https://s.test/')]);
    expect(r.items.map((i) => i.id)).toContain('phone-not-clickable');
  });
});

describe('speed plan is a labelled heuristic', () => {
  it('lists HTML signals and never claims a measurement', () => {
    const html = `<html><head><title>x</title>${Array.from({ length: 4 }, (_, i) => `<script src="/a${i}.js"></script>`).join('')}</head><body>${Array.from({ length: 10 }, (_, i) => `<img src="/i${i}.png">`).join('')}</body></html>`;
    const plan = buildSpeedPlan([extractPage(html, 'https://s.test/')]);
    expect(plan.label).toBe(SPEED_LABEL); expect(plan.measured).toBe(false);
    expect(plan.items.map((i) => i.id)).toEqual(expect.arrayContaining(['render-blocking-scripts', 'image-dimensions', 'lazy-loading', 'speed-no-viewport']));
    expect(JSON.stringify(plan)).not.toMatch(/\bscore\b|\d+\s?ms|seconds? to load/i);
  });
});
