import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { hidesStudioHeader, NAV_GROUPS } from '../lib/studioRoutes.js';

describe('full-screen studios', () => {
  it('hides the header inside every working studio', () => {
    for (const id of ['image', 'video', 'cinema', 'director', 'timeline', 'outreach', 'audio', 'brand', 'smart-video-studio', 'viral', 'workbench']) {
      expect(hidesStudioHeader(id), id).toBe(true);
    }
  });

  it('hides it on routes that belong to a studio (aliases and template pages)', () => {
    for (const id of ['text-to-video', 'find-my-brand', 'leadfinder', 'photo-studio', 'template/abc', 'zackd-studio']) {
      expect(hidesStudioHeader(id), id).toBe(true);
    }
  });

  it('keeps the header on Library, Academy and the browse pages', () => {
    for (const id of ['library', 'content-library', 'academy', 'academy/step-1', 'apps', 'explore', 'templates', 'render']) {
      expect(hidesStudioHeader(id), id).toBe(false);
    }
  });

  it('keeps the header on pages that are not in the menu (home, marketing)', () => {
    for (const id of ['', 'landing', 'pricing']) expect(hidesStudioHeader(id), id).toBe(false);
  });

  it('every menu entry other than the browse pages is a full-screen studio', () => {
    const keep = new Set(['explore', 'apps', 'templates', 'academy', 'library', 'content-library']);
    const studios = NAV_GROUPS.flatMap((g) => g.items).filter((it) => !keep.has(it.id));
    expect(studios.length).toBeGreaterThan(20);
    for (const it of studios) expect(hidesStudioHeader(it.id), it.id).toBe(true);
  });

  it('the stylesheet collapses the banner only under the flag', () => {
    const css = fs.readFileSync('src/styles/global.css', 'utf-8');
    expect(css).toMatch(/\[data-fullscreen-studio\] \.studio-header \{/);
    expect(css).not.toMatch(/^\.studio-header \{[^}]*clip/m);
  });
});
