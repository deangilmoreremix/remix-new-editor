// Stands in for src/lib/router.js in the standalone partners build (vite.partners.config.js).
// There is no app shell here, so any in-app navigation becomes a full page load on smartvid.app.
export const SITE = 'https://smartvid.app';

export function navigate(route, params = {}) {
  const query = new URLSearchParams(params).toString();
  window.location.href = `${SITE}/${String(route).replace(/^\/+/, '')}${query ? `?${query}` : ''}`;
}
