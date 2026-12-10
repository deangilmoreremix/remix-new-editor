import { describe, it, expect, afterEach, vi } from 'vitest';
import { LandingHeader } from '../common/Header.jsx';

describe('landing header: Outcomes link', () => {
  afterEach(() => { document.body.innerHTML = ''; vi.restoreAllMocks(); });

  it('sits right after Guides and points at the goals section', () => {
    const labels = [...LandingHeader().querySelectorAll('#header__menu_list a')];
    const i = labels.findIndex((a) => a.textContent === 'Guides');
    expect(labels[i + 1].textContent).toBe('Outcomes');
    expect(labels[i + 1].getAttribute('href')).toBe('/#studio-goals');
  });

  it('scrolls to the section on the landing page instead of reloading', () => {
    const section = document.createElement('section');
    section.id = 'studio-goals';
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);
    const link = [...LandingHeader().querySelectorAll('#header__menu_list a')].find((a) => a.textContent === 'Outcomes');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 });
    link.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(section.scrollIntoView).toHaveBeenCalled();
  });
});
