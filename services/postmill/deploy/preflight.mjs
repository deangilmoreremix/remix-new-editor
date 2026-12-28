#!/usr/bin/env node
// Check a Postmill deployment's configuration BEFORE deploying. Reads env files (or the process environment), never prints a value.
//   node preflight.mjs service <service.env>
//   node preflight.mjs host remix|ohb <host.env>
//   node preflight.mjs all --service <service.env> --remix <host-remix.env> --ohb <host-ohb.env>   (adds the key cross-checks)
// Exit 0 when nothing FAILs. WARN lines are advice, not blockers.
import { readFileSync } from 'node:fs'
import { createPublicKey, createPrivateKey } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { checkDatabaseUrl } from '../db/guard.mjs'

// Generated from the classification table (services/postmill/muapi/src/providerClassification.ts) by gen-native-providers.mjs; a drift test fails if it is stale.
const nativeSocialProviders = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'native-social-providers.json'), 'utf8'))

export function parseEnv(text) {
  const out = {}
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const i = line.indexOf('=')
    if (i < 1) continue
    let v = line.slice(i + 1).trim()
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1)
    out[line.slice(0, i).trim()] = v
  }
  return out
}
const pem = (v) => String(v).replace(/\\n/g, '\n')
const unset = (v) => v === undefined || v === '' || /^REPLACE_ME$/i.test(v)
const httpsOrigin = (v) => { try { const u = new URL(v); return u.protocol === 'https:' && u.pathname === '/' && !u.search && !u.hash && !u.username ? u.origin : null } catch { return null } }
const publicOf = (privatePem) => createPublicKey(createPrivateKey(pem(privatePem))).export({ type: 'spki', format: 'pem' }).trim()
const isEd25519Public = (p) => { try { return createPublicKey(pem(p)).asymmetricKeyType === 'ed25519' } catch { return false } }
const isEd25519Private = (p) => { try { return createPrivateKey(pem(p)).asymmetricKeyType === 'ed25519' } catch { return false } }

export function checkService(env) {
  const r = []
  const ok = (name, pass, why, level = 'FAIL') => r.push({ name, status: pass ? 'PASS' : level, why: pass ? '' : why })
  const need = (k, extra) => ok(k, !unset(env[k]) && (extra ? extra(env[k]) : true), unset(env[k]) ? 'missing or still REPLACE_ME' : 'invalid value')
  for (const k of ['MAIN_URL', 'FRONTEND_URL', 'NEXT_PUBLIC_BACKEND_URL']) {
    ok(k, !unset(env[k]) && !!new URL(env[k] || 'x://x').host && /^https:\/\/[^/]+(\/api)?$/.test(env[k] || ''), 'must be an https origin without a trailing slash (NEXT_PUBLIC_BACKEND_URL may end in /api only when the backend shares the origin)')
  }
  ok('MAIN_URL = FRONTEND_URL', env.MAIN_URL === env.FRONTEND_URL, 'the two must be the same origin')
  ok('backend on its own origin', !!env.NEXT_PUBLIC_BACKEND_URL && httpsOrigin(env.NEXT_PUBLIC_BACKEND_URL + '/') !== httpsOrigin((env.FRONTEND_URL || '') + '/'), 'the AI Designer socket needs the backend at the root of its own origin, not under /api (see DEPLOYMENT_CONFIGURATION.md)', 'WARN')
  need('BACKEND_INTERNAL_URL')
  need('JWT_SECRET', (v) => v.length >= 32 && !/random string/i.test(v))
  ok('USE_INNGEST', env.USE_INNGEST === 'true', 'must be true: Bulk Create setup import, template store and background jobs need Inngest')
  need('INNGEST_EVENT_KEY'); need('INNGEST_SIGNING_KEY')
  ok('DISABLE_REGISTRATION', env.DISABLE_REGISTRATION === 'true', 'must be true, or e-mail/password sign-up bypasses SmartVideo sign-in')
  ok('storage', !unset(env.UPLOAD_DIRECTORY) || (!unset(env.S3_BUCKET) && !unset(env.S3_ACCESS_KEY_ID)), 'set UPLOAD_DIRECTORY (and mount a volume) or the S3_* variables')
  if (unset(env.DATABASE_URL)) ok('DATABASE_URL', false, 'missing or still REPLACE_ME')
  else {
    const d = checkDatabaseUrl(env.DATABASE_URL, { allowedHost: env.POSTMILL_ALLOWED_DB_HOST, allowedDatabase: env.POSTMILL_ALLOWED_DB_NAME || 'postgres' })
    ok('DATABASE_URL (guard)', d.ok, d.problems.join(' '))
    ok('DATABASE_URL role', /^postmill_runtime(\.|$)/.test(decodeURIComponent(new URL(env.DATABASE_URL).username)), 'the service must connect as postmill_runtime, not the migrator or an owner')
  }
  need('POSTMILL_ALLOWED_DB_HOST'); need('REDIS_URL', (v) => /^rediss:\/\//.test(v) || /^redis:\/\/[^@]*@(redis|localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(v))
  ok('REDIS_URL has a password', unset(env.REDIS_URL) || /:\/\/[^/@]*:[^@]+@/.test(env.REDIS_URL), 'the Redis URL must carry a password (redis://:password@host:6379 or rediss://default:password@host:6379)')
  for (const k of ['SSO_SIGNING_SECRET', 'SSO_CLIENT_ID', 'SSO_CLIENT_SECRET']) need(k)
  ok('SSO_SIGNING_SECRET length', (env.SSO_SIGNING_SECRET || '').length >= 32, 'use at least 32 characters')
  let apps = null
  try { apps = JSON.parse(env.SSO_HOST_APPS || '') } catch { /* reported below */ }
  ok('SSO_HOST_APPS', !!apps && Object.keys(apps).length >= 1 && Object.values(apps).every((a) => isEd25519Public(a.publicKeyPem) && httpsOrigin(a.home)), 'must be JSON of host id -> {publicKeyPem (ed25519), label, home (https origin)}')
  ok('OIDC enabled', env.POSTMILL_GENERIC_OAUTH === 'true', 'POSTMILL_GENERIC_OAUTH must be true')
  for (const [k, p] of [['POSTMILL_OAUTH_AUTH_URL', '/sso/authorize'], ['POSTMILL_OAUTH_TOKEN_URL', '/sso/token'], ['POSTMILL_OAUTH_USERINFO_URL', '/sso/userinfo']]) ok(k, env[k] === `${env.FRONTEND_URL}${p}`, `must be FRONTEND_URL + ${p}`)
  ok('OIDC client matches broker', env.POSTMILL_OAUTH_CLIENT_ID === env.SSO_CLIENT_ID && env.POSTMILL_OAUTH_CLIENT_SECRET === env.SSO_CLIENT_SECRET && !unset(env.SSO_CLIENT_ID), 'POSTMILL_OAUTH_CLIENT_ID/SECRET must equal SSO_CLIENT_ID/SECRET')
  ok('SMARTVIDEO_SCALE_TO_ZERO', env.SMARTVIDEO_SCALE_TO_ZERO === '1', 'set to 1 on a host that sleeps when idle: otherwise upstream\'s minutely Inngest jobs keep waking it and it bills like an always-on host', 'WARN')
  ok('SMARTVIDEO_SSO', env.SMARTVIDEO_SSO === '1', 'set to 1: otherwise customers see Postmill\'s own login page, a popup, a Company prompt and the setup wizard (patch 0006)', 'WARN')
  // Patch 0111: every logged-out share link family (calendar, analytics report, campaign report, design preview) answers 404 unless this is exactly 1.
  ok('SMARTVIDEO_CALENDAR_SHARE', env.SMARTVIDEO_CALENDAR_SHARE === '1', 'set to 1 to let a workspace admin share a read-only planning calendar with a client (patches 0010 and 0111); unset keeps every logged-out link closed (404)', 'WARN')
  ok('SMARTVIDEO_CALENDAR_SHARE value', ['', '0', '1'].includes((env.SMARTVIDEO_CALENDAR_SHARE || '').trim()) && (env.SMARTVIDEO_CALENDAR_SHARE || '') === (env.SMARTVIDEO_CALENDAR_SHARE || '').trim(), 'only the exact value 1 turns sharing on; true, yes or 1 with a space silently leave it OFF')
  // Patch 0100: the assistant runs on the customer's own OpenAI key only, and its memory needs the postmill schema (patch 0013).
  ok('SMARTVIDEO_AI_PROVIDERS', (env.SMARTVIDEO_AI_PROVIDERS || '').split(',').map((x) => x.trim()).filter(Boolean).join(',') === 'openai', 'must be openai: the only AI provider with a customer-owned key. Unset leaves every upstream provider open and the key rules off')
  ok('SMARTVIDEO_MASTRA_SCHEMA', env.SMARTVIDEO_MASTRA_SCHEMA === 'postmill', 'must be postmill (patch 0013): without it the AI assistant refuses to run (fail closed) because the runtime role may not create the Mastra tables')
  ok('no deployment AI key', unset(env.OPENAI_API_KEY) && unset(env.ANTHROPIC_API_KEY) && unset(env.GEMINI_API_KEY), 'a deployment-wide AI key must not be set: the service never uses one, and every organization pays with its own key')
  // Patch 0022: the allow-list can only NARROW the code table. Empty = every provider the table enables; non-empty = a subset of those ids.
  const allowedSocial = (env.SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS || '').split(',').map((x) => x.trim()).filter(Boolean)
  ok('social provider allow-list', allowedSocial.every((id) => nativeSocialProviders.enabled.includes(id)), `leave empty (every provider the classification table enables: ${nativeSocialProviders.enabled.join(', ')}) or list only some of them to narrow it; it can never add one. Unknown or disabled ids: ${allowedSocial.filter((id) => !nativeSocialProviders.enabled.includes(id)).join(', ') || 'none'}`)
  // PUB-02: the public halves of each host's POSTMILL_APPROVAL_SIGNING_KEY. Without them Bluesky Publish Now answers 503 (nothing can publish).
  let approvalKeys = null
  try { approvalKeys = JSON.parse(env.SMARTVIDEO_APPROVAL_PUBLIC_KEYS || '') } catch { /* reported below */ }
  const approvalOk = !!approvalKeys && typeof approvalKeys === 'object' && !Array.isArray(approvalKeys) && Object.keys(approvalKeys).length >= 1 && Object.values(approvalKeys).every((k) => (typeof k === 'string' && isEd25519Public(k)) || (Array.isArray(k) && k.length >= 1 && k.length <= 4 && k.every((x) => typeof x === 'string' && isEd25519Public(x)))) && (!apps || Object.keys(approvalKeys).every((id) => id in apps))
  ok('SMARTVIDEO_APPROVAL_PUBLIC_KEYS', approvalOk, 'must be JSON of host id (smartvid, go) -> ed25519 SPKI PEM, or a list of up to 4 PEMs while a host key is being rotated (the public half of that host\'s POSTMILL_APPROVAL_SIGNING_KEY). Unset: Bluesky Publish Now answers 503 not_configured and nothing publishes; MuAPI publishing is not affected', unset(env.SMARTVIDEO_APPROVAL_PUBLIC_KEYS) ? 'WARN' : 'FAIL')
  for (const k of ['SSRF_ALLOWED_PRIVATE_CIDRS', 'SSO_INSECURE_COOKIE', 'INNGEST_DEV', 'NODE_EXTRA_CA_CERTS']) ok(`${k} unset`, unset(env[k]) && !(k === 'SSO_INSECURE_COOKIE' && env[k] === '1'), 'local-testing setting; must not be set in a deployment')
  ok('TLS verification on', env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'NODE_TLS_REJECT_UNAUTHORIZED=0 disables certificate checks')
  return r
}

export function checkHost(which, env) {
  const id = which === 'remix' ? 'smartvid' : 'go'
  const pub = which === 'remix' ? 'VITE_' : 'NEXT_PUBLIC_'
  const r = []
  const ok = (name, pass, why, level = 'FAIL') => r.push({ name, status: pass ? 'PASS' : level, why: pass ? '' : why })
  ok('POSTMILL_URL', !!httpsOrigin(env.POSTMILL_URL), 'must be the https origin of the shared service (no path)')
  ok('POSTMILL_HOST_APP', env.POSTMILL_HOST_APP === undefined || env.POSTMILL_HOST_APP === id, `this host's id is "${id}"`)
  ok('POSTMILL_SSO_PRIVATE_KEY', !unset(env.POSTMILL_SSO_PRIVATE_KEY) && isEd25519Private(env.POSTMILL_SSO_PRIVATE_KEY), 'must be an ed25519 PKCS8 PEM (newlines may be written as \\n)')
  ok('POSTMILL_BRIDGE_PRIVATE_KEY', !unset(env.POSTMILL_BRIDGE_PRIVATE_KEY) && isEd25519Private(env.POSTMILL_BRIDGE_PRIVATE_KEY), 'must be an ed25519 PKCS8 PEM')
  const pk = `${pub}POSTMILL_BRIDGE_PUBLIC_KEY`, po = `${pub}POSTMILL_BRIDGE_ORIGINS`
  ok(pk, !unset(env[pk]) && isEd25519Public(env[pk]), 'must be the ed25519 SPKI PEM public half of POSTMILL_BRIDGE_PRIVATE_KEY')
  if (isEd25519Private(env.POSTMILL_BRIDGE_PRIVATE_KEY || '') && isEd25519Public(env[pk] || '')) ok(`${pk} matches the private key`, publicOf(env.POSTMILL_BRIDGE_PRIVATE_KEY) === pem(env[pk]).trim(), 'public and private bridge keys are not a pair')
  ok('bridge origins', !!env.POSTMILL_BRIDGE_ORIGINS && env.POSTMILL_BRIDGE_ORIGINS.split(',').every((o) => !!httpsOrigin(o.trim() + '/')) && env[po] === env.POSTMILL_BRIDGE_ORIGINS, `POSTMILL_BRIDGE_ORIGINS and ${po} must be the same exact https origins, no wildcard`)
  ok('bridge origin = POSTMILL_URL', httpsOrigin(env.POSTMILL_URL || '') !== null && (env.POSTMILL_BRIDGE_ORIGINS || '').split(',').map((s) => s.trim()).includes(httpsOrigin(env.POSTMILL_URL || '')), 'POSTMILL_URL origin must be one of the bridge origins')
  ok('SSO key distinct from bridge key', !!env.POSTMILL_SSO_PRIVATE_KEY && env.POSTMILL_SSO_PRIVATE_KEY !== env.POSTMILL_BRIDGE_PRIVATE_KEY, 'use separate keys')
  return r
}

export function checkCross(service, remix, ohb) {
  const r = []
  const ok = (name, pass, why) => r.push({ name, status: pass ? 'PASS' : 'FAIL', why: pass ? '' : why })
  let apps = {}
  try { apps = JSON.parse(service.SSO_HOST_APPS || '{}') } catch { /* service check reports it */ }
  for (const [which, host, id] of [['remix', remix, 'smartvid'], ['ohb', ohb, 'go']]) {
    let match = false
    try { match = !!apps[id] && isEd25519Private(host.POSTMILL_SSO_PRIVATE_KEY || '') && publicOf(host.POSTMILL_SSO_PRIVATE_KEY) === pem(apps[id].publicKeyPem).trim() } catch { /* mismatch */ }
    ok(`${which}: broker has this host's public key`, match, `SSO_HOST_APPS["${id}"] is not the public half of ${which}'s POSTMILL_SSO_PRIVATE_KEY (sign-in would fail with bad-signature)`)
    ok(`${which}: same service URL`, httpsOrigin(host.POSTMILL_URL || '') === httpsOrigin(service.FRONTEND_URL || ''), `POSTMILL_URL must equal the service FRONTEND_URL`)
  }
  ok('the two hosts use different keys', remix.POSTMILL_SSO_PRIVATE_KEY !== ohb.POSTMILL_SSO_PRIVATE_KEY && remix.POSTMILL_BRIDGE_PRIVATE_KEY !== ohb.POSTMILL_BRIDGE_PRIVATE_KEY, 'each app needs its own SSO and bridge keys so one cannot mint the other\'s identities')
  return r
}

const print = (title, rows) => { console.log(`\n${title}`); for (const x of rows) console.log(`  ${x.status.padEnd(4)} ${x.name}${x.why ? `: ${x.why}` : ''}`) }
if (import.meta.url === `file://${process.argv[1]}`) {
  const a = process.argv.slice(2)
  const opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined }
  const load = (p) => parseEnv(readFileSync(p, 'utf8'))
  const groups = []
  if (a[0] === 'service') groups.push(['service', checkService(load(a[1]))])
  else if (a[0] === 'host') groups.push([`host ${a[1]}`, checkHost(a[1], load(a[2]))])
  else if (a[0] === 'all') {
    const s = load(opt('--service')), rm = load(opt('--remix')), oh = load(opt('--ohb'))
    groups.push(['service', checkService(s)], ['remix-new-editor host', checkHost('remix', rm)], ['OpenHiggsBolt host', checkHost('ohb', oh)], ['cross-checks', checkCross(s, rm, oh)])
  } else { console.error('usage: preflight.mjs service <file> | host remix|ohb <file> | all --service f --remix f --ohb f'); process.exit(2) }
  let fails = 0
  for (const [t, rows] of groups) { print(t, rows); fails += rows.filter((x) => x.status === 'FAIL').length }
  console.log(`\n${fails ? `${fails} FAIL: not ready to deploy` : 'no FAIL: configuration is consistent (this does not test the services themselves)'}`)
  process.exit(fails ? 1 : 0)
}
