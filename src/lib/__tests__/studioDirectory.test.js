// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

vi.mock('../muapi.js', () => ({ muapi: {} }));

const { STUDIO_DIRECTORY, STUDIO_IDS, SLUG_BY_ROUTE, getStudio } = await import('../studioDirectory.js');
const { NAV_GROUPS, STUDIO_ROUTES } = await import('../studioRoutes.js');
const { getGuideOverview, getGuideFeatures, guideSlugs } = await import('../guideImages.js');

const pub = (p) => join(process.cwd(), 'public', p);
const onDisk = (p) => existsSync(pub(p)) || existsSync(pub(`${p}.png`));

describe('studio directory (the 46)', () => {
  it('has exactly 46 unique studios, every one a known route', () => {
    expect(STUDIO_DIRECTORY).toHaveLength(46);
    expect(STUDIO_IDS).toHaveLength(46);
    expect(new Set(STUDIO_DIRECTORY.map((s) => s.id)).size).toBe(46);
    for (const s of STUDIO_DIRECTORY) expect(STUDIO_ROUTES[s.id], `${s.id} has a route`).toBeTruthy();
  });
  it('contains every side-menu item except Apps, whatever the menu groups are called, plus the studios that are not in the menu', () => {
    const menu = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)).filter((id) => id !== 'apps');
    const ids = STUDIO_DIRECTORY.map((s) => s.id);
    for (const id of menu) expect(ids, `menu item ${id} is a studio`).toContain(id);
    expect(ids).not.toContain('apps');
    for (const id of ['influencer', 'motion-director', 'leadfinder', 'outreach', 'recorder', 'find-my-brand', 'render', 'smartwarmupai', 'media-hub', 'smart-video-studio']) expect(ids).toContain(id);
  });
  it('gives every studio a name, description, link and an image that exists', () => {
    for (const s of STUDIO_DIRECTORY) {
      expect(s.name, s.id).toBeTruthy();
      expect(s.description, `${s.id} description`).toBeTruthy();
      expect(s.href).toBe(`#/${s.id}`);
      expect(s.image, `${s.id} image`).toBeTruthy();
      expect(onDisk(s.image), `${s.id}: ${s.image}`).toBe(true);
      expect(s.fallback === null || onDisk(s.fallback), `${s.id} fallback`).toBe(true);
    }
  });
  it('uses the guide screenshot for the studios that have one, and the thumbnail for the other two', () => {
    const noGuide = STUDIO_DIRECTORY.filter((s) => !s.slug).map((s) => s.id).sort();
    expect(noGuide).toEqual(['smartreports', 'website-builder']);
    for (const s of STUDIO_DIRECTORY.filter((x) => x.slug)) expect(s.image, s.id).toBe(`/guides/${s.slug}/overview.webp`);
    for (const id of noGuide) expect(getStudio(id).image).toBe(getStudio(id).fallback);
  });
  it('matches the screenshots folder: every slug is a folder with an overview, and every feature image exists', () => {
    // A folder that holds only videos (a hover-preview clip, or a tour with its poster and captions) is not a screenshot guide.
    const folders = readdirSync(pub('guides')).filter((f) => !f.startsWith('.') && readdirSync(pub(`guides/${f}`)).some((x) => !x.endsWith('.mp4') && !['poster.webp', 'captions.vtt'].includes(x)));
    expect(folders.sort()).toEqual(guideSlugs().sort());
    for (const slug of guideSlugs()) {
      expect(existsSync(pub(getGuideOverview(slug))), slug).toBe(true);
      for (const p of Object.values(getGuideFeatures(slug))) expect(existsSync(pub(p)), p).toBe(true);
    }
    // every slug in the map is a real guide folder
    for (const slug of Object.values(SLUG_BY_ROUTE)) expect(guideSlugs()).toContain(slug);
  });
});
