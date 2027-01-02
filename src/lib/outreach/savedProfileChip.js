/**
 * Video Outreach: which saved Video Pages profile (if any) belongs to a prospect's website, and the once-per-account pull that makes
 * a business saved on another device available. Pure helpers: no DOM, no network of their own (the pull is passed in).
 */

const parseSite = (website) => {
  const s = String(website || '').trim();
  if (!s) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return { host: u.hostname.toLowerCase().replace(/^www\./, ''), path: u.pathname.replace(/\/+$/, '').toLowerCase() };
  } catch { return null; }
};

/**
 * Is the prospect's website the business that was saved? The saved profile is matched by host; when that saved address has its own path
 * (a business page on a shared host such as sites.google.com/view/bella-pizza) the prospect's address must be under that same path, so two
 * different businesses on one shared host never share a profile. A saved address with no path matches every page of that host.
 */
export function sameBusinessSite(savedWebsite, prospectWebsite) {
  const a = parseSite(savedWebsite);
  const b = parseSite(prospectWebsite);
  if (!a || !b || a.host !== b.host) return false;
  return !a.path || b.path === a.path || b.path.startsWith(`${a.path}/`);
}

/** The saved business name to show for a prospect, or '' when there is none or it is a different business on the same host. */
export function savedProfileNameFor(payload, prospectWebsite) {
  if (!payload || !sameBusinessSite(payload.website, prospectWebsite)) return '';
  return String(payload.business?.name || '').trim();
}

/**
 * Pulls the signed-in owner's saved businesses from the account, once per owner. The guard is set only when a pull finishes synced, so an
 * offline or failed attempt is tried again the next time it is asked for, and a different owner signing in on the same page gets their own pull.
 * `onChanged` runs (for the owner who is signed in now) when the pull changed what is saved here.
 */
export function createSavedProfilePuller({ getUserId, pull, onChanged }) {
  let doneFor = '';
  let inFlight = '';
  return function ensure() {
    const uid = getUserId() || '';
    if (!uid || doneFor === uid || inFlight === uid) return;
    inFlight = uid;
    Promise.resolve()
      .then(() => pull(uid))
      .then((r) => {
        if (inFlight === uid) inFlight = '';
        if (r && r.state === 'synced') doneFor = uid;
        if (r && r.changed && (getUserId() || '') === uid) onChanged();
      })
      .catch(() => { if (inFlight === uid) inFlight = ''; });
  };
}
