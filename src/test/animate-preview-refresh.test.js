// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';

const m = vi.hoisted(() => ({ videoI2V: vi.fn(), generateI2V: vi.fn() }));
vi.mock('../lib/muapi.js', () => ({ muapi: m, MuapiClient: class {} }));

beforeEach(() => {
  localStorage.clear(); vi.clearAllMocks();
  localStorage.setItem('brand_dna_list', JSON.stringify([{ id: 'b1', brandName: 'B' }]));
  localStorage.setItem('brand_photoshoots', JSON.stringify([
    { id: 'p1', brandId: 'b1', category: 'General', styleLabel: 'One', imageUrl: 'https://img/one.png' },
    { id: 'p2', brandId: 'b1', category: 'General', styleLabel: 'Two', imageUrl: 'https://img/two.png' },
  ]));
  const handoff = JSON.stringify({ imageUrl: 'https://img/one.png', sourceType: 'photoshoot', sourceId: 'p1' });
  globalThis.sessionStorage.getItem = vi.fn((k) => (k === 'storyboard_animate_frame' ? handoff : null));
  globalThis.sessionStorage.removeItem = vi.fn();
  window.history.replaceState({}, '', '/?brandId=b1#/animate');
});

describe('Animate source preview', () => {
  it('shows the image that will be animated when another photoshoot is picked', async () => {
    const { AnimatePage } = await import('../components/AnimatePage.js');
    const el = AnimatePage();
    const select = [...el.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'p2'));
    expect(el.querySelector('img[alt="Source image"]').src).toContain('one.png');
    select.value = 'p2';
    select.dispatchEvent(new Event('change'));
    const preview = [...el.querySelectorAll('img[alt="Source image"]')];
    expect(preview).toHaveLength(1);
    expect(preview[0].src).toContain('two.png');
  });
});
