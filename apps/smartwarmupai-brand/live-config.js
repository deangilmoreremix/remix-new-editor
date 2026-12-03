// Runtime settings that take the SmartWarmupAI dashboard off recorded demo data and onto the real backend, with one login:
// the person's SmartVideo (Clerk) session. Copied to public/smartwarmupai-app/config.js by `npm run build:smartwarmupai-app`.
// To go back to demo data, delete the copy step in package.json (or this file's contents): the dashboard falls back to demo.
//
// ?swai_demo=1 on the dashboard's address opens it on the recorded demo data with no sign-in. The SmartVideo studio
// (src/components/studios/SmartWarmupAIStudio) uses it for visitors and for anyone who has not bought SmartVideo full access,
// so they can look around freely; the backend itself never trusts this flag, it still requires a paid sign-in for real data.
(function () {
  // The flag is kept for this tab, so a reload after moving around inside the dashboard stays on demo data;
  // ?swai_demo=0 (the studio's live address) clears it.
  var demo = false;
  try {
    var m = /[?&]swai_demo=([01])(&|$)/.exec(window.location.search);
    if (m) window.sessionStorage.setItem("smartwarmupai-demo", m[1]);
    demo = window.sessionStorage.getItem("smartwarmupai-demo") === "1";
  } catch (e) {
    try { demo = /[?&]swai_demo=1(&|$)/.test(window.location.search); } catch (e2) { demo = false; }
  }
  window.__WARMBLY_ENV__ = demo
    ? { DEMO: "1", HOST_SESSION: "0" }
    : { DEMO: "0", HOST_SESSION: "1", API_URL: "https://smartvid.app/smartwarmupai-api", APP_URL: "https://smartvid.app" };
})();
