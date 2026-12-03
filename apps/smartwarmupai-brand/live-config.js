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
  // Demo and live run on the same origin, so they would share the dashboard's saved state (its sign-in, the selected
  // workspace, the agency view, layout). The demo keeps its own in a throwaway store instead, so looking around the sample
  // data never changes what a buyer's live dashboard remembers. This runs before the dashboard's code and its theme script.
  if (demo) {
    var isolate = function (name) {
      var data = {};
      var keys = function () { return Object.keys(data); };
      var store = {
        getItem: function (k) { k = String(k); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
        setItem: function (k, v) { data[String(k)] = String(v); },
        removeItem: function (k) { delete data[String(k)]; },
        clear: function () { data = {}; },
        key: function (i) { var list = keys(); return i >= 0 && i < list.length ? list[i] : null; },
      };
      Object.defineProperty(store, "length", { get: function () { return keys().length; } });
      try {
        Object.defineProperty(window, name, { configurable: true, enumerable: true, get: function () { return store; } });
      } catch (e) {
        // A browser that refuses the swap keeps its normal storage; the demo still works.
      }
    };
    isolate("localStorage");
    isolate("sessionStorage");
  }
  window.__WARMBLY_ENV__ = demo
    ? { DEMO: "1", HOST_SESSION: "0" }
    : { DEMO: "0", HOST_SESSION: "1", API_URL: "https://smartvid.app/smartwarmupai-api", APP_URL: "https://smartvid.app" };
})();
