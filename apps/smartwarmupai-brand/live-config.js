// Runtime settings for the SmartWarmupAI dashboard. Copied to public/smartwarmupai-app/config.js by `npm run build:smartwarmupai-app`.
// There is no separate sign-in for SmartWarmupAI:
//  - a visitor with a SmartVideo (Clerk) session gets the real backend, authenticated by that session (HOST_SESSION);
//  - everyone else gets the dashboard on recorded demo data, with no sign-in and no redirect.
// Clerk keeps a non-HttpOnly `__client_uat` cookie ("0" when signed out), so the frame can tell without loading Clerk.
(function () {
  var signedIn = /(?:^|;\s*)__client_uat(?:_[^=;]*)?=(?!0(?:;|$))[^;]+/.test(document.cookie);
  // Demo data is served by an in-browser server that only answers relative /v1/ calls, so the demo gets no API_URL.
  window.__WARMBLY_ENV__ = signedIn
    ? { DEMO: "0", HOST_SESSION: "1", API_URL: "https://smartvid.app/smartwarmupai-api", APP_URL: "https://smartvid.app" }
    : { DEMO: "1" };
})();
