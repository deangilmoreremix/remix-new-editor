// Items saved while signed out on this browser belong to the first account that signs in here. The router checks on
// every page change and main.js on every Clerk sign-in, so the claim happens right after sign-in, not only once Content
// is opened. A cheap storage check; the Content code loads only when there is something to claim.
export const SAVED_KEY = 'sv_saved_content';
export const SAVED_OWNER_KEY = 'sv_saved_owner';
// While the first account's claim is still being moved (the copy didn't fit yet, or isn't done), the owner key holds
// this prefix plus the account id: one write records both who owns the list and that it is still owed to them.
export const SAVED_OWED_PREFIX = 'pending:';

/**
 * Reserves this browser's signed-out list for `userId`, synchronously. True when that account should move it now: it
 * is unclaimed (and is now reserved for this account), or this account's claim is still owed. False once another
 * account has it, once this account's move is done, or when the browser refuses the write.
 */
export function reserveSavedItems(userId) {
  if (!userId) return false;
  try {
    const owner = localStorage.getItem(SAVED_OWNER_KEY);
    if (owner) return owner === SAVED_OWED_PREFIX + userId;
    localStorage.setItem(SAVED_OWNER_KEY, SAVED_OWED_PREFIX + userId);
    return true;
  } catch { return false; }
}

export function claimSavedItemsIfSignedIn() {
  let userId;
  try {
    userId = window.Clerk?.user?.id;
    if (!userId || !localStorage.getItem(SAVED_KEY)) return;
  } catch { return; }
  // Reserved before the Content code loads, so an account switch while it loads can't hand the list to someone else.
  if (!reserveSavedItems(userId)) return;
  import('./contentLibrary.js').then((m) => m.claimSavedItemsFor(userId))
    .catch((err) => console.warn('[Saved items] Could not hand them to the signed-in account:', err?.message || err));
}
