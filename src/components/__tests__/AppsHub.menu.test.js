// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
vi.mock('../../lib/muapi.js', () => ({ muapi: {} }));
vi.mock('../../lib/router.js', () => ({ navigate: vi.fn() }));
const { NAV_GROUPS } = await import('../../lib/studioRoutes.js');
const { studioCards } = await import('../AppsHub.js');
// AppsHub drops any side-menu entry that has no card without saying so, so a studio added to the menu must also get a card.
describe('Apps page covers the side menu', () => {
  it('every side-menu item has an Apps card', () => {
    const cards = new Set(studioCards().map((c) => c.id));
    const missing = [];
    for (const g of NAV_GROUPS.slice(1)) for (const it of g.items) if (!cards.has(it.id)) missing.push(`${g.title}: ${it.id}`);
    expect(missing).toEqual([]);
    for (const id of ['smartwarmupai', 'smartreports', 'agentsdr', 'smartsales']) expect(cards.has(id)).toBe(true);
  });
});
