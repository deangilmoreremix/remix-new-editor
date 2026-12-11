// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../lib/muapi.js', () => ({ muapi: {} }));
vi.mock('../../lib/router.js', () => ({ navigate: vi.fn() }));
const { navigate } = await import('../../lib/router.js');
const { AppsHub } = await import('../AppsHub.js');

const all = (s, r = document) => [...r.querySelectorAll(s)];
const key = 'smartvideo-app-onboarding-v1:guest';
const mount = (answers) => {
  localStorage.clear(); document.body.innerHTML = '';
  if (answers) localStorage.setItem(key, JSON.stringify(answers));
  document.body.appendChild(AppsHub());
};

describe('Apps page: Your studios row and stars', () => {
  beforeEach(() => { navigate.mockClear(); });

  it('guests with no answers see no row, and the app sections are as before', () => {
    mount(null);
    expect(document.querySelector('[data-your-studios]')).toBeNull();
    expect(all('[data-app-section]').length).toBeGreaterThan(3);
  });

  it('shows favorites first (primary first), then recommendations, capped at 8, and the row is not a searchable app section', () => {
    mount({ step: 6, videoTypes: ['talking'], tools: ['image', 'avatar'], primaryTool: 'avatar' });
    const ids = all('[data-reco-card]').map((c) => c.getAttribute('data-reco-card'));
    expect(ids.slice(0, 2)).toEqual(['avatar', 'image']);
    expect(ids).toContain('lipsync'); // recommended for "talking"
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeLessThanOrEqual(8);
    const row = document.querySelector('[data-your-studios]');
    expect(row.hasAttribute('data-app-section')).toBe(false);
    expect(row.querySelector('[data-searchable]')).toBeNull();
  });

  it('a star toggles the favorite, does not open the studio, and the row follows', () => {
    mount({ step: 6, tools: ['image'], primaryTool: 'image' });
    const star = () => document.querySelector('[data-app-section] [data-studio="video"] [data-fav-toggle]');
    expect(star().getAttribute('aria-pressed')).toBe('false');
    star().click();
    expect(navigate).not.toHaveBeenCalled();
    expect(star().getAttribute('aria-pressed')).toBe('true');
    expect(all('[data-reco-card]').map((c) => c.getAttribute('data-reco-card'))).toEqual(['image', 'video']);
    document.querySelector('[data-app-section] [data-studio="image"] [data-fav-toggle]').click();
    expect(all('[data-reco-card]').map((c) => c.getAttribute('data-reco-card'))).toEqual(['video']);
  });

  it('a first star creates the row for a guest, and the row hides while searching', () => {
    mount(null);
    document.querySelector('[data-app-section] [data-studio="avatar"] [data-fav-toggle]').click();
    const row = document.querySelector('[data-your-studios]');
    expect(row).not.toBeNull();
    const input = document.querySelector('input[placeholder="Search apps..."]');
    input.value = 'lip'; input.dispatchEvent(new Event('input'));
    expect(row.style.display).toBe('none');
    input.value = ''; input.dispatchEvent(new Event('input'));
    expect(row.style.display).toBe('');
  });

  it('only studios the onboarding knows get a star', () => {
    mount(null);
    expect(document.querySelector('[data-app-section] [data-studio="image"] [data-fav-toggle]')).not.toBeNull();
  });
});
