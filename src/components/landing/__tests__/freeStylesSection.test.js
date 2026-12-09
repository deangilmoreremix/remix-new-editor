import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { FreeStylesSection } from '../sections/FreeStylesSection.jsx';
import COUNTS from '../../../data/freeStyleCounts.json';
import CAPTIONS from '../../../data/captionLooks.json';
import DESIGNS from '../../../data/designLooks.json';
import { untrackedPublicFiles } from './landingAssetsTracked.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('Made free in your browser landing section', () => {
  it('has every caption, scene and transition clip and poster in public/', () => {
    for (const l of [...CAPTIONS, ...DESIGNS]) {
      expect(fs.existsSync(path.join(process.cwd(), 'public', l.video)), l.video).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), 'public', l.poster)), l.poster).toBe(true);
    }
  });

  it('every caption, scene and transition clip and poster is tracked by git', () => {
    const missing = untrackedPublicFiles([...CAPTIONS, ...DESIGNS].flatMap((l) => [l.video, l.poster]));
    if (missing) expect(missing).toEqual([]);
  });

  it('shows the heading, copy and one tile per count', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.id).toBe('free-styles');
    expect(s.querySelector('h2').textContent).toBe('Endless ways to make one video yours.');
    expect(s.textContent).toMatch(/no sign-up, no upload to a server and no render credits/);
    expect(s.querySelectorAll('ul[aria-label="What you can mix"] > li')).toHaveLength(COUNTS.length);
    expect(s.textContent).toMatch(/137\s*Animated designs/);
    expect(s.textContent).toMatch(/29\s*Full-screen scenes/);
    expect(s.textContent).toMatch(/32\s*Caption looks/);
  });

  it('count tiles match the clips in the galleries', () => {
    const n = (id) => COUNTS.find((c) => c.id === id).value;
    expect(CAPTIONS).toHaveLength(n('captions'));
    expect(DESIGNS.filter((d) => d.group === 'scene')).toHaveLength(n('scenes'));
    expect(DESIGNS.filter((d) => d.group === 'transition')).toHaveLength(n('transitions'));
  });

  it('shows 12 caption looks first, all after "Show all", and filters by group', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(12);
    const more = s.querySelector('[data-more] button');
    expect(more.textContent).toBe(`Show all ${CAPTIONS.length} caption looks`);
    more.click();
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(CAPTIONS.length);
    const g = CAPTIONS.find((c) => c.group !== CAPTIONS[0].group).group;
    s.querySelector(`[data-group="${g}"]`).click();
    expect(s.querySelectorAll('article[data-look]')).toHaveLength(CAPTIONS.filter((c) => c.group === g).length);
  });

  it('opens the Scenes and Transitions tabs, and a count tile opens its tab', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    s.querySelector('[data-tab="scene"]').click();
    expect(s.querySelector('[data-panel-title]').textContent).toMatch(/full-screen scenes/);
    s.querySelector('[data-open-tab="transition"]').click();
    expect(s.querySelector('[data-tab="transition"]').getAttribute('aria-selected')).toBe('true');
    expect(s.querySelector('[data-panel-title]').textContent).toMatch(/transitions/);
  });

  it('reveals its heading block (it starts hidden), not only the cards', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.querySelector(':scope > .container > .mmx-reveal').classList.contains('mmx-revealed')).toBe(true);
  });

  it('cleanup() runs without error', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(() => s.cleanup()).not.toThrow();
  });
});
