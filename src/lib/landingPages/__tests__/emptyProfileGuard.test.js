// @vitest-environment jsdom
// D4: creating a page from an empty profile warns first, and the title falls back to the website host.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { isEmptyProfile, pageTitleFor, approvedFactCount } from '../discovery/emptyProfile.js';
import { openWebsitePageModal } from '../discovery/websitePageModal.js';
import { beamToVideoPages } from '../../../shared/profileBridge/profileBridge';
import { approveProfile } from '../enhance/businessProfile.js';

const empty = () => { const p = beamToVideoPages({ name: 'Acme Dental' }, { website: 'https://www.acme.example', savedAt: '2026-12-01T00:00:00.000Z' }); return { ...p, business: { ...p.business, name: null } }; };

function openWith(profile, create) {
  const listeners = [];
  const controller = { cancel() {}, destroy() {}, update() {}, forget() {}, isBusy: () => false, start: async () => {}, retry: async () => {}, resume: async () => {},
    getState: () => ({ phase: 'completed', profile }), subscribe(fn) { listeners.push(fn); fn({ phase: 'completed', profile }); return () => {}; } };
  const onCreated = vi.fn();
  const m = openWebsitePageModal({ controller, create, getClient: async () => ({}), onCreated, doc: document });
  const video = m.el.querySelector('input[aria-label="Video link"]'); video.value = 'https://cdn.example/v.mp4';
  const make = [...m.el.querySelectorAll('button')].find((b) => /^Create/.test(b.textContent));
  return { m, make, onCreated };
}

describe('empty profile guard (D4)', () => {
  beforeEach(() => { document.body.replaceChildren(); });

  it('pure helpers', () => {
    expect(isEmptyProfile(empty())).toBe(true);
    expect(pageTitleFor(empty(), '')).toBe('acme.example');
    expect(pageTitleFor(null, 'https://shop.example/x')).toBe('shop.example');
    expect(pageTitleFor(null, '')).toBe('New page');
    const named = approveProfile({ ...empty(), business: { name: { value: 'Acme Dental' } } }, ['business.name']);
    expect(approvedFactCount(named)).toBeGreaterThan(0);
    expect(pageTitleFor(named)).toBe('Acme Dental');
  });

  it('warns on the first press and creates (titled by host) on the second', async () => {
    const create = vi.fn(async (_c, args) => ({ id: 'p1', ...args }));
    const { m, make, onCreated } = openWith(empty(), create);
    make.click();
    await Promise.resolve();
    expect(create).not.toHaveBeenCalled();
    expect(m.el.textContent).toMatch(/Nothing is approved yet/);
    expect(make.textContent).toBe('Create it anyway');
    make.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][1].title).toBe('acme.example');
    expect(onCreated).toHaveBeenCalled();
  });
});
