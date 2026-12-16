import { describe, it, expect } from 'vitest';
import '../shared/personalization/templates/catalog';
import reels from '../../../data/personalizedReels.json';
import { LOOK_PRESETS } from '../shared/personalization/preview/effects';
import { buildPracticeInput } from './practiceInput.js';
import { STYLE_KINDS, designChoices, IMAGE_STYLE_CHOICES, CAPTION_CHOICES, REEL_RECIPES, styleFromRecipe, WINDOWS } from './reelStyle.js';

const clip = { videoUrl: '/media/demo.mp4', title: 'Demo', width: 1920, height: 1080, duration: 10 };
const state = { inputs: { firstName: 'Dana', company: 'Globex', painPoint: '20% off' }, brand: { accent: '#ff3366', logo: '/logo.png' }, website: 'globex.com' };
const lookup = Object.fromEntries(STYLE_KINDS.map((k) => [k.key, designChoices(k.key)]));

describe('reel style (parity with the before/after reels)', () => {
  it('offers a picker for every reel feature kind', () => {
    for (const k of STYLE_KINDS) expect(designChoices(k.key).length, k.key).toBeGreaterThan(2);
    expect(IMAGE_STYLE_CHOICES).toHaveLength(8);
    expect(CAPTION_CHOICES.length).toBeGreaterThanOrEqual(18);
  });

  it('every sample-business reel in personalizedReels.json has a recipe, and every id it uses is selectable', () => {
    // The 32 sample-business reels are the practice tool's recipes. The "By industry" reels (they carry `niche`, added for the
    // landing page in 9f50510e9) are shown on the landing page only and have no practice recipe.
    const samples = reels.filter((r) => !r.niche);
    expect(samples).toHaveLength(32);
    const missing = [];
    for (const r of samples) if (!REEL_RECIPES.some((x) => x.id === r.id)) missing.push(`no recipe: ${r.id}`);
    for (const rec of REEL_RECIPES) {
      for (const k of STYLE_KINDS) if (!lookup[k.key].some((d) => d.id === rec[k.key])) missing.push(`${rec.id}: ${k.key}=${rec[k.key]}`);
      if (!IMAGE_STYLE_CHOICES.some((d) => d.id === rec.image)) missing.push(`${rec.id}: image=${rec.image}`);
      if (!CAPTION_CHOICES.some((d) => d.id === rec.captions)) missing.push(`${rec.id}: captions=${rec.captions}`);
      if (!LOOK_PRESETS.some((d) => d.id === rec.look)) missing.push(`${rec.id}: look=${rec.look}`);
    }
    expect(missing).toEqual([]);
  });

  it('builds a reel on a demo clip: timed designs, photo style, captions, end card', () => {
    const { style } = styleFromRecipe(REEL_RECIPES[0]);
    const input = buildPracticeInput(clip, state, { style, photoUrl: '/photo.jpg' });
    const s = input.settings;
    const designs = s.layers.filter((l) => l.kind === 'design');
    expect(designs.length).toBeGreaterThanOrEqual(5);
    const L = s.durationInFrames;
    const logoWin = designs.find((l) => l.designId === style.logo);
    expect(logoWin.startFrame).toBe(Math.round(WINDOWS.logo[0] * L));
    expect(s.layers.some((l) => l.kind === 'productImage' && l.imageStyle)).toBe(true);
    expect(s.captions?.enabled).toBe(true);
    expect(s.showEndCard).toBe(true);
  });

  it('leaves the settings untouched with no style', () => {
    const a = buildPracticeInput(clip, state, {});
    const b = buildPracticeInput(clip, state, { style: {} });
    expect(b.settings.layers.length).toBe(a.settings.layers.length);
  });
});
