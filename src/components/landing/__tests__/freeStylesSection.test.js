import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FreeStylesSection } from '../sections/FreeStylesSection.jsx';
import COUNTS from '../../../data/freeStyleCounts.json';
import LOOKS from '../../../data/captionLooks.json';
import DESIGNS from '../../../data/designLooks.json';

afterEach(() => { document.body.innerHTML = ''; });

const exists = (p) => fs.existsSync(path.join(process.cwd(), 'public', p));
const scenes = DESIGNS.filter((d) => d.group === 'scene');
const transitions = DESIGNS.filter((d) => d.group === 'transition');

describe('"Made free in your browser" landing section', () => {
  it('every caption look, scene and transition has its video and poster in public/', () => {
    for (const l of [...LOOKS, ...DESIGNS]) {
      expect(exists(l.video), l.video).toBe(true);
      expect(exists(l.poster), l.poster).toBe(true);
    }
  });

  it('shows the ten count tiles, and the scene and transition counts match their galleries', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.querySelector('h2').textContent).toBe('Endless ways to make one video yours.');
    expect(s.querySelectorAll('ul[aria-label="What you can mix"] > li')).toHaveLength(COUNTS.length);
    const value = (id) => COUNTS.find((c) => c.id === id).value;
    expect(value('captions')).toBe(LOOKS.length);
    expect(value('scenes')).toBe(scenes.length);
    expect(value('transitions')).toBe(transitions.length);
  });

  it('filters caption looks by group and shows all on request', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const groups = [...s.querySelectorAll('[data-groups] button')].map((b) => b.textContent);
    expect(groups).toEqual(['All', 'Your brand', 'Trending', 'Film', 'Pop', 'Clean']);
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(12);
    s.querySelector('[data-more] button').click();
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(LOOKS.length);

    const trending = [...s.querySelectorAll('[data-groups] button')].find((b) => b.textContent === 'Trending');
    trending.click();
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(LOOKS.filter((l) => l.groupLabel === 'Trending').length);
  });

  it('the Scenes and Transitions tabs and tiles open their galleries', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const tabs = [...s.querySelectorAll('[role="tab"]')];
    expect(tabs.map((t) => t.textContent)).toEqual([
      `Captions (${LOOKS.length})`,
      `Scenes (${scenes.length})`,
      `Transitions (${transitions.length})`,
    ]);
    tabs[1].click();
    expect(s.querySelector('[data-panel-title]').textContent).toBe(`${scenes.length} full-screen scenes`);
    expect(s.querySelector('[data-groups]').hidden).toBe(true);

    Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
    s.querySelector('[data-open-tab="transition"]').click();
    expect(s.querySelector('[data-panel-title]').textContent).toBe(`${transitions.length} transitions`);
    expect(s.querySelector('[role="tab"][aria-selected="true"]').textContent).toMatch(/^Transitions/);
  });

  it('cleanup() runs without error', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(() => s.cleanup()).not.toThrow();
  });
});
