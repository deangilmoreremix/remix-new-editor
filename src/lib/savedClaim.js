// Items saved while signed out on this browser belong to the first account that signs in here. The router checks on
// every page change and main.js on every Clerk sign-in, so the claim happens right after sign-in, not only once Content
// is opened. A cheap storage check; the Content code loads only when there is something to claim.
export const SAVED_KEY = 'sv_saved_content';
export const SAVED_OWNER_KEY = 'sv_saved_owner';
// Set when the first account's claim is recorded but the copy of the list didn't fit: that account retries it.
export const SAVED_CLAIM_PENDING_KEY = 'sv_saved_claim_pending';

export function claimSavedItemsIfSignedIn() {
  try {
    const userId = window.Clerk?.user?.id;
    if (!userId || !localStorage.getItem(SAVED_KEY)) return;
    const owner = localStorage.getItem(SAVED_OWNER_KEY);
    if (owner && !(owner === userId && localStorage.getItem(SAVED_CLAIM_PENDING_KEY))) return;
  } catch { return; }
  import('./contentLibrary.js').then((m) => m.claimSavedItems())
    .catch((err) => console.warn('[Saved items] Could not hand them to the signed-in account:', err?.message || err));
}
