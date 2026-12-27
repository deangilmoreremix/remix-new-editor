// The free Find My Brand page's "From a found brand to a Video Page" section, and the Video Pages guide content it points to:
// every step describes something the Video Pages studio really has, nothing is claimed that this app lacks, and every guide
// picture named for a Video Pages feature exists.
import { existsSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { videoPageSection, VIDEO_PAGE_STEPS } from '../FindMyBrandPage.js';
import { slugify } from '../../data/studioGuides.core.js';

const kb = JSON.parse(readFileSync('src/data/askKb/video-pages.json', 'utf8'));
const shots = JSON.parse(readFileSync('src/data/guideScreenshots.json', 'utf8'))['video-pages'];

describe('Find My Brand: from a found brand to a Video Page', () => {
  it('renders the heading, three steps and a link to the guide', () => {
    const sec = videoPageSection();
    expect(sec.querySelector('h2').textContent).toBe('From a found brand to a Video Page');
    expect(sec.querySelectorAll('ol > li')).toHaveLength(3);
    expect(sec.querySelector('a').getAttribute('href')).toBe('/studios/video-pages');
    expect(sec.querySelector('a').textContent).toMatch(/Video Pages guide/);
  });
  it('says the free preview builds nothing and that Video Pages needs sign-in', () => {
    const text = videoPageSection().textContent;
    expect(text).toMatch(/does not build a page/);
    expect(text).toMatch(/signed in/);
  });
  it('claims nothing this app lacks', () => {
    const all = `${VIDEO_PAGE_STEPS.map((s) => `${s.title} ${s.text}`).join(' ')} ${videoPageSection().textContent}`.toLowerCase();
    for (const w of ['share card', 'social card', 'after-send rule', 'one click', 'instantly']) expect(all.includes(w), w).toBe(false);
    expect(all).toMatch(/not counted until a calendar or checkout confirms/);
  });
});

describe('Video Pages guide content', () => {
  it('has a picture on disk for every feature that is mapped to one', () => {
    for (const [k, src] of Object.entries(shots.features)) expect(existsSync(`public${src}`), `${k} -> ${src}`).toBe(true);
    expect(existsSync(`public${shots.overview}`)).toBe(true);
  });
  it('maps the newer pictures to features that exist in the guide', () => {
    const ids = new Set(kb.featureExplanations.map((f) => slugify(f.feature)));
    for (const k of ['website-review-and-approval', 'featured-item-and-video', 'bulk-personalized-pages', 'analytics-headline-numbers-and-click-kinds', 'save-protection']) {
      expect(shots.features[k], `no picture for ${k}`).toBeTruthy();
      expect(ids.has(k), `picture '${k}' has no feature`).toBe(true);
    }
  });
  it('lists the newer features, with the remix limits stated', () => {
    const names = kb.featureExplanations.map((f) => f.feature);
    for (const n of ['Website review and approval', 'Featured item and video', 'Bulk personalized pages', 'After the form is sent', 'Analytics headline numbers and click kinds', 'Save protection']) expect(names).toContain(n);
    const lim = kb.limitations.join(' ');
    expect(lim).toMatch(/no rules that depend on the visitor's answers/);
    expect(lim).toMatch(/Branded sharing pictures .* downloads made in your browser/);
    expect(lim).toMatch(/not hosted for you/);
    expect(kb.notConfirmed.join(' ')).toMatch(/20261223100000/);
    expect(kb.exampleWorkflows.length).toBeGreaterThanOrEqual(5);
  });
  it('keeps booking and purchase clicks as interest only', () => {
    const text = JSON.stringify(kb).toLowerCase();
    expect(text).toMatch(/not counted until a connected calendar or checkout confirms/);
    expect(text.includes('conversion from booking')).toBe(false);
  });
});
