import { describe, it, expect } from 'vitest';
import { LandingHeader } from '../common/Header.jsx';

describe('landing header: Outcomes link', () => {
  it('sits right after Guides and goes to the Outcomes page', () => {
    const links = [...LandingHeader().querySelectorAll('#header__menu_list a')];
    const i = links.findIndex((a) => a.textContent === 'Guides');
    expect(links[i + 1].textContent).toBe('Outcomes');
    expect(links[i + 1].getAttribute('href')).toBe('/outcomes/');
  });
});
