// Pages that open with nothing over them: on first visit main.js shows the "set up your API keys" window
// (showSetupModalOnce) to anyone without keys, which would cover these apps. Visitors should see them straight away;
// the keys window still opens from Settings, and on the next visit to any other page.
export const NO_SETUP_POPUP_ROUTES = new Set([
  'website-builder', // Smart Website Builder manages its own provider keys inside the studio
  'director',
  'media-hub',
  'smartwarmupai',
  'agentsdr', // SmartAgentSDR
]);

// Other names that open one of the pages above.
const ALIASES = { smartviddownloader: 'media-hub' };

/** True when the first page of the visit should not get the setup window (deep links like smartwarmupai/inbox count). */
export function skipsSetupPopup(page) {
  const first = String(page || '').replace(/^#?\/?/, '').split(/[?#]/)[0].split('/')[0].toLowerCase();
  return NO_SETUP_POPUP_ROUTES.has(ALIASES[first] || first);
}
