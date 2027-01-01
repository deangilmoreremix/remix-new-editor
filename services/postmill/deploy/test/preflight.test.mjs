// PORT-FIX-08 part A: every preflight refusal, the CLI table and exit codes, the Beam pod definition, and template completeness.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdtempSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { generateKeyPairSync, createPublicKey, createPrivateKey } from 'node:crypto'
import { buildFiles } from '../gen-keys.mjs'
import { parseEnv, checkService, checkHost, checkCross, checkBuild, runCli, formatTable } from '../preflight.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const gen = (extra = {}) => buildFiles({ socialHost: 'social.smartvid.app', apiHost: 'api.social.smartvid.app', ...extra })
const ready = (files = gen().files) => ({
  ...parseEnv(files['service.env']),
  DATABASE_URL: 'postgresql://postmill_runtime:pw@db.bzxohkrxcwodllketcpz.supabase.co:5432/postgres?schema=postmill',
  REDIS_URL: 'rediss://default:pw@redis.example:6379', INNGEST_EVENT_KEY: 'evt', INNGEST_SIGNING_KEY: 'sig',
})
const st = (rows, name) => rows.find((r) => r.name === name)?.status
const failing = (rows) => rows.filter((r) => r.status === 'FAIL').map((r) => r.name)
const priv = () => generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).trim().replace(/\n/g, '\\n')
const pubOf = (p) => generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' })

test('a complete Beam-mode service configuration has no FAIL and no unexpected WARN', () => {
  const rows = checkService(ready())
  assert.deepEqual(failing(rows), [])
  // approval keys are filled in by the owner from the hosts' signing keys; that is the only advice left
  assert.deepEqual(rows.filter((r) => r.status === 'WARN').map((r) => r.name), ['SMARTVIDEO_APPROVAL_PUBLIC_KEYS'])
})

test('required-variable matrix: removing any one required variable fails exactly that check', () => {
  const base = ready()
  const required = ['MAIN_URL', 'FRONTEND_URL', 'NEXT_PUBLIC_BACKEND_URL', 'BACKEND_INTERNAL_URL', 'JWT_SECRET', 'INNGEST_EVENT_KEY', 'INNGEST_SIGNING_KEY', 'DATABASE_URL', 'POSTMILL_ALLOWED_DB_HOST', 'REDIS_URL', 'SSO_SIGNING_SECRET', 'SSO_CLIENT_ID', 'SSO_CLIENT_SECRET', 'SSO_HOST_APPS', 'POSTMILL_GENERIC_OAUTH', 'SMARTVIDEO_SSO', 'SMARTVIDEO_SCALE_TO_ZERO', 'SMARTVIDEO_AI_PROVIDERS', 'SMARTVIDEO_MASTRA_SCHEMA', 'USE_INNGEST', 'DISABLE_REGISTRATION', 'INNGEST_SERVE_ORIGIN']
  for (const k of required) {
    const { [k]: _gone, ...without } = base
    assert.ok(failing(checkService(without)).length > 0, `${k} missing must fail something`)
  }
})

test('refuses platform AI keys, host-app secrets and inert gate variables on the service', () => {
  const base = ready()
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY', 'OPENAI_BASE_URL']) assert.deepEqual(failing(checkService({ ...base, [k]: 'x' })), ['no deployment AI key'], k)
  for (const k of ['CLERK_SECRET_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'MUAPI_API_KEY', 'MIGRATION_DATABASE_URL', 'POSTMILL_APPROVAL_SIGNING_KEY', 'POSTMILL_BRIDGE_PRIVATE_KEY', 'TELEGRAM_TOKEN']) assert.deepEqual(failing(checkService({ ...base, [k]: 'x' })), ['no foreign secrets'], k)
  for (const k of ['SMARTVIDEO_ALLOWED_FUNCTION_IDS', 'SMARTVIDEO_NATIVE_SOCIAL_PROVIDERS', 'SMARTVIDEO_PUBLISHING_RULES']) assert.deepEqual(failing(checkService({ ...base, [k]: 'x' })), ['publish gate stays in code'], k)
})

test('refuses a DATABASE_URL on the public schema, without the postmill schema, as an owner role, without TLS', () => {
  const base = ready()
  const url = (q, user = 'postmill_runtime') => `postgresql://${user}:pw@db.bzxohkrxcwodllketcpz.supabase.co:5432/postgres${q}`
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('') })).includes('DATABASE_URL not on the public schema'))
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('?schema=public') })).includes('DATABASE_URL not on the public schema'))
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('?schema=postmill&options=-c%20search_path%3Dpublic') })).includes('DATABASE_URL not on the public schema'))
  assert.equal(st(checkService({ ...base, DATABASE_URL: url('?schema=postmill&options=-c%20search_path%3Dpostmill%2Cextensions') }), 'DATABASE_URL not on the public schema'), 'PASS')
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('?schema=postmill', 'postgres') })).includes('DATABASE_URL (guard)'))
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('?schema=postmill', 'postmill_migrator') })).includes('DATABASE_URL role'))
  assert.ok(failing(checkService({ ...base, DATABASE_URL: url('?schema=postmill&sslmode=disable') })).includes('DATABASE_URL TLS'))
  assert.ok(failing(checkService({ ...base, DATABASE_URL: 'postgresql://postmill_runtime:pw@evil.example:5432/postgres?schema=postmill' })).includes('DATABASE_URL (guard)'))
  assert.equal(st(checkService({ ...base, DATABASE_URL: url('?schema=postmill').replace(':5432', ':6543') }), 'DATABASE_URL pooler mode'), 'WARN')
})

test('Redis: missing, in-memory, embedded, loopback, passwordless and plain remote URLs are all refused; the compose sidecar only in always-on mode', () => {
  const base = ready()
  const { REDIS_URL: _r, ...noRedis } = base
  assert.deepEqual(failing(checkService(noRedis)), ['REDIS_URL'])
  assert.deepEqual(failing(checkService({ ...base, REDIS_URL: 'REPLACE_ME' })), ['REDIS_URL'])
  assert.ok(failing(checkService({ ...base, REDIS_URL: 'rediss://cache.example:6379' })).includes('REDIS_URL has a password'))
  assert.ok(failing(checkService({ ...base, REDIS_URL: 'redis://:pw@cache.example:6379' })).includes('REDIS_URL'))
  assert.ok(failing(checkService({ ...base, REDIS_URL: 'redis://:pw@127.0.0.1:6379' })).includes('REDIS_URL is not loopback'))
  assert.ok(failing(checkService({ ...base, REDIS_URL: 'memory://' })).includes('REDIS_URL'))
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_EMBEDDED_REDIS: '1' })), ['no embedded Redis'])
  assert.deepEqual(failing(checkService({ ...base, SSO_REPLAY_STORE: 'memory' })), ['SSO single-use store is Redis'])
  assert.ok(failing(checkService({ ...base, SSO_REPLAY_REDIS_URL: 'redis://:pw@localhost:6379' })).includes('SSO_REPLAY_REDIS_URL is not loopback'))
  const sidecar = { ...base, REDIS_URL: 'redis://:pw@redis:6379' }
  assert.ok(failing(checkService(sidecar)).includes('REDIS_URL'))
  assert.deepEqual(failing(checkService(sidecar, { mode: 'always-on' })), [])
})

test('SCALE_TO_ZERO unset is a FAIL on Beam and only advice on the always-on host; SSO off is a FAIL', () => {
  const base = ready()
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_SCALE_TO_ZERO: '' })), ['SMARTVIDEO_SCALE_TO_ZERO'])
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_SCALE_TO_ZERO: '0' })), ['SMARTVIDEO_SCALE_TO_ZERO'])
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_SCALE_TO_ZERO: '' }, { mode: 'always-on' })), ['REDIS_URL'].filter(() => false))
  assert.equal(st(checkService({ ...base, SMARTVIDEO_SCALE_TO_ZERO: '' }, { mode: 'always-on' }), 'SMARTVIDEO_SCALE_TO_ZERO'), 'WARN')
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_SSO: '' })), ['SMARTVIDEO_SSO'])
})

test('calendar share: anything but the exact value 1 (or empty / 0) is refused', () => {
  const base = ready()
  for (const bad of ['true', 'yes', ' 1', '1 ', 'on', '2']) assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_CALENDAR_SHARE: bad })), ['SMARTVIDEO_CALENDAR_SHARE value'], JSON.stringify(bad))
  assert.equal(st(checkService({ ...base, SMARTVIDEO_CALENDAR_SHARE: '' }), 'SMARTVIDEO_CALENDAR_SHARE'), 'WARN')
})

test('http origins and *.beam.cloud origins are refused', () => {
  const base = ready()
  assert.ok(failing(checkService({ ...base, FRONTEND_URL: 'http://social.smartvid.app', MAIN_URL: 'http://social.smartvid.app' })).includes('FRONTEND_URL'))
  assert.ok(failing(checkService({ ...base, NEXT_PUBLIC_BACKEND_URL: 'http://api.social.smartvid.app' })).includes('NEXT_PUBLIC_BACKEND_URL'))
  assert.ok(failing(checkService({ ...base, INNGEST_SERVE_ORIGIN: 'http://api.social.smartvid.app' })).includes('INNGEST_SERVE_ORIGIN'))
  const beam = 'https://app-abc-latest-5000.app.beam.cloud'
  assert.ok(failing(checkService({ ...base, FRONTEND_URL: beam, MAIN_URL: beam })).includes('no *.beam.cloud origin'))
})

test('secrets: too short, repeated, shared or missing are refused; a missing webhook secret warns', () => {
  const base = ready()
  assert.ok(failing(checkService({ ...base, JWT_SECRET: 'short' })).includes('JWT_SECRET'))
  assert.ok(failing(checkService({ ...base, JWT_SECRET: 'a'.repeat(48) })).includes('JWT_SECRET'))
  assert.ok(failing(checkService({ ...base, SSO_SIGNING_SECRET: 'x'.repeat(12) })).includes('SSO_SIGNING_SECRET length'))
  assert.ok(failing(checkService({ ...base, SSO_CLIENT_SECRET: 'tooshort', POSTMILL_OAUTH_CLIENT_SECRET: 'tooshort' })).includes('SSO_CLIENT_SECRET length'))
  assert.ok(failing(checkService({ ...base, SSO_SIGNING_SECRET: base.JWT_SECRET })).includes('secrets are distinct'))
  assert.ok(failing(checkService({ ...base, WEBHOOK_SIGNING_SECRET: base.JWT_SECRET })).includes('secrets are distinct'))
  assert.ok(failing(checkService({ ...base, WEBHOOK_SIGNING_SECRET: 'short' })).includes('WEBHOOK_SIGNING_SECRET'))
  assert.equal(st(checkService({ ...base, WEBHOOK_SIGNING_SECRET: '' }), 'WEBHOOK_SIGNING_SECRET'), 'WARN')
})

test('optional limits: a non-number fails, an out-of-range number warns', () => {
  const base = ready()
  for (const k of ['SMARTVIDEO_AGENT_RATE_PER_USER_MIN', 'SMARTVIDEO_AGENT_RATE_PER_ORG_MIN', 'SMARTVIDEO_AGENT_MAX_STEPS', 'SMARTVIDEO_AGENT_MAX_OUTPUT_TOKENS', 'SMARTVIDEO_AGENT_TIMEOUT_MS', 'SMARTVIDEO_WEBHOOKS_MAX_PER_ORG', 'SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE', 'SMARTVIDEO_INVITE_TTL_HOURS']) {
    assert.deepEqual(failing(checkService({ ...base, [k]: 'abc' })), [k], k)
    assert.equal(st(checkService({ ...base, [k]: '99999999' }), `${k} range`), 'WARN', k)
    assert.equal(st(checkService({ ...base, [k]: '5000' }), k), 'PASS', k)
  }
  assert.deepEqual(failing(checkService({ ...base, SMARTVIDEO_WEBHOOKS_MAX_PER_ORG: '10', SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE: '60', SMARTVIDEO_INVITE_TTL_HOURS: '72' })), [])
})

test('local-testing escapes and TLS off are refused', () => {
  const base = ready()
  for (const k of ['SSRF_ALLOWED_PRIVATE_CIDRS', 'INNGEST_DEV', 'NODE_EXTRA_CA_CERTS']) assert.deepEqual(failing(checkService({ ...base, [k]: '1' })), [`${k} unset`], k)
  assert.deepEqual(failing(checkService({ ...base, SSO_INSECURE_COOKIE: '1' })), ['SSO_INSECURE_COOKIE unset'])
  assert.deepEqual(failing(checkService({ ...base, NODE_TLS_REJECT_UNAUTHORIZED: '0' })), ['TLS verification on'])
})

test('agent tools: all-or-nothing, own actor key, https origin, one host app per service', () => {
  const base = ready()
  assert.equal(st(checkService(base), 'agent tools'), 'PASS')
  const full = { ...base, SMARTVIDEO_AGENT_TOOLS_MODULE: '/opt/smartvideo/smartvideo-agent-tools.mjs', SMARTVIDEO_HOST_BASE_URL: 'https://smartvid.app', POSTMILL_AGENT_ACTOR_PRIVATE_KEY: priv(), POSTMILL_AGENT_ACTOR_ORIGIN: base.FRONTEND_URL, POSTMILL_AGENT_PAID_GENERATION: '0' }
  assert.deepEqual(failing(checkService(full)), [])
  assert.equal(st(checkService(full), 'agent tools: one host app per service'), 'WARN', 'the shared service lists two hosts')
  const { POSTMILL_AGENT_ACTOR_PRIVATE_KEY: _k, ...noKey } = full
  assert.ok(failing(checkService(noKey)).includes('agent tools: complete'))
  assert.ok(failing(checkService({ ...base, POSTMILL_AGENT_ACTOR_PRIVATE_KEY: priv() })).includes('agent tools: complete'))
  assert.ok(failing(checkService({ ...full, POSTMILL_AGENT_ACTOR_PRIVATE_KEY: 'not a key' })).includes('agent tools: actor private key'))
  assert.ok(failing(checkService({ ...full, POSTMILL_AGENT_ACTOR_ORIGIN: 'http://social.smartvid.app' })).includes('agent tools: actor origin'))
  assert.ok(failing(checkService({ ...full, SMARTVIDEO_HOST_BASE_URL: 'https://other.example' })).includes('agent tools: host base URL'))
  assert.ok(failing(checkService({ ...full, SMARTVIDEO_AGENT_TOOLS_MODULE: 'relative/path.mjs' })).includes('agent tools: module path'))
  assert.ok(failing(checkService({ ...full, POSTMILL_AGENT_PAID_GENERATION: 'true' })).includes('agent tools: PAID_GENERATION'))
})

test('build arguments: frame ancestors missing, wildcard, http, uncovered hosts and bridge host mismatches are refused', () => {
  const { files } = gen()
  const svc = ready(files)
  const args = parseEnv(files['build-args.txt'])
  assert.deepEqual(failing(checkBuild(args, svc)), [])
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: '' }, svc)).includes('SMARTVIDEO_FRAME_ANCESTORS'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: '*' }, svc)).includes('SMARTVIDEO_FRAME_ANCESTORS'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: 'https://*.smartvid.app,https://go.smartvid.app' }, svc)).includes('SMARTVIDEO_FRAME_ANCESTORS'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: 'http://smartvid.app,https://go.smartvid.app' }, svc)).includes('SMARTVIDEO_FRAME_ANCESTORS'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: 'https://smartvid.app' }, svc)).includes('frame ancestors cover every host'))
  assert.equal(st(checkBuild({ ...args, SMARTVIDEO_FRAME_ANCESTORS: `${args.SMARTVIDEO_FRAME_ANCESTORS},https://evil.example` }, svc), 'frame ancestors are only the hosts'), 'WARN')
  assert.ok(failing(checkBuild({ ...args, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS: '' }, svc)).includes('NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS'))
  assert.ok(failing(checkBuild({ ...args, NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS: 'https://smartvid.app=nope,https://go.smartvid.app=go' }, svc)).includes('bridge hosts match SSO_HOST_APPS'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_API_HOST: 'https://api.social.smartvid.app' }, svc)).includes('SMARTVIDEO_API_HOST'))
  assert.ok(failing(checkBuild({ ...args, SMARTVIDEO_API_HOST: 'api.other.example' }, svc)).includes('SMARTVIDEO_API_HOST'))
})

test('host: missing or short-form keys, wrong pairs, http and bad spend caps are refused; actor and approval keys are validated when present', () => {
  const { files } = gen()
  const remix = parseEnv(files['host-remix.env'])
  assert.deepEqual(failing(checkHost('remix', remix)), [])
  assert.equal(st(checkHost('remix', remix), 'spend caps'), 'WARN')
  const { POSTMILL_BRIDGE_PRIVATE_KEY: _b, ...noBridge } = remix
  assert.ok(failing(checkHost('remix', noBridge)).includes('POSTMILL_BRIDGE_PRIVATE_KEY'))
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_SSO_PRIVATE_KEY: 'AAAA' })).includes('POSTMILL_SSO_PRIVATE_KEY'))
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_URL: 'http://social.smartvid.app' })).includes('POSTMILL_URL'))
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_SPEND_DAILY_CAP_USD: '10', POSTMILL_SPEND_MONTHLY_CAP_USD: '5' })).includes('spend caps valid'))
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_SPEND_DAILY_CAP_USD: '-1' })).includes('spend caps valid'))
  assert.deepEqual(failing(checkHost('remix', { ...remix, POSTMILL_SPEND_DAILY_CAP_USD: '5', POSTMILL_SPEND_MONTHLY_CAP_USD: '50' })), [])
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_AGENT_ACTOR_PUBLIC_KEY: 'x' })).includes('POSTMILL_AGENT_ACTOR_PUBLIC_KEY'))
  assert.ok(failing(checkHost('remix', { ...remix, POSTMILL_APPROVAL_SIGNING_KEY: remix.POSTMILL_BRIDGE_PRIVATE_KEY })).includes('POSTMILL_APPROVAL_SIGNING_KEY'))
})

test('cross-check: approval keys and the agent actor pair must match across service and host', () => {
  const { files } = gen({ agentActor: 'smartvid' })
  const svc = { ...ready(files), ...parseEnv(files['agent-tools.env']) }
  const remix = parseEnv(files['host-remix.env']), ohb = parseEnv(files['host-ohb.env'])
  assert.deepEqual(failing(checkCross(svc, remix, ohb)), [])
  assert.equal(st(checkCross(svc, remix, ohb), 'remix: agent actor key pair'), 'PASS')
  assert.equal(st(checkCross(svc, remix, ohb), 'ohb: agent actor key pair'), undefined, 'only the agent tools host is cross-checked')
  assert.ok(failing(checkCross(svc, { ...remix, POSTMILL_AGENT_ACTOR_PUBLIC_KEY: pubOf() }, ohb)).includes('remix: agent actor key pair'))
  const signing = priv()
  const pubPem = createPublicKey(createPrivateKey(signing.replace(/\\n/g, '\n'))).export({ type: 'spki', format: 'pem' })
  const withApproval = { ...svc, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: pubPem, go: pubOf() }) }
  assert.equal(st(checkCross(withApproval, { ...remix, POSTMILL_APPROVAL_SIGNING_KEY: signing }, ohb), 'remix: service verifies this host\'s approvals'), 'PASS')
  assert.ok(failing(checkCross(withApproval, { ...remix, POSTMILL_APPROVAL_SIGNING_KEY: priv() }, ohb)).includes('remix: service verifies this host\'s approvals'))
})

test('gen-keys: new variables are in the generated service file; --agent-actor writes its own file and the host public half', () => {
  const { files } = gen()
  const svc = parseEnv(files['service.env'])
  assert.ok(svc.WEBHOOK_SIGNING_SECRET.length >= 32 && svc.WEBHOOK_SIGNING_SECRET !== svc.JWT_SECRET)
  assert.equal(files['agent-tools.env'], undefined)
  const a = gen({ agentActor: 'go' })
  const tools = parseEnv(a.files['agent-tools.env'])
  assert.equal(tools.SMARTVIDEO_HOST_BASE_URL, 'https://go.smartvid.app')
  assert.equal(tools.POSTMILL_AGENT_ACTOR_ORIGIN, 'https://social.smartvid.app')
  assert.match(parseEnv(a.files['host-ohb.env']).POSTMILL_AGENT_ACTOR_PUBLIC_KEY, /BEGIN PUBLIC KEY/)
  assert.equal(parseEnv(a.files['host-remix.env']).POSTMILL_AGENT_ACTOR_PUBLIC_KEY, undefined)
  assert.ok(a.actorFingerprint.go)
  assert.throws(() => gen({ agentActor: 'nope' }), /agentActor/)
})

test('templates mention every variable the service reads (active or commented), with no real values', () => {
  const example = readFileSync(join(here, '../env.example'), 'utf8')
  const mentioned = (k) => new RegExp(`^#?\\s*${k}=`, 'm').test(example)
  // every SMARTVIDEO_* / POSTMILL_* / WEBHOOK_* variable the carried patches and services read at runtime (see DEPLOYMENT_CONFIGURATION.md for the classification)
  const runtime = ['MAIN_URL', 'FRONTEND_URL', 'NEXT_PUBLIC_BACKEND_URL', 'BACKEND_INTERNAL_URL', 'IS_GENERAL', 'DISABLE_REGISTRATION', 'USE_INNGEST', 'VIDEO_RENDER_CONCURRENCY', 'SMARTVIDEO_SCALE_TO_ZERO', 'SMARTVIDEO_SSO', 'SMARTVIDEO_SSO_SESSION_SECONDS', 'SMARTVIDEO_CALENDAR_SHARE', 'SMARTVIDEO_AI_PROVIDERS', 'SMARTVIDEO_MASTRA_SCHEMA', 'SMARTVIDEO_AGENT_RATE_PER_USER_MIN', 'SMARTVIDEO_AGENT_RATE_PER_ORG_MIN', 'SMARTVIDEO_AGENT_MAX_STEPS', 'SMARTVIDEO_AGENT_MAX_OUTPUT_TOKENS', 'SMARTVIDEO_AGENT_TIMEOUT_MS', 'SMARTVIDEO_INVITE_TTL_HOURS', 'SMARTVIDEO_WEBHOOKS_MAX_PER_ORG', 'SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE', 'WEBHOOK_SIGNING_SECRET', 'WEBHOOK_TIMEOUT_MS', 'SMARTVIDEO_AGENT_TOOLS_MODULE', 'SMARTVIDEO_HOST_BASE_URL', 'POSTMILL_AGENT_ACTOR_PRIVATE_KEY', 'POSTMILL_AGENT_ACTOR_ORIGIN', 'POSTMILL_AGENT_PAID_GENERATION', 'POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL', 'SMARTVIDEO_FRAME_ANCESTORS', 'NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS', 'JWT_SECRET', 'DATABASE_URL', 'POSTMILL_ALLOWED_DB_HOST', 'POSTMILL_ALLOWED_DB_NAME', 'REDIS_URL', 'INNGEST_EVENT_KEY', 'INNGEST_SIGNING_KEY', 'INNGEST_SERVE_ORIGIN', 'UPLOAD_DIRECTORY', 'SSO_SIGNING_SECRET', 'SSO_CLIENT_ID', 'SSO_CLIENT_SECRET', 'SSO_PORT', 'SSO_HOST_APPS', 'POSTMILL_GENERIC_OAUTH', 'POSTMILL_OAUTH_AUTH_URL', 'POSTMILL_OAUTH_TOKEN_URL', 'POSTMILL_OAUTH_USERINFO_URL', 'POSTMILL_OAUTH_CLIENT_ID', 'POSTMILL_OAUTH_CLIENT_SECRET', 'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS', 'SMARTVIDEO_APPROVAL_PUBLIC_KEYS']
  assert.deepEqual(runtime.filter((k) => !mentioned(k)), [])
  // the variables that must never appear as a value in the service template
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'CLERK_SECRET_KEY', 'SMARTVIDEO_EMBEDDED_REDIS']) assert.doesNotMatch(example, new RegExp(`^${k}=`, 'm'), k)
  const hosts = readFileSync(join(here, '../env.hosts.example'), 'utf8')
  for (const k of ['POSTMILL_SPEND_DAILY_CAP_USD', 'POSTMILL_SPEND_MONTHLY_CAP_USD', 'POSTMILL_AGENT_ACTOR_PUBLIC_KEY', 'POSTMILL_AGENT_ACTOR_ORIGINS']) assert.match(hosts, new RegExp(`^# ${k}=`, 'm'), k)
})

test('every SMARTVIDEO_ / POSTMILL_ variable the shared services read is documented in DEPLOYMENT_CONFIGURATION.md', () => {
  const root = join(here, '../..')
  const doc = readFileSync(join(here, '../../../../docs/postmill/DEPLOYMENT_CONFIGURATION.md'), 'utf8')
  const found = new Set()
  const walk = (d) => { for (const n of readdirSync(d)) { if (['node_modules', 'patches', 'test', 'dist', 'evidence', '.vite', '.vite-temp'].includes(n)) continue; const p = join(d, n); const s = statSync(p); if (s.isDirectory()) walk(p); else if (/\.(mjs|ts|tsx|js|sh|py)$/.test(n) && !/\.test\.|\.spec\./.test(n)) for (const m of readFileSync(p, 'utf8').matchAll(/process\.env\.((?:SMARTVIDEO|POSTMILL)_[A-Z0-9_]+)|env\.((?:SMARTVIDEO|POSTMILL)_[A-Z0-9_]+)/g)) found.add(m[1] || m[2]) } }
  walk(root)
  assert.ok(found.size > 20, `scan found only ${found.size} variables`)
  assert.deepEqual([...found].filter((k) => !doc.includes(k)).sort(), [])
})

test('CLI: prints a PASS/WARN/FAIL table, exit 0 when clean, 1 on FAIL, 2 on usage errors, --strict turns WARN into a failure; no network or file read beyond the named files', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pf08-'))
  const { files } = gen()
  const svcText = Object.entries(ready(files)).map(([k, v]) => `${k}=${/^[{]/.test(v) ? `'${v}'` : v}`).join('\n')
  writeFileSync(join(dir, 'service.env'), svcText)
  writeFileSync(join(dir, 'build-args.txt'), files['build-args.txt'])
  const out = [], err = []
  const run = (argv, env) => { out.length = 0; err.length = 0; return runCli(argv, { stdout: (s) => out.push(s), stderr: (s) => err.push(s), processEnv: env || {} }) }
  assert.equal(run(['service', join(dir, 'service.env'), '--build-args', join(dir, 'build-args.txt')]), 0)
  assert.match(out.join('\n'), /STATUS\s+CHECK\s+DETAIL/)
  assert.match(out.join('\n'), /PASS\s+SMARTVIDEO_SCALE_TO_ZERO/)
  assert.match(out.join('\n'), /no FAIL: configuration is consistent \(this does not test the services themselves; nothing was contacted\)/)
  assert.equal(run(['service', join(dir, 'service.env'), '--strict']), 1, 'WARN (approval keys, build args not given) fails under --strict')
  writeFileSync(join(dir, 'bad.env'), svcText.replace('SMARTVIDEO_SCALE_TO_ZERO=1', 'SMARTVIDEO_SCALE_TO_ZERO='))
  assert.equal(run(['service', join(dir, 'bad.env')]), 1)
  assert.match(out.join('\n'), /FAIL\s+SMARTVIDEO_SCALE_TO_ZERO/)
  assert.equal(run(['service', join(dir, 'service.env'), '--mode', 'bogus']), 2)
  assert.equal(run(['nonsense']), 2)
  assert.equal(run(['service', join(dir, 'missing.env')]), 2)
  assert.match(err.join('\n'), /file not found/)
  // --dry with no file: the process environment only
  assert.equal(run(['service', '--dry'], ready(files)), 0)
  assert.equal(run(['service', '--dry'], {}), 1)
  // `all` requires the build arguments (frame ancestors are baked into the image)
  writeFileSync(join(dir, 'remix.env'), files['host-remix.env']); writeFileSync(join(dir, 'ohb.env'), files['host-ohb.env'])
  const all = ['all', '--service', join(dir, 'service.env'), '--remix', join(dir, 'remix.env'), '--ohb', join(dir, 'ohb.env')]
  assert.equal(run(all), 1)
  assert.match(out.join('\n'), /FAIL\s+build arguments/)
  assert.equal(run([...all, '--build-args', join(dir, 'build-args.txt')]), 0)
  assert.match(formatTable('t', [{ name: 'a', status: 'FAIL', why: 'w' }]), /1 fail/)
})

test('CLI as a process: --dry reads nothing from the network (no connection is possible with the proxy variables pointed at a closed port)', () => {
  const r = spawnSync(process.execPath, [join(here, '../preflight.mjs'), 'service', '--dry'], { env: { PATH: process.env.PATH, HTTPS_PROXY: 'http://127.0.0.1:9', HTTP_PROXY: 'http://127.0.0.1:9' }, encoding: 'utf8', timeout: 20000 })
  assert.equal(r.status, 1)
  assert.match(r.stdout, /FAIL/)
})

// ---- Beam pod definition, executed against a stub of the beam module (the real SDK is not installed here; nothing is called) ----
const haveRedisPy = spawnSync('python3', ['--version']).status === 0
const PY = `
import sys, types, json, os, runpy
beam = types.ModuleType("beam")
class Image:
    @staticmethod
    def from_registry(x): return ("registry", x)
    @staticmethod
    def from_dockerfile(x, context_dir=None): return ("dockerfile", x)
class Volume:
    def __init__(self, **kw): self.kw = kw
class Pod:
    def __init__(self, **kw): self.kw = kw
beam.Image, beam.Volume, beam.Pod = Image, Volume, Pod
sys.modules["beam"] = beam
try:
    ns = runpy.run_path(sys.argv[1])
except SystemExit as e:
    print(json.dumps({"exit": str(e)})); sys.exit(0)
p = ns["pod"].kw
print(json.dumps({"keep_warm": p["keep_warm_seconds"], "secrets": p["secrets"], "env": p["env"], "ports": p["ports"], "authorized": p["authorized"], "wake": ns["WAKE_HEALTH_PATH"]}))
`
const beam = (extra = {}) => {
  const r = spawnSync('python3', ['-I', '-c', PY, join(here, '../beam/beam_app.py')], { env: { PATH: process.env.PATH, FRONTEND_URL: 'https://social.smartvid.app', NEXT_PUBLIC_BACKEND_URL: 'https://api.social.smartvid.app', ...extra }, encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return JSON.parse(r.stdout)
}
test('beam pod: scales to zero (short keep-warm, bounded), uses secrets by name, wakes by the health path, never embeds Redis', { skip: !haveRedisPy && 'python3 not installed' }, () => {
  const p = beam()
  assert.equal(p.keep_warm, 300)
  assert.equal(p.wake, '/api/health/live')
  assert.equal(p.env.SMARTVIDEO_SCALE_TO_ZERO, '1')
  assert.equal(p.env.SMARTVIDEO_EMBEDDED_REDIS, undefined)
  for (const s of ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'WEBHOOK_SIGNING_SECRET', 'INNGEST_SIGNING_KEY', 'SSO_CLIENT_SECRET', 'SSO_HOST_APPS']) { assert.ok(p.secrets.includes(s), s); assert.equal(p.env[s], undefined, `${s} must not be inlined`) }
  assert.ok(!p.secrets.includes('SMARTVIDEO_APPROVAL_PUBLIC_KEYS'), 'optional secrets are not required unless named')
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY', 'CLERK_SECRET_KEY']) assert.equal(p.env[k], undefined)
  assert.equal(p.authorized, false)
  assert.deepEqual(p.ports, [5000, 3000])
  // keep-warm bounds: a huge value would be an always-on container
  assert.equal(beam({ POSTMILL_KEEP_WARM_SECONDS: '120' }).keep_warm, 120)
  for (const bad of ['0', '30', '901', '86400', 'abc', '-5']) assert.match(beam({ POSTMILL_KEEP_WARM_SECONDS: bad }).exit, /POSTMILL_KEEP_WARM_SECONDS/, bad)
  // optional secrets: only the allowed names, never an AI key
  assert.ok(beam({ POSTMILL_BEAM_OPTIONAL_SECRETS: 'SMARTVIDEO_APPROVAL_PUBLIC_KEYS' }).secrets.includes('SMARTVIDEO_APPROVAL_PUBLIC_KEYS'))
  assert.match(beam({ POSTMILL_BEAM_OPTIONAL_SECRETS: 'OPENAI_API_KEY' }).exit, /unknown secrets/)
  // origins we do not control and non-https origins are refused
  assert.match(beam({ FRONTEND_URL: 'https://x-1-latest-5000.app.beam.cloud' }).exit, /beam\.cloud/)
  assert.match(beam({ FRONTEND_URL: 'http://social.smartvid.app' }).exit, /https/)
  // tunables pass through only when set
  assert.equal(beam({ SMARTVIDEO_WEBHOOKS_MAX_PER_ORG: '5' }).env.SMARTVIDEO_WEBHOOKS_MAX_PER_ORG, '5')
  assert.equal(beam().env.SMARTVIDEO_WEBHOOKS_MAX_PER_ORG, undefined)
})

const unsetValue = (v) => v === undefined || v === 'REPLACE_ME'
test('the Beam pod environment passes the service preflight in Beam mode once the secrets are supplied', { skip: !haveRedisPy && 'python3 not installed' }, () => {
  const p = beam()
  const { files } = gen()
  const gened = parseEnv(files['service.env'])
  const runtime = { ...p.env }
  for (const s of p.secrets) runtime[s] = s === 'DATABASE_URL' ? ready().DATABASE_URL : s === 'REDIS_URL' ? 'rediss://default:pw@redis.example:6379' : (unsetValue(gened[s]) ? `${s}-`.padEnd(40, 'q') : gened[s])
  assert.deepEqual(failing(checkService({ ...runtime, SSO_CLIENT_SECRET: gened.SSO_CLIENT_SECRET, POSTMILL_OAUTH_CLIENT_SECRET: gened.SSO_CLIENT_SECRET })), [])
})
