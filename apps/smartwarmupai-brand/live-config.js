// Runtime settings for the SmartWarmupAI dashboard. Copied to public/smartwarmupai-app/config.js by `npm run build:smartwarmupai-app`.
// There is no separate sign-in for SmartWarmupAI:
//  - a visitor with a SmartVideo (Clerk) session gets the real backend, authenticated by that session (HOST_SESSION);
//  - everyone else gets the dashboard on recorded demo data, with no sign-in and no redirect.
// Clerk keeps a non-HttpOnly `__client_uat` cookie ("0" when signed out), so the frame can tell without loading Clerk.
//
// ?swai_demo=1 on the dashboard's address also opens it on the recorded demo data, even with a session. The SmartVideo studio
// (src/components/studios/SmartWarmupAIStudio) uses it for anyone who has not bought SmartVideo full access, so they can look
// around freely; the backend itself never trusts this flag, it still requires a sign-in for real data.
/* global window, document */
(function () {
  var signedIn;
  try {
    signedIn = /(?:^|;\s*)__client_uat(?:_[^=;]*)?=(?!0(?:;|$))[^;]+/.test(document.cookie);
  } catch {
    signedIn = false; // no readable cookie: treat as signed out (demo)
  }
  // The flag is kept for this tab, so a reload after moving around inside the dashboard stays on demo data;
  // ?swai_demo=0 (the studio's live address) clears it.
  var demoFlag;
  try {
    var m = /[?&]swai_demo=([01])(&|$)/.exec(window.location.search);
    if (m) window.sessionStorage.setItem("smartwarmupai-demo", m[1]);
    demoFlag = window.sessionStorage.getItem("smartwarmupai-demo") === "1";
  } catch {
    try { demoFlag = /[?&]swai_demo=1(&|$)/.test(window.location.search); } catch { demoFlag = false; }
  }
  var demo = demoFlag || !signedIn;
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
      } catch {
        // A browser that refuses the swap keeps its normal storage; the demo still works.
      }
    };
    isolate("localStorage");
    isolate("sessionStorage");
  }
  // Demo data is served by an in-browser server that only answers relative /v1/ calls, so the demo gets no API_URL.
  window.__WARMBLY_ENV__ = demo
    ? { DEMO: "1", HOST_SESSION: "0" }
    : { DEMO: "0", HOST_SESSION: "1", API_URL: "https://smartvid.app/smartwarmupai-api", APP_URL: "https://smartvid.app" };

  // Bring your own OpenAI key. The dashboard runs on the same origin as SmartVideo, so it can read the key the person saved in
  // SmartVideo's API keys settings (src/lib/apiKeyManager.js: sessionStorage first, then localStorage, base64 of a fixed prefix + key).
  // Every call to the SmartWarmupAI backend then carries it in X-OpenAI-Key, so the AI features bill that person's OpenAI account.
  // It is only ever sent to the backend (never to another host) and is read at call time, so adding or removing the key takes
  // effect on the next request. Demo data has no backend, so nothing is sent there.
  if (!demo) {
    var PREFIX = "muapi_2024_";
    var readOpenAIKey = function () {
      var stores = [];
      try { stores.push(window.sessionStorage); } catch {}
      try { stores.push(window.localStorage); } catch {}
      for (var i = 0; i < stores.length; i++) {
        try {
          var raw = stores[i].getItem("openai_key");
          if (!raw) continue;
          var plain = window.atob(raw);
          if (plain.indexOf(PREFIX) !== 0) continue;
          var key = plain.slice(PREFIX.length).trim();
          if (/^sk-[\x21-\x7e]{17,252}$/.test(key)) return key;
        } catch {}
      }
      return null;
    };
    var apiBase = window.__WARMBLY_ENV__.API_URL;
    var plainFetch = window.fetch;
    if (typeof plainFetch === "function") {
      window.fetch = function (input, init) {
        try {
          var url = typeof input === "string" ? input : input && input.url;
          if (url && new URL(url, window.location.href).href.indexOf(apiBase + "/") === 0) {
            var key = readOpenAIKey();
            if (key) {
              var headers = new Headers((init && init.headers) || (typeof input !== "string" && input.headers) || undefined);
              headers.set("X-OpenAI-Key", key);
              init = Object.assign({}, init, { headers: headers });
            }
          }
        } catch {}
        return plainFetch.call(this, input, init);
      };
    }
  }
})();
