import { describe, it, expect, vi } from 'vitest';
import { NAV_GROUPS } from '../../../lib/studioRoutes.js';
import { STUDIO_MENU_ITEMS, menuItemIds, buildStudioMenu } from '../common/studioMenu.js';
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

  it('lists every studio in the side menu, so none is missing from the dropdown', () => {
    const inMenu = new Set(menuItemIds());
    const missing = NAV_GROUPS.slice(1).flatMap((g) => g.items.map((i) => i.id)).filter((id) => !inMenu.has(id));
    expect(missing).toEqual([]);
  });

  it('lists the outreach and sales studios together, with the add-ons tagged', () => {
    for (const id of ['smartwarmupai', 'smartreports', 'agentsdr', 'smartsales']) expect(ids, id).toContain(id);
    // the paid add-ons carry the tag; SmartWarmupAI is one of them
    ['outreach', 'smartwarmupai', 'agentsdr', 'viral'].forEach((id) => expect(STUDIO_MENU_ITEMS[id][2], id).toBe('Upgrade'));
    const header = LandingHeader();
    document.body.appendChild(header);
    const row = (id) => header.querySelector(`a[data-studio="${id}"]`);
    expect(row('smartsales')).toBeTruthy();
    expect(row('smartwarmupai').textContent).toMatch(/Upgrade/);
    header.remove();
  });

  it('tags the bonus studios', () => {
    ['smartsales', 'smartreports', 'smartchat', 'media-hub', 'smart-video-studio']
      .forEach((id) => expect(STUDIO_MENU_ITEMS[id][2], id).toBe('Bonus'));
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

describe('All studios menu: links go to the demo videos', () => {
  it('every link is /#studio-demos-<guide slug> when that studio has a watchable demo, and its own route otherwise', async () => {
    const { guideSlugFor } = await import('../guideLinks.js');
    const { hasWatchableDemo } = await import('../common/demoPlayer.js');
    const menu = LandingHeader().querySelector('[data-testid="studio-menu"]');
    const links = [...menu.querySelectorAll('a[data-studio]')];
    expect(links.length).toBe(menuItemIds().length);
    links.forEach((a) => {
      const id = a.getAttribute('data-studio');
      const slug = guideSlugFor(id);
      // A studio with a watchable demo links to it; one without (none yet, or only a broken video) links to the studio itself, never to a demo that is not there.
      if (slug && hasWatchableDemo(slug)) expect(a.getAttribute('href')).toBe(`/#studio-demos-${slug}`);
      else expect(a.getAttribute('href'), id).toBe(`/${id}`);
    });
  });

  it('on the landing page a click picks that studio in the demos section', async () => {
    const { StudioDemosSection } = await import('../sections/StudioDemosSection.jsx');
    const header = LandingHeader();
    const section = StudioDemosSection();
    document.body.append(header, section);
    const link = header.querySelector('a[data-studio="cinema"]');
    link.click();
    expect(window.location.hash).toBe('#studio-demos-cinema-studio');
    expect(section.querySelector('[data-demo-name]').textContent).toMatch(/^Cinema Studio/);
    section.cleanup();
    header.remove();
    section.remove();
  });

  it('a section built with the hash already set opens that studio', async () => {
    window.location.hash = '#studio-demos-lip-sync-studio';
    const { StudioDemosSection } = await import('../sections/StudioDemosSection.jsx');
    const section = StudioDemosSection();
    expect(section.querySelector('[data-demo-name]').textContent).toMatch(/^Lip Sync/);
    section.cleanup();
    window.location.hash = '';
  });
});

describe('All studios menu: modified clicks', () => {
  // Website Builder has no watchable demo, so its link is the studio's own route (the fallback branch).
  const fallbackLink = async () => {
    const { guideSlugFor } = await import('../guideLinks.js');
    const { hasWatchableDemo } = await import('../common/demoPlayer.js');
    const navigate = vi.fn();
    const menu = buildStudioMenu({ navigate });
    const link = [...menu.querySelectorAll('a[data-studio]')].find((a) => {
      const slug = guideSlugFor(a.getAttribute('data-studio'));
      return !(slug && hasWatchableDemo(slug));
    });
    return { link, navigate };
  };
  const click = (link, init) => {
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, ...init });
    link.dispatchEvent(ev);
    return ev;
  };

  it('a plain click on a studio without a demo navigates inside the app', async () => {
    const { link, navigate } = await fallbackLink();
    expect(link).toBeTruthy();
    const ev = click(link, {});
    expect(ev.defaultPrevented).toBe(true);
    expect(navigate).toHaveBeenCalledWith(link.getAttribute('data-studio'));
  });

  it('Ctrl, Cmd, Shift and middle clicks keep the browser new-tab behaviour', async () => {
    const { link, navigate } = await fallbackLink();
    for (const init of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { button: 1 }]) {
      const ev = click(link, init);
      expect(ev.defaultPrevented, JSON.stringify(init)).toBe(false);
    }
    expect(navigate).not.toHaveBeenCalled();
  });
});
