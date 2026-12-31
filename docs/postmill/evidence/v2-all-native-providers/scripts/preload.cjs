// LOCAL RIG ONLY (never shipped). Lets the BUILT backend reach one fake server on 127.0.0.1 for the ten providers of patch 0024.
// Production refuses http, IP literals, ports and private addresses; this preload overrides ONLY the protected seam methods the specs also
// override (instance resolvers, apiOrigin, mediaSourceAllowed) and lets the kernel fetch ports accept loopback http. A host `*.rig.test`
// stands for the fake; every other value goes to the unchanged production validator, so hostile inputs are still refused by shipped code.
const path = require('path')
const root = process.env.RIG_TREE
const FAKE = process.env.RIG_FAKE_ORIGIN
const dist = path.join(root, 'apps/backend/dist/libraries/providers')
const sb = require(path.join(dist, 'kernel/src/domains/social-base.js'))
const origPorts = sb.setSocialFetchPorts
sb.setSocialFetchPorts = (p) => origPorts({ ...p, isSafePublicHttpsUrl: (u) => p.isSafePublicHttpsUrl(u, { allowLoopbackHttp: true }), safeFetch: (u, i) => p.safeFetch(u, { ...(i || {}), allowLoopbackHttp: true }) })
const ext = require(path.join(dist, 'kernel/src/domains/social-external-url.js'))
const origNorm = ext.normalizeExternalInstanceUrl
ext.normalizeExternalInstanceUrl = (raw) => (typeof raw === 'string' && raw.trim().replace(/\/+$/, '') === FAKE ? FAKE : origNorm(raw))
const isRig = (raw) => typeof raw === 'string' && (raw.trim().replace(/\/+$/, '') === FAKE || /^(https?:\/\/)?[a-z0-9-]+\.rig\.test(\/|$)/i.test(raw.trim()))
const rigPath = (raw) => { if (raw.trim().replace(/\/+$/, '') === FAKE) return '';  const m = /^(?:https?:\/\/)?[a-z0-9-]+\.rig\.test(\/.*)?$/i.exec(raw.trim()); return (m && m[1] ? m[1] : '').replace(/\/+$/, '') }
const wrap = (cls, name, fn) => { const prod = cls.prototype[name]; cls.prototype[name] = function (...a) { const r = fn.call(this, ...a); return r === undefined ? prod.apply(this, a) : r } }
const load = (p, c) => require(path.join(dist, p, 'src/v1/social.adapter.js'))[c]
const media = (cls) => wrap(cls, 'mediaSourceAllowed', (s) => (s.origin === FAKE ? true : undefined))
const { MisskeyProvider: MisskeyFamilyBase } = require(path.join(dist, 'kernel/src/domains/social-families/misskey-base.js'))
wrap(MisskeyFamilyBase, 'resolveInstanceOrigin', (raw) => (isRig(raw) ? FAKE : undefined))
MisskeyFamilyBase.prototype.frontendBase = function () { return 'https://smartsocial.rig.invalid' }
media(MisskeyFamilyBase)
const PX = load('pixelfed', 'PixelfedProvider'); wrap(PX, 'resolveInstanceOrigin', (raw) => (isRig(raw) ? FAKE : undefined)); media(PX)
const WP = load('wordpress', 'WordpressProvider'); wrap(WP, 'resolveSite', (raw) => (isRig(raw) ? FAKE + rigPath(raw) : undefined)); media(WP)
const MX = load('matrix', 'MatrixProvider'); wrap(MX, 'resolveHomeserver', (raw) => (isRig(raw) ? FAKE : undefined)); media(MX)
const DC = load('discourse', 'DiscourseProvider'); wrap(DC, 'resolveForum', (raw) => (isRig(raw) ? FAKE : undefined)); media(DC)
for (const [p, c] of [['devto', 'DevToProvider'], ['medium', 'MediumProvider'], ['hashnode', 'HashnodeProvider'], ['line', 'LineProvider']]) load(p, c).prototype.apiOrigin = function () { return FAKE }
console.log('[rig] ten providers can reach', FAKE, 'only (hosts *.rig.test map to it)')

// Media: the host contract wants an https link, so the drive posts https://cdn.rig.test/..., which this rig-only wrapper serves from the fake.
const { NativeHttp } = require(path.join(dist, 'kernel/src/domains/social-families/native-http.js'))
const dl = NativeHttp.prototype.downloadMedia
NativeHttp.prototype.downloadMedia = function (url, options) {
  const m = typeof url === 'string' && /^https:\/\/cdn\.rig\.test(\/.*)$/.exec(url)
  return dl.call(this, m ? FAKE + m[1] : url, m ? { ...options, sourceAllowed: () => true } : options)
}
