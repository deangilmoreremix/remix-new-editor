// The way out of a finished audit into the other SmartVideo studios. The host (cfg.actions, cfg.onAction) decides which actions exist and carries them out;
// this module only offers the ones the host listed, fetches the record from the service (built from the saved audit, never assembled here) and hands it over.
// Nothing is created, published or sent by the studio itself. No window messaging: the host app is the one that mounted this studio.
export const KNOWN = ['practice', 'thumbnail', 'video-page', 'personalize', 'outreach'];

/** The actions this host can honour, in the order the host listed them, limited to the five this studio knows. cfg.actions may be a list or a function that returns one. */
export function supported(cfg) {
  var list = typeof cfg.actions === 'function' ? cfg.actions() : cfg.actions;
  return (Array.isArray(list) ? list : []).filter(function (a, i, all) { return KNOWN.indexOf(a) >= 0 && all.indexOf(a) === i; });
}

/** Sends one action with its record to the host. Returns the host's notice ('' when there is none). An action the host did not list is never sent. */
export async function send(cfg, action, payload) {
  if (supported(cfg).indexOf(action) < 0 || typeof cfg.onAction !== 'function') return 'That studio is not available here.';
  var notice = await cfg.onAction({ action: action, payload: payload });
  return typeof notice === 'string' ? notice.slice(0, 300) : '';
}
