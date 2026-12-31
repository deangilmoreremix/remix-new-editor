// LOCAL RIG ONLY (never shipped). Reaches the fake Mastodon instance (http://127.0.0.1:8811) from the BUILT backend. Production refuses http, IP
// literals and ports in `resolveInstanceOrigin`; this preload overrides that ONE method on the built base class and lets the kernel fetch ports
// accept loopback http, exactly like the specs do. Nothing else changes: the approval gate, the stored binding and the scrubbers run as built.
const path = require('path')
const root = process.env.RIG_TREE
const dist = path.join(root, 'apps/backend/dist/libraries/providers/kernel/src/domains')
const sb = require(path.join(dist, 'social-base.js'))
const origPorts = sb.setSocialFetchPorts
sb.setSocialFetchPorts = (p) => origPorts({ ...p, isSafePublicHttpsUrl: (u) => p.isSafePublicHttpsUrl(u, { allowLoopbackHttp: true }), safeFetch: (u, i) => p.safeFetch(u, { ...(i || {}), allowLoopbackHttp: true }) })
const ext = require(path.join(dist, 'social-external-url.js'))
const origNorm = ext.normalizeExternalInstanceUrl
ext.normalizeExternalInstanceUrl = (raw) => (typeof raw === 'string' && raw.trim().replace(/\/+$/, '') === process.env.RIG_FAKE_ORIGIN ? process.env.RIG_FAKE_ORIGIN : origNorm(raw))
const { MastodonProvider } = require(path.join(dist, 'social-families/mastodon-base.js'))
const ORIGIN = process.env.RIG_FAKE_ORIGIN
const prod = MastodonProvider.prototype.resolveInstanceOrigin
MastodonProvider.prototype.resolveInstanceOrigin = function (raw) {
  if (typeof raw === 'string' && raw.replace(/\/+$/, '') === ORIGIN) return ORIGIN
  return prod.call(this, raw)
}
console.log('[rig] Mastodon family can reach', ORIGIN, 'only')
// The production base requires FRONTEND_URL to be https (it is the OAuth redirect URI and app website); the rig serves the frontend on http://localhost,
// so this rig-only override supplies an https placeholder for those two fields. The instance is a fake and never follows it.
MastodonProvider.prototype.frontendBase = function () { return 'https://smartsocial.rig.invalid' }
