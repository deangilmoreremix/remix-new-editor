import { useAuth, useUser } from '@clerk/react';

export const PAID_FEATURE = 'smartvideo_full_access';

export function useEntitlement() {
  const { has, isLoaded, isSignedIn } = useAuth();
  const { user } = useUser();

  if (!isLoaded) return { loading: true, hasFullAccess: false, isSignedIn: false };
  if (!isSignedIn) return { loading: false, hasFullAccess: false, isSignedIn: false };

  const hasBillingAccess = has?.({ feature: PAID_FEATURE }) ?? false;
  const hasLegacyAccess = user?.publicMetadata?.legacy_access === true;
  const hasFullAccess = hasBillingAccess || hasLegacyAccess;
  return { loading: false, hasFullAccess, isSignedIn: true };
}

const ENTITLEMENT_CACHE_KEY = '__smartvideo_entitlement__';

function getCache() {
  try {
    return globalThis[ENTITLEMENT_CACHE_KEY] || { hasFullAccess: false };
  } catch {
    return { hasFullAccess: false };
  }
}

export function getEntitlement() {
  return getCache();
}

export function setEntitlement(value) {
  try {
    globalThis[ENTITLEMENT_CACHE_KEY] = value;
  } catch {
    // ignore
  }
}

export function hasFullAccess() {
  return getCache().hasFullAccess === true;
}

/**
 * Full access right now, read from Clerk itself (window.Clerk): the billing feature, or legacy access on the user.
 * The same rule as useEntitlement. The cached value (a plain global anyone can set from the console) is only used
 * on a Clerk too old to answer checkAuthorization; a check that throws counts as no access.
 */
export function hasPaidAccess(clerk = globalThis.window?.Clerk) {
  if (!clerk?.user) return false;
  if (clerk.user.publicMetadata?.legacy_access === true) return true;
  if (typeof clerk.session?.checkAuthorization !== 'function') return hasFullAccess();
  try { return clerk.session.checkAuthorization({ feature: PAID_FEATURE }) === true; } catch { return false; }
}

/**
 * Waits (up to maxMs) for Clerk to finish loading. Some studios open before Clerk has loaded, so a buyer can click before their
 * sign-in is known: waiting here keeps them from being shown the upgrade window by mistake.
 */
export async function waitForClerkLoaded({ maxMs = 8000, stepMs = 100, getClerk = () => globalThis.window?.Clerk, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let waited = 0; ; waited += stepMs) {
    const clerk = getClerk();
    if (clerk?.loaded || waited >= maxMs) return clerk;
    await sleep(stepMs);
  }
}

export async function requireEntitlement() {
  // Once Clerk is loaded it decides; the cache only covers a Clerk that never finished loading.
  const clerk = await waitForClerkLoaded();
  if (clerk?.loaded || clerk?.user ? hasPaidAccess(clerk) : hasFullAccess()) return true;
  const { default: UpgradePrompt } = await import('../components/UpgradePrompt.js');
  UpgradePrompt();
  return false;
}
