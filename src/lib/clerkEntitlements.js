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

/**
 * `{ Authorization: 'Bearer <Clerk session token>' }` for the viewer, or `{}` when nobody is signed in (or Clerk cannot give a token).
 * Director's proxy runs only for buyers, so every Director request carries this.
 */
export async function clerkAuthHeaders(clerk = globalThis.window?.Clerk) {
  try {
    const token = await clerk?.session?.getToken?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/**
 * True when a proxy answer means "this viewer has not bought / is not signed in": a 401 or 403 whose JSON body says `{ upgrade: true }`.
 * Reads a clone, so the caller can still read the response itself.
 */
export async function isUpgradeResponse(res) {
  if (!res || (res.status !== 401 && res.status !== 403)) return false;
  try {
    const body = await res.clone().json();
    return body?.upgrade === true;
  } catch {
    return false;
  }
}

/** Opens the upgrade window (sign-in first for a signed-out visitor) naming the feature that needs it. Resolves to true when the viewer has full access afterwards. */
export async function openUpgradePrompt(feature = 'this feature') {
  try {
    const { default: UpgradePrompt } = await import('../components/UpgradePrompt.js');
    return Boolean(await UpgradePrompt({ feature }));
  } catch {
    return false;
  }
}
