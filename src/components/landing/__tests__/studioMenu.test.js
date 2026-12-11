import { describe, it, expect } from 'vitest';
import { NAV_GROUPS } from '../../../lib/studioRoutes.js';
import { STUDIO_MENU_ITEMS, menuItemIds } from '../common/studioMenu.js';
import { LandingHeader } from '../common/Header.jsx';

describe('landing header: All studios menu', () => {
  const ids = menuItemIds();
  const navIds = new Set(NAV_GROUPS.flatMap((g) => g.items.map((i) => i.id)));

  it('lists only real studios, each once, each with a name and a description', () => {
    expect(new Set(ids).size).toBe(ids.length);
    ids.forEach((id) => {
      expect(navIds.has(id), id).toBe(true);
      expect(STUDIO_MENU_ITEMS[id]?.[0], id).toBeTruthy();
      expect(STUDIO_MENU_ITEMS[id]?.[1], id).toBeTruthy();
    });
  });

  it('opens and closes with the button, Escape and an outside click', () => {
    const header = LandingHeader();
    document.body.appendChild(header);
    const menu = header.querySelector('[data-testid="studio-menu"]');
    const button = menu.querySelector('button');
    const panel = menu.querySelector('[role="region"]');
    expect(panel.classList.contains('hidden')).toBe(true);
    button.click();
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(panel.classList.contains('hidden')).toBe(false);
    expect(panel.querySelectorAll('a[data-studio]').length).toBe(ids.length);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.classList.contains('hidden')).toBe(true);
    button.click();
    document.body.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(panel.classList.contains('hidden')).toBe(true);
    header.remove();
  });

  it('sits first in the main menu, before Guides', () => {
    const list = LandingHeader().querySelector('#header__menu_list');
    expect(list.firstElementChild.getAttribute('data-testid')).toBe('studio-menu');
  });
});
