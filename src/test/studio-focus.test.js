import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isFocusRoute, NAV_GROUPS } from '../lib/studioRoutes.js';
import { applyStudioFocus, setFullScreenPreference, readFullScreenPreference, resetFullScreenMemory } from '../lib/studioFocus.js';

const HUBS = ['explore', 'apps', 'academy', 'templates', 'library', 'content-library'];

describe('isFocusRoute', () => {
  it('is true for every working studio in the menu', () => {
    const studios = NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)).filter((id) => !HUBS.includes(id));
    expect(studios.length).toBeGreaterThan(10);
    expect(studios.filter((id) => !isFocusRoute(id))).toEqual([]);
  });
  it('keeps the banner and chrome on hubs, Library and Content', () => {
    for (const id of [...HUBS, 'guide', 'academy/track/x', 'guide/x']) expect(isFocusRoute(id), id).toBe(false);
  });
  it('follows nested routes and aliases to their studio', () => {
    expect(isFocusRoute('smartwarmupai/inbox')).toBe(true);
    expect(isFocusRoute('text-to-image')).toBe(true);
    expect(isFocusRoute('render')).toBe(false); // part of Library
    expect(isFocusRoute('motion-director/workbench')).toBe(true);
    expect(isFocusRoute('timeline-classic')).toBe(true);
    expect(isFocusRoute('nope')).toBe(false);
    expect(isFocusRoute(null)).toBe(false);
  });
});

describe('applyStudioFocus', () => {
  const html = document.documentElement;
  beforeEach(() => { localStorage.clear(); resetFullScreenMemory(); delete html.dataset.studioFocus; delete html.dataset.studioChrome; });

  it('turns the flag on in a studio and off on a hub or a failed page', () => {
    applyStudioFocus('image');
    expect(html.dataset.studioFocus).toBe('on');
    applyStudioFocus('image'); // studio to studio keeps it on
    expect(html.dataset.studioFocus).toBe('on');
    applyStudioFocus('library');
    expect(html.dataset.studioFocus).toBeUndefined();
    applyStudioFocus('video');
    applyStudioFocus(null);
    expect(html.dataset.studioFocus).toBeUndefined();
  });
  it('keeps the choice in memory when storage throws', () => {
    const spy = vi.spyOn(window.Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    setFullScreenPreference(false);
    expect(readFullScreenPreference()).toBe(false);
    setFullScreenPreference(true);
    expect(readFullScreenPreference()).toBe(true);
    spy.mockRestore();
  });
  it('is full screen by default and remembers when the user brings the chrome back', () => {
    expect(readFullScreenPreference()).toBe(true);
    setFullScreenPreference(false);
    expect(html.dataset.studioChrome).toBe('shown');
    applyStudioFocus('image');
    expect(html.dataset.studioChrome).toBe('shown');
    setFullScreenPreference(true);
    expect(html.dataset.studioChrome).toBeUndefined();
  });
});
