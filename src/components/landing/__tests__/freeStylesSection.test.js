import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { FreeStylesSection } from '../sections/FreeStylesSection.jsx';
import COUNTS from '../../../data/freeStyleCounts.json';
import CAPTIONS from '../../../data/captionLooks.json';
import DESIGNS from '../../../data/designLooks.json';
import DESIGN_CLIPS from '../../../data/designClips.json';
import STYLE_CLIPS from '../../../data/styleClips.json';
import SOUNDS from '../../../data/soundClips.json';
import LIBRARY from '../../../data/libraryDesigns.json';
import TAXONOMY from '../../../data/libraryTaxonomy.json';
import { untrackedPublicFiles } from './landingAssetsTracked.js';

afterEach(() => { document.body.innerHTML = ''; });

describe('Made free in your browser landing section', () => {
  it('has every caption, scene and transition clip and poster in public/', () => {
    for (const l of [...CAPTIONS, ...DESIGNS, ...DESIGN_CLIPS, ...STYLE_CLIPS]) {
      expect(fs.existsSync(path.join(process.cwd(), 'public', l.video)), l.video).toBe(true);
      expect(fs.existsSync(path.join(process.cwd(), 'public', l.poster)), l.poster).toBe(true);
    }
    for (const sound of SOUNDS) expect(fs.existsSync(path.join(process.cwd(), 'public', sound.audio)), sound.audio).toBe(true);
    for (const l of LIBRARY) for (const f of [l.poster, l.video].filter(Boolean)) expect(fs.existsSync(path.join(process.cwd(), 'public', f)), f).toBe(true);
  });

  it('every caption, scene and transition clip and poster is tracked by git', () => {
    const missing = untrackedPublicFiles([...CAPTIONS, ...DESIGNS, ...DESIGN_CLIPS, ...STYLE_CLIPS].flatMap((l) => [l.video, l.poster]).concat(LIBRARY.flatMap((l) => [l.poster, l.video].filter(Boolean))));
    if (missing) expect(missing).toEqual([]);
  });

  it('keeps the personalize rail off every style preview (they are not template demos)', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const frames = s.querySelectorAll('article[data-look] .mmx-frame');
    expect(frames.length).toBeGreaterThan(0);
    for (const f of frames) expect(f.hasAttribute('data-no-personalize')).toBe(true);
  });

  it('shows the heading, copy and one tile per count', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.id).toBe('free-styles');
    expect(s.querySelector('h2').textContent).toBe('Endless ways to make one video yours.');
    expect(s.textContent).toMatch(/no sign-up, no upload to a server and no render credits/);
    expect(s.querySelectorAll('ul[aria-label="What you can mix"] > li')).toHaveLength(COUNTS.length);
    expect(s.textContent).toMatch(/689\s*Animated designs/);
    expect(s.textContent).toMatch(/159\s*Full-screen scenes/);
    expect(s.textContent).toMatch(/32\s*Caption looks/);
  });

  it('count tiles match the clips in the galleries', () => {
    const n = (id) => COUNTS.find((c) => c.id === id).value;
    expect(CAPTIONS).toHaveLength(n('captions'));
    expect(DESIGNS.filter((d) => d.group === 'scene').length + LIBRARY.filter((d) => d.group === 'scene').length).toBe(n('scenes'));
    expect(DESIGNS.filter((d) => d.group === 'transition').length + LIBRARY.filter((d) => d.group === 'transition').length).toBe(n('transitions'));
    expect(DESIGN_CLIPS.filter((d) => d.category === 'animated-headline').length + LIBRARY.filter((d) => d.group === 'animated-headline').length).toBe(n('headlines'));
    expect(DESIGN_CLIPS.filter((d) => d.category === 'logo-reveal').length + LIBRARY.filter((d) => d.group === 'logo-reveal').length).toBe(n('logos'));
    expect(DESIGN_CLIPS.length + DESIGNS.length + LIBRARY.length).toBe(n('designs'));
    expect(STYLE_CLIPS.filter((c) => c.group === 'looks')).toHaveLength(n('looks'));
    expect(STYLE_CLIPS.filter((c) => c.group === 'photo')).toHaveLength(n('imageStyles'));
    expect(STYLE_CLIPS.filter((c) => c.group === 'layout')).toHaveLength(n('layouts'));
    expect(STYLE_CLIPS.filter((c) => c.group === 'shape')).toHaveLength(n('shapes'));
  });

  it('every count tile is a button that opens a gallery with something in it', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const tiles = [...s.querySelectorAll('ul[aria-label="What you can mix"] > li')];
    expect(tiles).toHaveLength(COUNTS.length);
    for (const li of tiles) {
      const button = li.querySelector('button[data-open-tab]');
      expect(button, li.textContent).not.toBeNull();
      button.click();
      const group = button.getAttribute('data-open-group');
      const cards = s.querySelectorAll('article[data-look]');
      expect(cards.length, li.textContent).toBeGreaterThan(0);
      expect(s.querySelector(`[data-tab="${button.getAttribute('data-open-tab')}"]`).getAttribute('aria-selected')).toBe('true');
      if (group) expect(s.querySelector(`[data-group="${group}"]`).getAttribute('aria-pressed')).toBe('true');
    }
  });

  it('the headline and logo tiles open their own pill, modal designs and library ones together', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const n = (id) => COUNTS.find((c) => c.id === id).value;
    const cards = () => s.querySelectorAll('article[data-look]');
    const tab = (id) => s.querySelector(`[data-tab="${id}"]`);
    s.querySelector('[data-open-tab="headlines"]').click();
    expect(tab('headlines').getAttribute('aria-selected')).toBe('true');
    expect(tab('headlines').textContent).toContain(`(${n('headlines')})`);
    expect(cards()).toHaveLength(12); // a big group starts short
    s.querySelector('[data-more] button').click();
    expect(cards()).toHaveLength(n('headlines'));
    s.querySelector('[data-open-tab="logos"]').click();
    expect(tab('logos').getAttribute('aria-selected')).toBe('true');
    s.querySelector('[data-more] button').click();
    expect(cards()).toHaveLength(n('logos'));
  });

  it('keeps the landing page personalization layer off every gallery card, on every tab', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const tiles = [...s.querySelectorAll('ul[aria-label="What you can mix"] button[data-open-tab]')];
    for (const tile of tiles) {
      tile.click();
      const cards = s.querySelectorAll('article[data-look]');
      for (const card of cards) expect(card.hasAttribute('data-no-personalize'), tile.textContent).toBe(true);
    }
  });

  it('tells visitors what to click: every tile carries a cue, and none is lit until one is opened', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    expect(s.textContent).toContain('Tap a square to see everything inside.');
    const tiles = [...s.querySelectorAll('ul[aria-label="What you can mix"] button[data-open-tab]')];
    expect(tiles).toHaveLength(COUNTS.length);
    for (const b of tiles) expect(b.querySelector('[data-tile-cue]')?.textContent, b.textContent).toContain('See what');
    const lit = () => tiles.filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(lit()).toHaveLength(0); // Captions is showing, but nothing is outlined until the visitor clicks
    tiles[3].click();
    expect(lit()).toEqual([tiles[3]]);
  });

  it('the tile of the open pill lights up, and only that tile', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const pressed = () => [...s.querySelectorAll('ul[aria-label="What you can mix"] button[aria-pressed="true"]')].map((b) => b.getAttribute('data-open-tab'));
    s.querySelector('[data-open-tab="looks"]').click();
    expect(pressed()).toEqual(['looks']);
    s.querySelector('[data-tab="logos"]').click(); // clicking the pill lights its tile too
    expect(pressed()).toEqual(['logos']);
    s.querySelector('[data-tab="sounds"]').click(); // no tile for sound effects
    expect(pressed()).toEqual([]);
  });

  it('every library animation is listed under a group the gallery has, with a poster', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    s.querySelector('[data-tab="designs"]').click();
    const pills = new Set([...s.querySelectorAll('[data-group]')].map((b) => b.getAttribute('data-group')));
    for (const l of LIBRARY) {
      expect(pills.has(l.group) || ['scene', 'transition'].includes(l.group), `${l.id} group ${l.group}`).toBe(true);
      expect(l.poster, l.id).toMatch(/^\//);
      expect(['overlay', 'standalone'], l.id).toContain(l.mode);
      expect(TAXONOMY[l.id], `${l.id} has a taxonomy entry`).toBeTruthy();
    }
  });

  it('the Lower thirds filter shows the modal designs and more than ten from the library', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    s.querySelector('[data-tab="designs"]').click();
    s.querySelector('[data-group="lower-third"]').click();
    const cards = [...s.querySelectorAll('article[data-look]')];
    const modal = DESIGN_CLIPS.filter((d) => d.category === 'lower-third');
    const library = LIBRARY.filter((l) => l.group === 'lower-third');
    expect(library.length).toBeGreaterThan(10);
    expect(cards).toHaveLength(modal.length + library.length);
    const fromLibrary = cards.filter((c) => c.querySelector('p.text-cyan-300'));
    expect(fromLibrary).toHaveLength(library.length);
    expect(fromLibrary.every((c) => c.querySelector('img'))).toBe(true);
    expect(fromLibrary[0].querySelector('p.text-cyan-300').textContent).toBe('Lower thirds');
    expect(cards.map((c) => c.textContent).join(' ')).not.toMatch(/HyperFrames|Remotion|Motion graphics|Timeline Editor/);
  });

  it('sound effects play and stop from their card', () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const played = [];
    globalThis.Audio = class { constructor(src) { this.src = src; } addEventListener() {} removeEventListener() {} play() { played.push(this.src); return Promise.resolve(); } pause() {} };
    s.querySelector('[data-tab="sounds"]').click();
    const first = s.querySelector('article[data-look] button');
    first.click();
    expect(played).toHaveLength(1);
    expect(first.textContent).toBe('Stop');
    first.click();
    expect(first.textContent).toBe('Play');
  });

  it('switching sound keeps the new one playing when the old one\'s play() rejects late, and a group change stops the sound', async () => {
    const s = FreeStylesSection();
    document.body.appendChild(s);
    const audios = [];
    let rejectFirst;
    globalThis.Audio = class {
      constructor(src) { this.src = src; this.paused = false; audios.push(this); }
      addEventListener() {}
      removeEventListener() {}
      pause() { this.paused = true; }
      play() { return audios.length === 1 ? new Promise((_, reject) => { rejectFirst = reject; }) : Promise.resolve(); }
    };
    s.querySelector('[data-tab="sounds"]').click();
    const [a, b] = [...s.querySelectorAll('article[data-look] button')];
    a.click();
    b.click(); // pauses the first sound, whose pending play() now rejects
    rejectFirst(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
    await Promise.resolve(); await Promise.resolve();
    expect(b.textContent).toBe('Stop');
    expect(audios[1].paused).toBe(false);
    const group = [...s.querySelectorAll('[data-group]')].find((g) => g.getAttribute('data-group') !== 'all');
    group.click();
    expect(audios[1].paused).toBe(true);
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

describe('style clips are not duplicates', () => {
  it('every photo-style clip is a different video, so each card shows its own style', () => {
    const photo = STYLE_CLIPS.filter((c) => c.id.startsWith('photo-'));
    expect(photo.length).toBeGreaterThan(1);
    const seen = new Map();
    for (const c of photo) {
      const hash = crypto.createHash('sha256').update(fs.readFileSync(path.join(process.cwd(), 'public', c.video))).digest('hex');
      expect(seen.has(hash), `${c.id} plays the same clip as ${seen.get(hash)}`).toBe(false);
      seen.set(hash, c.id);
    }
  });
});
