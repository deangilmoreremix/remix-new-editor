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

// Loads and shows the upgrade screen; resolves once it is on screen, with `done` (true once they have access).
async function showUpgradePrompt(feature) {
  const { default: UpgradePrompt } = await import('../components/UpgradePrompt.js');
  return { done: UpgradePrompt(feature ? { feature } : undefined) };
}

/** Opens the upgrade screen (sign in with the SmartVideo Clerk account, then buy). Resolves true once they have access. */
export async function openUpgradePrompt(feature) {
  return (await showUpgradePrompt(feature)).done;
}

export async function requireEntitlement(feature) {
  // Once Clerk is loaded it decides; the cache only covers the moment before it loads.
  const clerk = globalThis.window?.Clerk;
  if (clerk?.loaded || clerk?.user ? hasPaidAccess(clerk) : hasFullAccess()) return true;
  await showUpgradePrompt(feature); // on screen before this answers, without waiting for it to close
  return false;
}

/** `{ Authorization: 'Bearer <Clerk session token>' }` for a signed-in viewer, else `{}`. Never throws. */
export async function clerkAuthHeaders(clerk = globalThis.window?.Clerk) {
  try {
    const token = await clerk?.session?.getToken?.();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

/** A server's "sign in / buy first" answer (401/403 with upgrade:true), read without consuming the response. */
export async function isUpgradeResponse(res) {
  if (!res || (res.status !== 401 && res.status !== 403)) return false;
  const body = await res.clone().json().catch(() => null);
  return body?.upgrade === true;
}
