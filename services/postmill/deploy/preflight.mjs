#!/usr/bin/env node
// Check a Postmill deployment's configuration BEFORE deploying. Reads env files (or the process environment), never prints a value.
//   node preflight.mjs service <service.env>
//   node preflight.mjs host remix|ohb <host.env>
//   node preflight.mjs all --service <service.env> --remix <host-remix.env> --ohb <host-ohb.env>   (adds the key cross-checks)
// Exit 0 when nothing FAILs. WARN lines are advice, not blockers.
// Readiness checker for the ONE shared Postmill service and its two host apps. Reads env files (or the process environment with
// --env), never prints a value, never touches the network (no database, Redis, Inngest, Beam or DNS probe exists in this tool).
//   node preflight.mjs service <service.env> [--mode beam|always-on] [--build-args <build-args.txt>]
//   node preflight.mjs host remix|ohb <host.env>
//   node preflight.mjs all --service <service.env> --remix <host-remix.env> --ohb <host-ohb.env> --build-args <build-args.txt> [--mode ...]
//   node preflight.mjs service [--dry]            (no file: reads the process environment only. --dry is accepted everywhere and changes nothing: this tool never uses the network, the flag lets a CI job state that)
// Modes: beam (default, the target: a host that sleeps, EXTERNAL durable Redis, SMARTVIDEO_SCALE_TO_ZERO=1 required) and
//        always-on (the Docker Compose fallback: a co-located Redis container named "redis" is accepted, scale-to-zero only advised).
// Output: one PASS/WARN/FAIL table per group and a summary. Exit 0 when nothing FAILs, 1 when something FAILs, 2 on a usage error.
// WARN lines are advice, not blockers, unless --strict (then a WARN also exits 1).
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

const num = (v) => (v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : NaN)
const loopback = (h) => ['127.0.0.1', 'localhost', '::1', '[::1]', '0.0.0.0'].includes(h)
const parseUrl = (v) => { try { return new URL(v) } catch { return null } }
// Variables a deployment-wide setting would turn into a platform key or a platform credential. The service never uses one.
const PLATFORM_AI_KEYS = ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY', 'OPENROUTER_API_KEY', 'MISTRAL_API_KEY', 'GROQ_API_KEY', 'XAI_API_KEY', 'DEEPSEEK_API_KEY', 'ELEVENLABS_API_KEY', 'FAL_KEY', 'REPLICATE_API_TOKEN', 'OPENAI_BASE_URL', 'OPENAI_API_BASE']
// Secrets that belong to a host app or to an administrator and must never be on the Postmill service.
const FOREIGN_SECRETS = ['MUAPI_API_KEY', 'MUAPI_KEY', 'CLERK_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'MIGRATION_DATABASE_URL', 'POSTMILL_APPROVAL_SIGNING_KEY', 'POSTMILL_BRIDGE_PRIVATE_KEY', 'POSTMILL_SSO_PRIVATE_KEY', 'TELEGRAM_TOKEN', 'TELEGRAM_COMMS_TOKEN', 'LINE_CHANNEL_ACCESS_TOKEN', 'STRIPE_SECRET_KEY']
// Gate and provider tables are code constants (patches 0001, 0009, 0022); an environment variable of these names does nothing and is a sign someone tried to widen the gate.
const INERT_GATE_VARS = ['SMARTVIDEO_ALLOWED_FUNCTION_IDS', 'SMARTVIDEO_BLOCKED_FUNCTION_IDS', 'SMARTVIDEO_SLEEPY_BLOCKED_FUNCTION_IDS', 'SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS', 'SMARTVIDEO_PUBLISHING_RULES']
const AGENT_TOOL_VARS = ['SMARTVIDEO_AGENT_TOOLS_MODULE', 'SMARTVIDEO_HOST_BASE_URL', 'POSTMILL_AGENT_ACTOR_PRIVATE_KEY', 'POSTMILL_AGENT_ACTOR_ORIGIN']

const mk = () => {
  const r = []
  const ok = (name, pass, why, level = 'FAIL') => r.push({ name, status: pass ? 'PASS' : level, why: pass ? '' : why })
  const need = (env, k, extra, why) => ok(k, !unset(env[k]) && (extra ? extra(env[k]) : true), unset(env[k]) ? 'missing or still REPLACE_ME' : why || 'invalid value')
  return { r, ok, need }
}

/** One Redis URL: real Redis only (rediss://, or the compose sidecar named "redis" in always-on mode), with a password, never loopback/embedded/in-memory. */
function redisRows(ok, name, url, mode) {
  const u = parseUrl(url || '')
  const scheme = u?.protocol
  const host = u?.hostname || ''
  ok(name, !!u && (scheme === 'rediss:' || (scheme === 'redis:' && mode === 'always-on' && host === 'redis')), `must be rediss://default:<password>@<host>:<port> on an external Redis (a plain redis:// URL is accepted only for the Compose sidecar host "redis" with --mode always-on)`)
  ok(`${name} has a password`, !u || !!u.password, 'the Redis URL must carry a password (rediss://default:password@host:6379)')
  ok(`${name} is not loopback`, !u || !loopback(host), 'a loopback Redis is the in-container stand-in: it loses the invitation ledger, the SSO single-use store and the 30-day publish idempotency records every time the service sleeps. Use an external durable Redis that supports EVAL')
}

export function checkService(env, { mode = 'beam' } = {}) {
  const { r, ok, need } = mk()
  const always = mode === 'always-on'
  for (const k of ['MAIN_URL', 'FRONTEND_URL', 'NEXT_PUBLIC_BACKEND_URL']) {
    ok(k, !unset(env[k]) && !!new URL(env[k] || 'x://x').host && /^https:\/\/[^/]+(\/api)?$/.test(env[k] || ''), 'must be an https origin without a trailing slash (NEXT_PUBLIC_BACKEND_URL may end in /api only when the backend shares the origin); http is never accepted')
  }
  ok('MAIN_URL = FRONTEND_URL', env.MAIN_URL === env.FRONTEND_URL, 'the two must be the same origin')
  ok('backend on its own origin', !!env.NEXT_PUBLIC_BACKEND_URL && httpsOrigin(env.NEXT_PUBLIC_BACKEND_URL + '/') !== httpsOrigin((env.FRONTEND_URL || '') + '/'), 'the AI Designer socket needs the backend at the root of its own origin, not under /api (see DEPLOYMENT_CONFIGURATION.md)', 'WARN')
  ok('no *.beam.cloud origin', ![env.MAIN_URL, env.FRONTEND_URL, env.NEXT_PUBLIC_BACKEND_URL].some((v) => /\.beam\.cloud(\/|:|$)/i.test(v || '')), 'the login cookie would be scoped to .beam.cloud (every other Beam tenant); serve Postmill on an origin we control')
  need(env, 'BACKEND_INTERNAL_URL')
  need(env, 'JWT_SECRET', (v) => v.length >= 32 && !/random string/i.test(v) && new Set(v).size >= 10, 'at least 32 characters with real variety; gen-keys.mjs makes one')
  ok('USE_INNGEST', env.USE_INNGEST === 'true', 'must be true: Bulk Create setup import, template store and background jobs need Inngest')
  need(env, 'INNGEST_EVENT_KEY'); need(env, 'INNGEST_SIGNING_KEY')
  ok('INNGEST_SERVE_ORIGIN', !!httpsOrigin((env.INNGEST_SERVE_ORIGIN || '') + '/'), 'must be the https origin Inngest calls back (the backend origin); http is never accepted')
  ok('DISABLE_REGISTRATION', env.DISABLE_REGISTRATION === 'true', 'must be true, or e-mail/password sign-up bypasses SmartVideo sign-in')
  ok('storage', !unset(env.UPLOAD_DIRECTORY) || (!unset(env.S3_BUCKET) && !unset(env.S3_ACCESS_KEY_ID)), 'set UPLOAD_DIRECTORY (and mount a volume) or the S3_* variables')
  // Database: the dedicated postmill schema, never public, never an owner role.
  if (unset(env.DATABASE_URL)) ok('DATABASE_URL', false, 'missing or still REPLACE_ME')
  else {
    const d = checkDatabaseUrl(env.DATABASE_URL, { allowedHost: env.POSTMILL_ALLOWED_DB_HOST, allowedDatabase: env.POSTMILL_ALLOWED_DB_NAME || 'postgres' })
    ok('DATABASE_URL (guard)', d.ok, d.problems.join(' '))
    const du = parseUrl(env.DATABASE_URL)
    ok('DATABASE_URL role', /^postmill_runtime(\.|$)/.test(decodeURIComponent(du?.username || '')), 'the service must connect as postmill_runtime, not the migrator or an owner')
    const schema = du?.searchParams.get('schema') || ''
    const searchPath = decodeURIComponent(du?.searchParams.get('options') || '')
    const firstPath = (/search_path\s*=\s*([^\s&]+)/i.exec(searchPath)?.[1] || '').split(',')[0].replace(/["']/g, '')
    ok('DATABASE_URL not on the public schema', schema === 'postmill' && (!searchPath || firstPath === 'postmill'), 'schema=postmill is required and a search_path option, if present, must start with postmill: a connection that lands in public would create tables next to the SmartVideo ones')
    ok('DATABASE_URL TLS', du?.searchParams.get('sslmode') !== 'disable', 'sslmode=disable sends the database password and data in clear', 'FAIL')
    ok('DATABASE_URL pooler mode', !(du?.port === '6543' && du.searchParams.get('pgbouncer') !== 'true'), 'port 6543 is the transaction pooler: add pgbouncer=true (Prisma prepared statements break without it) or use the session pooler on 5432', 'WARN')
  }
  need(env, 'POSTMILL_ALLOWED_DB_HOST')
  // Redis: a real one, always, in SSO mode (invitation ledger Lua/EVAL, rate limits, SSO single-use store, approval SET NX).
  if (!unset(env.REDIS_URL)) redisRows(ok, 'REDIS_URL', env.REDIS_URL, mode)
  else ok('REDIS_URL', false, 'missing or still REPLACE_ME: with SMARTVIDEO_SSO=1 the invitation ledger (EVAL), rate limits, the SSO single-use store and the native approval SET NX all need a real external Redis; Postmill\'s in-memory stand-in is not an option')
  if (!unset(env.SSO_REPLAY_REDIS_URL)) redisRows(ok, 'SSO_REPLAY_REDIS_URL', env.SSO_REPLAY_REDIS_URL, mode)
  ok('SSO single-use store is Redis', env.SSO_REPLAY_STORE !== 'memory', 'SSO_REPLAY_STORE=memory keeps handoff ids in process memory (lost on every sleep, not shared): local runs only')
  ok('no embedded Redis', env.SMARTVIDEO_EMBEDDED_REDIS !== '1', 'SMARTVIDEO_EMBEDDED_REDIS=1 runs Redis inside the container with no persistence: every sleep erases the ledger and the idempotency records. Use an external Redis')
  for (const k of ['SSO_SIGNING_SECRET', 'SSO_CLIENT_ID', 'SSO_CLIENT_SECRET']) need(env, k)
  ok('SSO_SIGNING_SECRET length', (env.SSO_SIGNING_SECRET || '').length >= 32, 'use at least 32 characters')
  ok('SSO_CLIENT_SECRET length', (env.SSO_CLIENT_SECRET || '').length >= 32, 'use at least 32 characters')
  ok('secrets are distinct', new Set([env.JWT_SECRET, env.SSO_SIGNING_SECRET, env.SSO_CLIENT_SECRET, env.WEBHOOK_SIGNING_SECRET].filter((v) => !unset(v))).size === [env.JWT_SECRET, env.SSO_SIGNING_SECRET, env.SSO_CLIENT_SECRET, env.WEBHOOK_SIGNING_SECRET].filter((v) => !unset(v)).length, 'JWT_SECRET, SSO_SIGNING_SECRET, SSO_CLIENT_SECRET and WEBHOOK_SIGNING_SECRET must differ from one another (one leak must not forge the others)')
  ok('WEBHOOK_SIGNING_SECRET', unset(env.WEBHOOK_SIGNING_SECRET) ? false : env.WEBHOOK_SIGNING_SECRET.length >= 32, unset(env.WEBHOOK_SIGNING_SECRET) ? 'unset: webhooks are signed with JWT_SECRET, so rotating the session secret silently breaks every receiver; set a separate secret (gen-keys.mjs makes one)' : 'use at least 32 characters', unset(env.WEBHOOK_SIGNING_SECRET) ? 'WARN' : 'FAIL')
  let apps = null
  try { apps = JSON.parse(env.SSO_HOST_APPS || '') } catch { /* reported below */ }
  ok('SSO_HOST_APPS', !!apps && Object.keys(apps).length >= 1 && Object.values(apps).every((a) => isEd25519Public(a.publicKeyPem) && httpsOrigin(a.home)), 'must be JSON of host id -> {publicKeyPem (ed25519), label, home (https origin)}')
  ok('SSO_HOST_APPS has both hosts', !!apps && ['smartvid', 'go'].every((id) => id in apps), 'the shared service serves smartvid.app (smartvid) and go.smartvid.app (go); a missing host cannot sign in', 'WARN')
  ok('OIDC enabled', env.POSTMILL_GENERIC_OAUTH === 'true', 'POSTMILL_GENERIC_OAUTH must be true')
  for (const [k, p] of [['POSTMILL_OAUTH_AUTH_URL', '/sso/authorize'], ['POSTMILL_OAUTH_TOKEN_URL', '/sso/token'], ['POSTMILL_OAUTH_USERINFO_URL', '/sso/userinfo']]) ok(k, env[k] === `${env.FRONTEND_URL}${p}`, `must be FRONTEND_URL + ${p}`)
  ok('OIDC client matches broker', env.POSTMILL_OAUTH_CLIENT_ID === env.SSO_CLIENT_ID && env.POSTMILL_OAUTH_CLIENT_SECRET === env.SSO_CLIENT_SECRET && !unset(env.SSO_CLIENT_ID), 'POSTMILL_OAUTH_CLIENT_ID/SECRET must equal SSO_CLIENT_ID/SECRET')
  ok('SMARTVIDEO_SCALE_TO_ZERO', env.SMARTVIDEO_SCALE_TO_ZERO === '1', 'must be 1 on a host that sleeps when idle: otherwise upstream\'s minutely Inngest jobs keep waking it and it bills like an always-on host (patches 0005, 0025). With --mode always-on this is only advice', always ? 'WARN' : 'FAIL')
  ok('SMARTVIDEO_SSO', env.SMARTVIDEO_SSO === '1', 'must be 1: otherwise customers see Postmill\'s own login page, a popup, a Company prompt and the setup wizard, and the SmartVideo identity is not the only way in (patch 0006)')
  ok('SMARTVIDEO_SSO_SESSION_SECONDS', unset(env.SMARTVIDEO_SSO_SESSION_SECONDS) || (num(env.SMARTVIDEO_SSO_SESSION_SECONDS) >= 300 && num(env.SMARTVIDEO_SSO_SESSION_SECONDS) <= 86400), 'a number of seconds between 300 and 86400 (default 28800); anything else is clamped or ignored', 'WARN')
  // Patch 0111: every logged-out share link family answers 404 unless this is exactly 1.
  ok('SMARTVIDEO_CALENDAR_SHARE', env.SMARTVIDEO_CALENDAR_SHARE === '1', 'set to 1 to let a workspace admin share a read-only planning calendar with a client (patches 0010 and 0111); unset keeps every logged-out link closed (404)', 'WARN')
  ok('SMARTVIDEO_CALENDAR_SHARE value', ['', '0', '1'].includes((env.SMARTVIDEO_CALENDAR_SHARE || '').trim()) && (env.SMARTVIDEO_CALENDAR_SHARE || '') === (env.SMARTVIDEO_CALENDAR_SHARE || '').trim(), 'only the exact value 1 turns sharing on; true, yes or 1 with a space silently leave it OFF')
  // Patch 0100: the assistant runs on the customer's own OpenAI key only, and its memory needs the postmill schema (patch 0013).
  ok('SMARTVIDEO_AI_PROVIDERS', (env.SMARTVIDEO_AI_PROVIDERS || '').split(',').map((x) => x.trim()).filter(Boolean).join(',') === 'openai', 'must be openai: the only AI provider with a customer-owned key. Unset leaves every upstream provider open and the key rules off')
  ok('SMARTVIDEO_MASTRA_SCHEMA', env.SMARTVIDEO_MASTRA_SCHEMA === 'postmill', 'must be postmill (patch 0013): without it the AI assistant refuses to run (fail closed) because the runtime role may not create the Mastra tables')
  ok('no deployment AI key', PLATFORM_AI_KEYS.every((k) => unset(env[k])), `a deployment-wide AI key or base URL must not be set: the service never uses one, and every organization pays with its own key (found: ${PLATFORM_AI_KEYS.filter((k) => !unset(env[k])).join(', ') || 'none'})`)
  ok('no foreign secrets', FOREIGN_SECRETS.every((k) => unset(env[k])), `these belong to a host app or an administrator and must not be on the Postmill service (found: ${FOREIGN_SECRETS.filter((k) => !unset(env[k])).join(', ') || 'none'})`)
  ok('publish gate stays in code', INERT_GATE_VARS.every((k) => unset(env[k])), `the Inngest allow-list, the native provider list and the publishing rules are code constants (patches 0001, 0009, 0022); an environment variable of that name does nothing (found: ${INERT_GATE_VARS.filter((k) => !unset(env[k])).join(', ') || 'none'})`)
  // Optional numeric limits: a non-number is a mistake; a number outside the clamp is silently changed by the code.
  for (const [k, lo, hi] of [['SMARTVIDEO_AGENT_RATE_PER_USER_MIN', 1, 120], ['SMARTVIDEO_AGENT_RATE_PER_ORG_MIN', 1, 600], ['SMARTVIDEO_AGENT_MAX_STEPS', 1, 25], ['SMARTVIDEO_AGENT_MAX_OUTPUT_TOKENS', 256, 32768], ['SMARTVIDEO_AGENT_TIMEOUT_MS', 10000, 600000], ['SMARTVIDEO_WEBHOOKS_MAX_PER_ORG', 1, 50], ['SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE', 1, 600], ['SMARTVIDEO_INVITE_TTL_HOURS', 1, 336], ['WEBHOOK_TIMEOUT_MS', 1, 5000], ['VIDEO_RENDER_CONCURRENCY', 1, 4]]) {
    if (unset(env[k])) continue
    const n = num(env[k])
    ok(k, Number.isFinite(n), 'must be a number')
    if (Number.isFinite(n)) ok(`${k} range`, n >= lo && n <= hi, `the code clamps this to ${lo}-${hi} (or falls back to its default), so the value you set is not the value used`, 'WARN')
  }
  ok('VIDEO_RENDER_CONCURRENCY', env.VIDEO_RENDER_CONCURRENCY === '1', 'keep 1: a headless-Chromium render is the only heavy server job and the pod is sized for one', 'WARN')
  // Provider allow-list: it can only NARROW the code table (patch 0022).
  const allowedSocial = (env.SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS || '').split(',').map((x) => x.trim()).filter(Boolean)
  ok('social provider allow-list', allowedSocial.every((id) => nativeSocialProviders.enabled.includes(id)), `leave empty (every provider the classification table enables: ${nativeSocialProviders.enabled.join(', ')}) or list only some of them to narrow it; it can never add one. Unknown or disabled ids: ${allowedSocial.filter((id) => !nativeSocialProviders.enabled.includes(id)).join(', ') || 'none'}`)
  // PUB-02: the public halves of each host's POSTMILL_APPROVAL_SIGNING_KEY. Without them Bluesky Publish Now answers 503 (nothing can publish).
  let approvalKeys = null
  try { approvalKeys = JSON.parse(env.SMARTVIDEO_APPROVAL_PUBLIC_KEYS || '') } catch { /* reported below */ }
  const approvalOk = !!approvalKeys && typeof approvalKeys === 'object' && !Array.isArray(approvalKeys) && Object.keys(approvalKeys).length >= 1 && Object.values(approvalKeys).every((k) => (typeof k === 'string' && isEd25519Public(k)) || (Array.isArray(k) && k.length >= 1 && k.length <= 4 && k.every((x) => typeof x === 'string' && isEd25519Public(x)))) && (!apps || Object.keys(approvalKeys).every((id) => id in apps))
  ok('SMARTVIDEO_APPROVAL_PUBLIC_KEYS', approvalOk, 'must be JSON of host id (smartvid, go) -> ed25519 SPKI PEM, or a list of up to 4 PEMs while a host key is being rotated (the public half of that host\'s POSTMILL_APPROVAL_SIGNING_KEY). Unset: Bluesky Publish Now answers 503 not_configured and nothing publishes; MuAPI publishing is not affected', unset(env.SMARTVIDEO_APPROVAL_PUBLIC_KEYS) ? 'WARN' : 'FAIL')
  // Agent tools (optional, single host app): all of the group or none of it.
  const toolVars = AGENT_TOOL_VARS.filter((k) => !unset(env[k]))
  if (toolVars.length === 0) ok('agent tools', true, '')
  else {
    ok('agent tools: complete', toolVars.length === AGENT_TOOL_VARS.length, `partly configured; missing ${AGENT_TOOL_VARS.filter((k) => unset(env[k])).join(', ')}. The module throws at boot when a required variable is missing, so the backend would not start`)
    ok('agent tools: module path', /^\/[^\s]+\.mjs$/.test(env.SMARTVIDEO_AGENT_TOOLS_MODULE || ''), 'SMARTVIDEO_AGENT_TOOLS_MODULE must be the absolute path of the built .mjs file inside the image')
    ok('agent tools: actor private key', !unset(env.POSTMILL_AGENT_ACTOR_PRIVATE_KEY) && isEd25519Private(env.POSTMILL_AGENT_ACTOR_PRIVATE_KEY), 'POSTMILL_AGENT_ACTOR_PRIVATE_KEY must be an ed25519 PKCS8 PEM: its own pair, not the bridge or SSO key (gen-keys.mjs --agent-actor)')
    ok('agent tools: actor origin', httpsOrigin((env.POSTMILL_AGENT_ACTOR_ORIGIN || '') + '/') === httpsOrigin((env.FRONTEND_URL || '') + '/') && !!httpsOrigin((env.POSTMILL_AGENT_ACTOR_ORIGIN || '') + '/'), 'POSTMILL_AGENT_ACTOR_ORIGIN must be this service\'s own https origin (FRONTEND_URL)')
    ok('agent tools: host base URL', !!httpsOrigin((env.SMARTVIDEO_HOST_BASE_URL || '') + '/') && (!apps || Object.values(apps).some((a) => httpsOrigin(a.home) === httpsOrigin(env.SMARTVIDEO_HOST_BASE_URL + '/'))), 'SMARTVIDEO_HOST_BASE_URL must be the https origin of one host app listed in SSO_HOST_APPS')
    ok('agent tools: PAID_GENERATION', ['', '0', '1'].includes((env.POSTMILL_AGENT_PAID_GENERATION || '').trim()), 'only the exact value 1 lets an agent propose paid generations; anything else is off')
    ok('agent tools: spend ceiling', unset(env.POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL) || num(env.POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL) > 0, 'must be a positive number of US dollars (default 5)')
    ok('agent tools: one host app per service', !apps || Object.keys(apps).length < 2, 'the built tools module and SMARTVIDEO_HOST_BASE_URL serve ONE host app; this service lists two, so the other host\'s customers would get tools bound to the wrong app. Leave the agent tools off on the shared service until the module can choose the host', 'WARN')
  }
  // Local-testing escapes and TLS.
  for (const k of ['SSRF_ALLOWED_PRIVATE_CIDRS', 'INNGEST_DEV', 'NODE_EXTRA_CA_CERTS']) ok(`${k} unset`, unset(env[k]), 'local-testing setting; must not be set in a deployment')
  ok('SSO_INSECURE_COOKIE unset', env.SSO_INSECURE_COOKIE !== '1' && unset(env.SSO_INSECURE_COOKIE), 'local-testing setting; must not be set in a deployment')
  ok('TLS verification on', env.NODE_TLS_REJECT_UNAUTHORIZED !== '0', 'NODE_TLS_REJECT_UNAUTHORIZED=0 disables certificate checks')
  ok('self-hosted Inngest not chosen', unset(env.INNGEST_BASE_URL), 'INNGEST_BASE_URL points the SDK at a self-hosted Inngest: the hosted-versus-self-hosted decision is still open (DEPLOYMENT_CONFIGURATION.md)', 'WARN')
  return r
}

/** Build-time arguments (build-args.txt): baked into the image, so a wrong value means a rebuild. */
export function checkBuild(args, service = {}) {
  const { r, ok } = mk()
  let apps = null
  try { apps = JSON.parse(service.SSO_HOST_APPS || '') } catch { /* service group reports it */ }
  const homes = apps ? Object.values(apps).map((a) => httpsOrigin(a.home)).filter(Boolean) : []
  const list = (args.SMARTVIDEO_FRAME_ANCESTORS || '').split(',').map((x) => x.trim()).filter(Boolean)
  ok('SMARTVIDEO_FRAME_ANCESTORS', list.length >= 1 && list.length <= 10 && list.every((o) => !!httpsOrigin(o + '/') && !o.includes('*') && /\.[a-z]/i.test(new URL(o).hostname)), 'missing (the image then sends frame-ancestors \'none\' and neither host can embed Social), or an entry is not an exact https origin with a dotted host (no wildcard, no http, no path)')
  ok('frame ancestors cover every host', !apps || homes.every((h) => list.includes(h)), `must include every SSO_HOST_APPS home origin (${homes.join(', ') || 'none'})`)
  ok('frame ancestors are only the hosts', !apps || list.every((o) => homes.includes(o)), 'an origin that is not a host app may embed Social: remove it unless it is deliberate', 'WARN')
  const bridge = (args.NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => x.split('='))
  ok('NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS', bridge.length >= 1 && bridge.every(([o, id]) => !!httpsOrigin((o || '') + '/') && /^[a-z][a-z0-9_-]*$/.test(id || '')) && !bridge.some(([o]) => (o || '').includes('*')), 'missing or malformed: a comma list of <https origin>=<host id>, exact origins, no wildcard (e.g. https://smartvid.app=smartvid,https://go.smartvid.app=go)')
  ok('bridge hosts match SSO_HOST_APPS', !apps || bridge.every(([o, id]) => id in apps && httpsOrigin(apps[id].home) === o), 'each origin=id pair must be a host listed in SSO_HOST_APPS with that same home origin')
  const apiHost = (service.NEXT_PUBLIC_BACKEND_URL ? parseUrl(service.NEXT_PUBLIC_BACKEND_URL)?.host : '') || ''
  ok('SMARTVIDEO_API_HOST', !unset(args.SMARTVIDEO_API_HOST) && !/[/:]/.test(args.SMARTVIDEO_API_HOST || '') && (!apiHost || args.SMARTVIDEO_API_HOST === apiHost), 'a bare host name, equal to the host of NEXT_PUBLIC_BACKEND_URL (nginx serves the backend on it)')
  return r
}

export function checkHost(which, env) {
  const id = which === 'remix' ? 'smartvid' : 'go'
  const pub = which === 'remix' ? 'VITE_' : 'NEXT_PUBLIC_'
  const { r, ok } = mk()
  ok('POSTMILL_URL', !!httpsOrigin(env.POSTMILL_URL), 'must be the https origin of the shared service (no path); http is never accepted')
  ok('POSTMILL_HOST_APP', env.POSTMILL_HOST_APP === undefined || env.POSTMILL_HOST_APP === id, `this host's id is "${id}"`)
  ok('POSTMILL_SSO_PRIVATE_KEY', !unset(env.POSTMILL_SSO_PRIVATE_KEY) && isEd25519Private(env.POSTMILL_SSO_PRIVATE_KEY), 'must be an ed25519 PKCS8 PEM (newlines may be written as \\n)')
  ok('POSTMILL_BRIDGE_PRIVATE_KEY', !unset(env.POSTMILL_BRIDGE_PRIVATE_KEY) && isEd25519Private(env.POSTMILL_BRIDGE_PRIVATE_KEY), 'must be an ed25519 PKCS8 PEM')
  const pk = `${pub}POSTMILL_BRIDGE_PUBLIC_KEY`, po = `${pub}POSTMILL_BRIDGE_ORIGINS`
  ok(pk, !unset(env[pk]) && isEd25519Public(env[pk]), 'must be the ed25519 SPKI PEM public half of POSTMILL_BRIDGE_PRIVATE_KEY')
  if (isEd25519Private(env.POSTMILL_BRIDGE_PRIVATE_KEY || '') && isEd25519Public(env[pk] || '')) ok(`${pk} matches the private key`, publicOf(env.POSTMILL_BRIDGE_PRIVATE_KEY) === pem(env[pk]).trim(), 'public and private bridge keys are not a pair')
  ok('bridge origins', !!env.POSTMILL_BRIDGE_ORIGINS && env.POSTMILL_BRIDGE_ORIGINS.split(',').every((o) => !!httpsOrigin(o.trim() + '/')) && env[po] === env.POSTMILL_BRIDGE_ORIGINS, `POSTMILL_BRIDGE_ORIGINS and ${po} must be the same exact https origins, no wildcard, no http`)
  ok('bridge origin = POSTMILL_URL', httpsOrigin(env.POSTMILL_URL || '') !== null && (env.POSTMILL_BRIDGE_ORIGINS || '').split(',').map((s) => s.trim()).includes(httpsOrigin(env.POSTMILL_URL || '')), 'POSTMILL_URL origin must be one of the bridge origins')
  ok('SSO key distinct from bridge key', !!env.POSTMILL_SSO_PRIVATE_KEY && env.POSTMILL_SSO_PRIVATE_KEY !== env.POSTMILL_BRIDGE_PRIVATE_KEY, 'use separate keys')
  // Optional approvals signing key (host side of Publish Now) and agent actor verification key.
  if (!unset(env.POSTMILL_APPROVAL_SIGNING_KEY)) ok('POSTMILL_APPROVAL_SIGNING_KEY', isEd25519Private(env.POSTMILL_APPROVAL_SIGNING_KEY) && env.POSTMILL_APPROVAL_SIGNING_KEY !== env.POSTMILL_BRIDGE_PRIVATE_KEY && env.POSTMILL_APPROVAL_SIGNING_KEY !== env.POSTMILL_SSO_PRIVATE_KEY, 'must be its own ed25519 PKCS8 PEM, not the bridge or SSO key')
  const actorPub = env.POSTMILL_AGENT_ACTOR_PUBLIC_KEY, actorOrigins = env.POSTMILL_AGENT_ACTOR_ORIGINS
  if (!unset(actorPub) || !unset(actorOrigins)) {
    ok('POSTMILL_AGENT_ACTOR_PUBLIC_KEY', !unset(actorPub) && isEd25519Public(actorPub), 'must be an ed25519 SPKI PEM (the public half of the service POSTMILL_AGENT_ACTOR_PRIVATE_KEY); a half-configured pair refuses every actor token')
    ok('POSTMILL_AGENT_ACTOR_ORIGINS', !unset(actorOrigins) && actorOrigins.split(',').every((o) => !!httpsOrigin(o.trim() + '/')), 'comma-separated exact https Postmill origins, no wildcard, no http')
    ok('actor key distinct from bridge key', !unset(actorPub) && actorPub !== env[pk], 'the actor token must not use the bridge key pair')
  }
  // Spend ledger caps (needed for any paid spend; the ledger itself is migration 0005, not applied).
  const d = num(env.POSTMILL_SPEND_DAILY_CAP_USD), m = num(env.POSTMILL_SPEND_MONTHLY_CAP_USD)
  const anyCap = !unset(env.POSTMILL_SPEND_DAILY_CAP_USD) || !unset(env.POSTMILL_SPEND_MONTHLY_CAP_USD)
  ok('spend caps', anyCap, 'neither POSTMILL_SPEND_DAILY_CAP_USD nor POSTMILL_SPEND_MONTHLY_CAP_USD is set: no paid spend is approved or granted (render-only tokens). That is the safe default; set a cap only when paid generation is approved', 'WARN')
  if (anyCap) ok('spend caps valid', (unset(env.POSTMILL_SPEND_DAILY_CAP_USD) || d > 0) && (unset(env.POSTMILL_SPEND_MONTHLY_CAP_USD) || m > 0) && (Number.isNaN(d) || Number.isNaN(m) || m >= d), 'each cap must be a positive number of US dollars and the monthly cap at least the daily cap')
  return r
}

export function checkCross(service, remix, ohb) {
  const { r, ok } = mk()
  let apps = {}
  try { apps = JSON.parse(service.SSO_HOST_APPS || '{}') } catch { /* service check reports it */ }
  for (const [which, host, id] of [['remix', remix, 'smartvid'], ['ohb', ohb, 'go']]) {
    let match = false
    try { match = !!apps[id] && isEd25519Private(host.POSTMILL_SSO_PRIVATE_KEY || '') && publicOf(host.POSTMILL_SSO_PRIVATE_KEY) === pem(apps[id].publicKeyPem).trim() } catch { /* mismatch */ }
    ok(`${which}: broker has this host's public key`, match, `SSO_HOST_APPS["${id}"] is not the public half of ${which}'s POSTMILL_SSO_PRIVATE_KEY (sign-in would fail with bad-signature)`)
    ok(`${which}: same service URL`, httpsOrigin(host.POSTMILL_URL || '') === httpsOrigin(service.FRONTEND_URL || ''), `POSTMILL_URL must equal the service FRONTEND_URL`)
    const home = apps[id]?.home
    // The approval signing key of this host must be the one the service verifies against (when both sides are filled in).
    let approval = null
    try { approval = JSON.parse(service.SMARTVIDEO_APPROVAL_PUBLIC_KEYS || '') } catch { /* service check reports it */ }
    if (approval && approval[id] && !unset(host.POSTMILL_APPROVAL_SIGNING_KEY) && isEd25519Private(host.POSTMILL_APPROVAL_SIGNING_KEY)) {
      const accepted = [].concat(approval[id]).map((k) => pem(k).trim())
      ok(`${which}: service verifies this host's approvals`, accepted.includes(publicOf(host.POSTMILL_APPROVAL_SIGNING_KEY)), `SMARTVIDEO_APPROVAL_PUBLIC_KEYS["${id}"] does not contain the public half of ${which}'s POSTMILL_APPROVAL_SIGNING_KEY: every Publish Now would be refused`)
    }
    if (!unset(service.POSTMILL_AGENT_ACTOR_PRIVATE_KEY) && httpsOrigin((service.SMARTVIDEO_HOST_BASE_URL || '') + '/') === httpsOrigin(home || '') && isEd25519Private(service.POSTMILL_AGENT_ACTOR_PRIVATE_KEY)) {
      ok(`${which}: agent actor key pair`, !unset(host.POSTMILL_AGENT_ACTOR_PUBLIC_KEY) && isEd25519Public(host.POSTMILL_AGENT_ACTOR_PUBLIC_KEY) && publicOf(service.POSTMILL_AGENT_ACTOR_PRIVATE_KEY) === pem(host.POSTMILL_AGENT_ACTOR_PUBLIC_KEY).trim(), `this host is the agent tools host (SMARTVIDEO_HOST_BASE_URL) but its POSTMILL_AGENT_ACTOR_PUBLIC_KEY is not the public half of the service's actor key: every actor token is refused`)
    }
  }
  ok('the two hosts use different keys', remix.POSTMILL_SSO_PRIVATE_KEY !== ohb.POSTMILL_SSO_PRIVATE_KEY && remix.POSTMILL_BRIDGE_PRIVATE_KEY !== ohb.POSTMILL_BRIDGE_PRIVATE_KEY, 'each app needs its own SSO and bridge keys so one cannot mint the other\'s identities')
  return r
}

/** PASS/WARN/FAIL table for one group. */
export function formatTable(title, rows) {
  const w = Math.min(46, Math.max(5, ...rows.map((x) => x.name.length)))
  const lines = [`\n${title}`, `  ${'STATUS'.padEnd(6)} ${'CHECK'.padEnd(w)}  DETAIL`]
  for (const x of rows) lines.push(`  ${x.status.padEnd(6)} ${x.name.padEnd(w)}  ${x.why || ''}`.trimEnd())
  const c = (s) => rows.filter((x) => x.status === s).length
  lines.push(`  ${c('PASS')} pass, ${c('WARN')} warn, ${c('FAIL')} fail`)
  return lines.join('\n')
}

export function runCli(argv, { stdout = (s) => console.log(s), stderr = (s) => console.error(s), processEnv = process.env, read = (p) => readFileSync(p, 'utf8') } = {}) {
  const a = argv.slice(0)
  const opt = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined }
  const flag = (k) => a.includes(k)
  const usage = 'usage: preflight.mjs service <file>|--env | host remix|ohb <file>|--env | all --service f --remix f --ohb f [--build-args f] [--mode beam|always-on] [--dry] [--strict]'
  const mode = opt('--mode') || 'beam'
  if (!['beam', 'always-on'].includes(mode)) { stderr(`unknown --mode ${mode}\n${usage}`); return 2 }
  // --dry: environment only. Reading files named on the command line is allowed (they ARE the environment); nothing else is read and nothing is contacted.
  const load = (p) => parseEnv(read(p))
  const groups = []
  try {
    if (a[0] === 'service') {
      const s = a[1] && !a[1].startsWith('--') ? load(a[1]) : { ...processEnv }
      groups.push(['service', checkService(s, { mode })])
      const ba = opt('--build-args')
      groups.push(['build arguments', ba ? checkBuild(load(ba), s) : [{ name: 'build arguments', status: 'WARN', why: 'not given: pass --build-args build-args.txt to check frame ancestors and bridge hosts (baked into the image)' }]])
    } else if (a[0] === 'host' && ['remix', 'ohb'].includes(a[1])) {
      groups.push([`host ${a[1]}`, checkHost(a[1], a[2] && !a[2].startsWith('--') ? load(a[2]) : { ...processEnv })])
    } else if (a[0] === 'all') {
      for (const k of ['--service', '--remix', '--ohb']) if (!opt(k)) { stderr(`missing ${k}\n${usage}`); return 2 }
      const s = load(opt('--service')), rm = load(opt('--remix')), oh = load(opt('--ohb'))
      const ba = opt('--build-args')
      groups.push(['service', checkService(s, { mode })], ['build arguments', ba ? checkBuild(load(ba), s) : [{ name: 'build arguments', status: 'FAIL', why: 'not given: pass --build-args build-args.txt (frame ancestors and bridge hosts are baked into the image and must be checked)' }]], ['remix-new-editor host', checkHost('remix', rm)], ['OpenHiggsBolt host', checkHost('ohb', oh)], ['cross-checks', checkCross(s, rm, oh)])
    } else { stderr(usage); return 2 }
  } catch (e) { stderr(`preflight: ${e.code === 'ENOENT' ? `file not found: ${e.path}` : e.message}`); return 2 }
  let fails = 0, warns = 0
  for (const [t, rows] of groups) { stdout(formatTable(t, rows)); fails += rows.filter((x) => x.status === 'FAIL').length; warns += rows.filter((x) => x.status === 'WARN').length }
  const strict = flag('--strict')
  const bad = fails + (strict ? warns : 0)
  stdout(`\n${fails ? `${fails} FAIL: not ready to deploy` : strict && warns ? `${warns} WARN under --strict: not ready` : 'no FAIL: configuration is consistent (this does not test the services themselves; nothing was contacted)'}`)
  return bad ? 1 : 0
}

if (import.meta.url === `file://${process.argv[1]}`) process.exit(runCli(process.argv.slice(2)))
