import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SHOWCASE from '../../../data/personalizationShowcase.json';
import { PersonalizationShowcaseSection } from '../sections/PersonalizationShowcaseSection.jsx';

const DIR = path.join(process.cwd(), 'public/personalization-showcase');
beforeEach(() => vi.stubGlobal('matchMedia', () => ({ matches: true })));
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('Personalization showcase section', () => {
  it('has a video and poster file for every film and feature', () => {
    const files = ['films/hero', ...SHOWCASE.groups.flatMap((g) => [`films/${g.key}`, ...g.features.map((f) => `clips/${f.key}`)])];
    const missing = files.flatMap((f) => [`${f}.mp4`, `${f}.webp`]).filter((f) => !fs.existsSync(path.join(DIR, f)));
    expect(missing).toEqual([]);
  });

  it('starts on the hero film with no video downloaded, and plays the feature that is picked', () => {
    const s = PersonalizationShowcaseSection();
    document.body.appendChild(s);
    expect(s.querySelector('video')).toBeNull();
    expect(s.querySelector('[data-ps-name]').textContent).toContain(SHOWCASE.hero.title);

    const group = SHOWCASE.groups[1];
    s.querySelector(`[data-ps-group="${group.key}"]`).click();
    expect(s.querySelectorAll('[data-ps-item]')).toHaveLength(group.features.length + 1);
    s.querySelector('[data-ps-item="1"]').click();
    expect(s.querySelector('video').getAttribute('src')).toContain(`clips/${group.features[0].key}.mp4`);
    expect(s.querySelectorAll('video')).toHaveLength(1);
  });
});
