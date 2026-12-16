// The alerts bell in full-screen studio mode (e.g. the Timeline editor): a mirror of the top bar's bell.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mountStudioFocusBell, focusAnchorFor } from '../components/studio/StudioFocusBell.js';

// A stand-in for the top bar's real bell (src/lib/notificationsBell.js): same label, hidden class and badge child.
function fakeHeader({ signedIn = true, count = 0 } = {}) {
  const header = document.createElement('header');
  const real = document.createElement('button');
  real.className = signedIn ? 'relative' : 'hidden relative';
  const badge = document.createElement('span');
  badge.className = count > 0 ? '' : 'hidden';
  badge.textContent = String(count);
  real.append(badge);
  real.setAttribute('aria-label', count > 0 ? `Video alerts, ${count} unread` : 'Video alerts');
  header.append(real);
  return { header, real, badge };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('mountStudioFocusBell', () => {
  beforeEach(() => { document.body.innerHTML = ''; });

  it('mounts one bell next to the Menu tab and never a second', () => {
    const { header } = fakeHeader();
    const a = mountStudioFocusBell(header);
    expect(a).toBeInstanceOf(HTMLElement);
    expect(document.querySelectorAll('[data-studio-focus-bell]')).toHaveLength(1);
    expect(mountStudioFocusBell(header)).toBeNull();
    expect(document.querySelectorAll('[data-studio-focus-bell]')).toHaveLength(1);
  });

  it('mounts nothing when there is no top bar bell to mirror', () => {
    expect(mountStudioFocusBell(document.createElement('header'))).toBeNull();
    expect(mountStudioFocusBell(null)).toBeNull();
    expect(document.querySelector('[data-studio-focus-bell]')).toBeNull();
  });

  it('is hidden while signed out and shows once the real bell does', async () => {
    const { header, real } = fakeHeader({ signedIn: false });
    const bell = mountStudioFocusBell(header);
    expect(bell.hidden).toBe(true);
    real.classList.remove('hidden');
    await tick();
    expect(bell.hidden).toBe(false);
    real.classList.add('hidden');
    await tick();
    expect(bell.hidden).toBe(true);
  });

  it('mirrors the unread count in its badge and name, and drops it at zero', async () => {
    const { header, real, badge } = fakeHeader({ count: 3 });
    const bell = mountStudioFocusBell(header);
    const mirror = bell.querySelector('.studio-focus-bell__badge');
    expect(mirror.hidden).toBe(false);
    expect(mirror.textContent).toBe('3');
    expect(bell.getAttribute('aria-label')).toBe('Open video alerts, 3 unread');
    badge.textContent = '99+';
    await tick();
    expect(mirror.textContent).toBe('99+');
    badge.className = 'hidden';
    real.setAttribute('aria-label', 'Video alerts');
    await tick();
    expect(mirror.hidden).toBe(true);
    expect(bell.getAttribute('aria-label')).toBe('Open video alerts');
  });

  it('does not reuse the top bar\'s label, so tools that look for "Video alerts" still find one control', () => {
    const { header } = fakeHeader({ count: 2 });
    document.body.append(header);
    mountStudioFocusBell(header);
    expect(document.querySelectorAll('button[aria-label^="Video alerts"]')).toHaveLength(1);
  });

  it('presses the real bell, so the notification center opens exactly as from the top bar', () => {
    const { header, real } = fakeHeader({ count: 1 });
    const onOpen = vi.fn();
    real.addEventListener('click', onOpen);
    mountStudioFocusBell(header).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

describe('bell styles', () => {
  const css = fs.readFileSync(path.resolve(__dirname, '../styles/global.css'), 'utf8');

  // The bell must not move or hide when the Menu tab expands: a bell that slides away can leave the pointer, and one that
  // is hidden drops out of the Tab order.
  it('keeps the bell at one fixed spot clear of the expanded Menu tab', () => {
    const base = css.match(/(?:^|\n)\.studio-focus-bell\s*\{([^}]*)\}/);
    expect(base, 'base .studio-focus-bell rule').toBeTruthy();
    expect(base[1]).toMatch(/left\s*:\s*76px/);
    expect(base[1]).not.toMatch(/transition[^;]*\bleft\b/);
  });

  it('has no sibling rule that moves or hides the bell when the Menu tab is hovered or focused', () => {
    const rules = [...css.matchAll(/([^{}]*\.studio-focus-toggle[^{}]*~\s*\.studio-focus-bell[^{}]*)\{([^}]*)\}/g)];
    expect(rules).toEqual([]);
  });
});

describe('focusAnchorFor (where the center returns focus when it closes)', () => {
  beforeEach(() => { document.body.innerHTML = ''; });
  // jsdom has no layout, so each button states whether it is on screen.
  const shown = (el, on) => { el.checkVisibility = () => on; return el; };

  it('returns the mirror when the top bar bell is hidden (full screen), so focus lands on a button that exists', () => {
    const { header, real } = fakeHeader({ count: 1 });
    const mirror = mountStudioFocusBell(header);
    shown(real, false); shown(mirror, true);
    expect(focusAnchorFor(real)).toBe(mirror);
  });

  it('returns the top bar bell when it is on screen (top bar showing)', () => {
    const { header, real } = fakeHeader({ count: 1 });
    const mirror = mountStudioFocusBell(header);
    shown(real, true); shown(mirror, false);
    expect(focusAnchorFor(real)).toBe(real);
  });

  it('keeps the opener when there is no mirror, or the mirror is hidden (signed out)', () => {
    const { header, real } = fakeHeader({ signedIn: false });
    expect(focusAnchorFor(real)).toBe(real); // no mirror mounted yet
    const mirror = mountStudioFocusBell(header); // hidden while signed out
    shown(real, false); shown(mirror, true);
    expect(focusAnchorFor(real)).toBe(real);
    expect(focusAnchorFor(null)).toBeNull();
  });
});

describe('Header wiring', () => {
  // The focus target must be chosen when the center closes, so Header hands the center a function, not an element.
  it('opens the center with a function that resolves focusAnchorFor at close time', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../components/Header.js'), 'utf8');
    expect(src).toMatch(/onOpen:\s*\(btn\)\s*=>\s*center\.toggle\(\(\)\s*=>\s*focusAnchorFor\(btn\)\)/);
    expect(src).not.toMatch(/center\.toggle\(focusAnchorFor\(btn\)\)/);
  });
});
