// The alerts bell in full-screen studio mode (e.g. the Timeline editor): a mirror of the top bar's bell.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { mountStudioFocusBell } from '../components/studio/StudioFocusBell.js';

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

  // visibility:hidden / display:none drop an element from the Tab order, so Tab from the Menu tab would skip the bell.
  it('never hides the bell while the Menu tab is hovered or focused (it must stay in the Tab order)', () => {
    const rules = [...css.matchAll(/([^{}]*\.studio-focus-toggle[^{}]*~\s*\.studio-focus-bell[^{}]*)\{([^}]*)\}/g)];
    expect(rules.length).toBeGreaterThan(0); // the overlap rule exists
    for (const [, selector, body] of rules) {
      expect(body, selector.trim()).not.toMatch(/visibility\s*:|display\s*:|opacity\s*:\s*0\b|pointer-events\s*:\s*none/);
      expect(body, selector.trim()).toMatch(/left\s*:/); // it moves aside instead
    }
  });
});
