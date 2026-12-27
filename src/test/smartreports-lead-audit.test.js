// @vitest-environment jsdom
// Task 07: a Lead Finder row with a website gets "Audit website", which opens SmartReports with the business filled in (website, name, place).
// It starts nothing, and a lead with no usable website gets no button.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/studioChrome.js', () => ({ mountStudioChrome: vi.fn() }));
vi.mock('../lib/routeUrl.js', () => ({ goTo: vi.fn() }));
vi.mock('../features/personalization/lib/apiAuth.ts', () => ({ installPersonalizationApiAuth: vi.fn() }));
import { goTo } from '../lib/routeUrl.js';

const flush = async (n = 5) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
beforeEach(() => { localStorage.clear(); goTo.mockReset(); });
afterEach(() => { vi.unstubAllGlobals(); document.body.innerHTML = ''; });

const render = async (leads) => {
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ leads }) })));
  const { LeadFinderStudio } = await import('../components/LeadFinderStudio.js');
  const page = LeadFinderStudio(); document.body.appendChild(page); await flush(); return page;
};

describe('Lead Finder -> SmartReports', () => {
  it('opens the audit with the business filled in, once, from one button per lead with a website', async () => {
    const page = await render([
      { id: 'a', stage: 'New', location: 'Austin, TX', business: { name: 'Acme Plumbing', website: 'https://acme.example/', city: 'Austin', region: 'TX' } },
      { id: 'b', stage: 'New', business: { name: 'No Site Co' } },
      { id: 'c', stage: 'New', business: { name: 'Odd Co', website: 'ftp://odd.example/' } },
    ]);
    const buttons = page.querySelectorAll('[data-audit-website]');
    expect(buttons).toHaveLength(1);
    expect(buttons[0].textContent).toBe('Audit website');
    buttons[0].click();
    expect(goTo).toHaveBeenCalledTimes(1);
    expect(goTo).toHaveBeenCalledWith('smartreports', { website: 'https://acme.example/', name: 'Acme Plumbing', place: 'Austin, TX' });
  });
});
