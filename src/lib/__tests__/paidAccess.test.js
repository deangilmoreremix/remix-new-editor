// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
vi.mock('@clerk/react', () => ({ useAuth: () => ({}), useUser: () => ({}) }));
import { hasPaidAccess, setEntitlement, requireEntitlement, waitForClerkLoaded, PAID_FEATURE } from '../clerkEntitlements.js';
import UpgradePrompt from '../../components/UpgradePrompt.js';

const clerkWith = ({ user = { id: 'u1', publicMetadata: {} }, plan = false, mount = true } = {}) => ({
  user,
  session: { checkAuthorization: vi.fn(({ feature }) => plan && feature === PAID_FEATURE), reload: vi.fn(async () => {}) },
  ...(mount ? { mountPricingTable: vi.fn(), unmountPricingTable: vi.fn() } : {}),
  openSignIn: vi.fn(),
});

describe('SmartVideo full access', () => {
  beforeEach(() => { setEntitlement({ hasFullAccess: false }); document.body.innerHTML = ''; });

  it('the paid plan or legacy access; nobody signed out', () => {
    expect(hasPaidAccess(clerkWith({ plan: true }))).toBe(true);
    expect(hasPaidAccess(clerkWith({ plan: false }))).toBe(false);
    expect(hasPaidAccess(clerkWith({ user: { id: 'u1', publicMetadata: { legacy_access: true } } }))).toBe(true);
    expect(hasPaidAccess({ user: null })).toBe(false);
    expect(hasPaidAccess(undefined)).toBe(false);
  });

  it('once Clerk is loaded, the cached value set from the console does not unlock anything', async () => {
    setEntitlement({ hasFullAccess: true });
    expect(hasPaidAccess(clerkWith({ plan: false }))).toBe(false);
    const throws = clerkWith();
    throws.session.checkAuthorization = () => { throw new Error('offline'); };
    expect(hasPaidAccess(throws)).toBe(false);
    window.Clerk = { ...clerkWith({ plan: false }), loaded: true };
    try {
      expect(await requireEntitlement()).toBe(false);
      document.querySelector('[aria-label="Close"]')?.click();
      window.Clerk = { ...clerkWith({ plan: true }), loaded: true };
      expect(await requireEntitlement()).toBe(true);
    } finally { delete window.Clerk; }
  });

  it('the upgrade screen shows Clerk’s pricing table and checks again on close (a purchase unlocks)', async () => {
    const clerk = clerkWith({ plan: false });
    const done = UpgradePrompt({ feature: 'Video Outreach', clerk });
    expect(document.body.textContent).toContain('Unlock SmartVideo full access');
    expect(document.body.textContent).toContain('Video Outreach');
    const host = document.querySelector('[data-upgrade-pricing]');
    expect(clerk.mountPricingTable).toHaveBeenCalledWith(host, expect.any(Object));
    clerk.session.checkAuthorization.mockImplementation(() => true); // bought in the table
    document.querySelector('[aria-label="Close"]').click();
    expect(await done).toBe(true);
    expect(clerk.unmountPricingTable).toHaveBeenCalledWith(host);
    expect(clerk.session.reload).toHaveBeenCalled();
    expect(document.querySelector('[data-upgrade]')).toBeNull();
  });

  it('a product sold on its own shows its own heading and pitch', async () => {
    const done = UpgradePrompt({ clerk: clerkWith({ plan: false }), title: 'Unlock SmartAgentSDR', pitch: 'Sold on its own.' });
    expect(document.querySelector('[role="dialog"]').getAttribute('aria-label')).toBe('Unlock SmartAgentSDR');
    expect(document.body.textContent).toContain('Sold on its own.');
    expect(document.body.textContent).not.toContain('Unlock SmartVideo full access');
    document.querySelector('[aria-label="Close"]').click();
    expect(await done).toBe(false);
  });

  it('signed out: asks to sign in; without the pricing table: says so', async () => {
    const out = clerkWith({ user: null });
    const a = UpgradePrompt({ clerk: out });
    document.querySelector('[data-upgrade-signin]').click();
    expect(out.openSignIn).toHaveBeenCalled();
    expect(await a).toBe(false);
    const b = UpgradePrompt({ clerk: clerkWith({ mount: false }) });
    expect(document.querySelector('[data-upgrade-unavailable]')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(await b).toBe(false);
  });

  it('a buyer who clicks before Clerk has loaded waits for it instead of seeing the upgrade window', async () => {
    const clerk = { ...clerkWith({ plan: true }), loaded: false };
    window.Clerk = clerk;
    try {
      setTimeout(() => { clerk.loaded = true; }, 30);
      expect(await requireEntitlement()).toBe(true);
      expect(document.querySelector('[data-upgrade-unavailable]')).toBeNull();
    } finally { delete window.Clerk; }
  });

  it('stops waiting for a Clerk that never loads', async () => {
    let slept = 0;
    const clerk = await waitForClerkLoaded({ maxMs: 300, stepMs: 100, getClerk: () => ({ loaded: false }), sleep: async (ms) => { slept += ms; } });
    expect(clerk).toEqual({ loaded: false });
    expect(slept).toBe(300);
  });
});
