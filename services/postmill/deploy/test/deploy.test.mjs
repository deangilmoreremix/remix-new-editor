import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { renderNginx } from '../render-nginx.mjs'
import { buildFiles } from '../gen-keys.mjs'
import { parseEnv, checkService, checkHost, checkCross } from '../preflight.mjs'
import { signHandoffJwt, verifyHandoffJwt } from '../../broker/src/tokens.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const upstreamNginx = readFileSync(join(here, '../../../../vendor/postmill/docker/nginx.prod.conf'), 'utf8')
const gen = () => buildFiles({ socialHost: 'social.smartvid.app', apiHost: 'api.social.smartvid.app' })
const parsed = (files) => ({ service: parseEnv(files['service.env']), remix: parseEnv(files['host-remix.env']), ohb: parseEnv(files['host-ohb.env']) })
const filled = (service) => ({ ...service, DATABASE_URL: 'postgresql://postmill_runtime:pw@db.bzxohkrxcwodllketcpz.supabase.co:5432/postgres?schema=postmill', REDIS_URL: 'rediss://default:pw@redis.example:6379', INNGEST_EVENT_KEY: 'evt', INNGEST_SIGNING_KEY: 'sig' })
const fails = (rows) => rows.filter((r) => r.status === 'FAIL').map((r) => r.name)

test('nginx: adds the broker route and API host, and refuses a changed upstream', () => {
  const out = renderNginx(upstreamNginx, { apiHost: 'api.social.smartvid.app' })
  assert.match(out, /location \/sso\/ \{\s+proxy_pass http:\/\/127\.0\.0\.1:5100;/)
  assert.match(out, /server_name api\.social\.smartvid\.app;/)
  assert.equal(out.split('location /api/ {').length, 2)
  assert.throws(() => renderNginx(upstreamNginx.replace('location /api/ {', 'location /v2/ {'), { apiHost: 'api.x.example' }), /anchor/)
  assert.throws(() => renderNginx(upstreamNginx, { apiHost: 'bad host;' }), /api-host/)
})

test('gen-keys: every host gets its own SSO and bridge pair, and no host key is shared', () => {
  const { files, fingerprints } = gen()
  const p = parsed(files)
  assert.notEqual(p.remix.POSTMILL_SSO_PRIVATE_KEY, p.ohb.POSTMILL_SSO_PRIVATE_KEY)
  assert.notEqual(p.remix.POSTMILL_BRIDGE_PRIVATE_KEY, p.ohb.POSTMILL_BRIDGE_PRIVATE_KEY)
  assert.equal(p.remix.POSTMILL_HOST_APP, 'smartvid'); assert.equal(p.ohb.POSTMILL_HOST_APP, 'go')
  assert.ok(p.remix.VITE_POSTMILL_BRIDGE_PUBLIC_KEY && !p.remix.NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY)
  assert.ok(p.ohb.NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY && !p.ohb.VITE_POSTMILL_BRIDGE_PUBLIC_KEY)
  assert.deepEqual(Object.keys(fingerprints), ['smartvid', 'go'])
  assert.match(files['build-args.txt'], /NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=https:\/\/smartvid\.app=smartvid,https:\/\/go\.smartvid\.app=go/)
  assert.equal(files['build-args.txt'].includes('PRIVATE'), false)
})

test('generated keys interoperate with the real broker: each host signs, the broker accepts only its own', () => {
  const { files } = gen()
  const p = parsed(files)
  const hostApps = JSON.parse(p.service.SSO_HOST_APPS)
  const now = Math.floor(Date.now() / 1000)
  const claims = (iss) => ({ iss, aud: 'postmill', sub: 'user_1', ent: ['social'], iat: now, exp: now + 60, jti: randomBytes(16).toString('hex') })
  const unescape = (v) => v.replace(/\\n/g, '\n')
  assert.equal(verifyHandoffJwt(signHandoffJwt(unescape(p.remix.POSTMILL_SSO_PRIVATE_KEY), claims('smartvid')), hostApps).ok, true)
  assert.equal(verifyHandoffJwt(signHandoffJwt(unescape(p.ohb.POSTMILL_SSO_PRIVATE_KEY), claims('go')), hostApps).ok, true)
  // one app cannot sign as the other
  assert.equal(verifyHandoffJwt(signHandoffJwt(unescape(p.ohb.POSTMILL_SSO_PRIVATE_KEY), claims('smartvid')), hostApps).reason, 'bad-signature')
  assert.equal(verifyHandoffJwt(signHandoffJwt(unescape(p.remix.POSTMILL_SSO_PRIVATE_KEY), claims('go')), hostApps).reason, 'bad-signature')
})

test('preflight: untouched generated files fail only on what the owner must supply', () => {
  const p = parsed(gen().files)
  assert.deepEqual(fails(checkService(p.service)).sort(), ['DATABASE_URL', 'INNGEST_EVENT_KEY', 'INNGEST_SIGNING_KEY', 'REDIS_URL'])
  assert.deepEqual(fails(checkHost('remix', p.remix)), [])
  assert.deepEqual(fails(checkHost('ohb', p.ohb)), [])
  assert.deepEqual(fails(checkCross(p.service, p.remix, p.ohb)), [])
})

test('preflight: a filled-in set passes', () => {
  const p = parsed(gen().files)
  assert.deepEqual(fails(checkService(filled(p.service))), [])
})

test('preflight catches the mistakes that would break sign-in or weaken the deployment', () => {
  const p = parsed(gen().files)
  const svc = filled(p.service)
  const bad = (patch, name) => assert.ok(fails(checkService({ ...svc, ...patch })).some((n) => n.includes(name)), `${name} should fail for ${JSON.stringify(Object.keys(patch))}`)
  bad({ DATABASE_URL: svc.DATABASE_URL.replace('postmill_runtime', 'postgres') }, 'DATABASE_URL')
  bad({ DATABASE_URL: svc.DATABASE_URL.replace('postmill_runtime', 'postmill_migrator') }, 'DATABASE_URL role')
  bad({ DATABASE_URL: svc.DATABASE_URL.replace('schema=postmill', 'schema=public') }, 'DATABASE_URL')
  bad({ DATABASE_URL: svc.DATABASE_URL.replace('bzxohkrxcwodllketcpz', 'other-project') }, 'DATABASE_URL')
  bad({ DISABLE_REGISTRATION: 'false' }, 'DISABLE_REGISTRATION')
  bad({ SSRF_ALLOWED_PRIVATE_CIDRS: '127.0.0.0/8' }, 'SSRF_ALLOWED_PRIVATE_CIDRS')
  bad({ SSO_INSECURE_COOKIE: '1' }, 'SSO_INSECURE_COOKIE')
  bad({ INNGEST_DEV: '1' }, 'INNGEST_DEV')
  bad({ SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS: 'x' }, 'social provider allow-list')
  bad({ SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS: 'telegram,peertube' }, 'social provider allow-list')
  bad({ POSTMILL_OAUTH_CLIENT_SECRET: 'different' }, 'OIDC client')
  bad({ POSTMILL_OAUTH_TOKEN_URL: 'https://elsewhere.example/sso/token' }, 'POSTMILL_OAUTH_TOKEN_URL')
  bad({ FRONTEND_URL: 'http://social.smartvid.app' }, 'FRONTEND_URL')
  bad({ JWT_SECRET: 'random string that is unique to every install - just type random characters here!' }, 'JWT_SECRET')
  bad({ USE_INNGEST: 'false' }, 'USE_INNGEST')
  bad({ SSO_HOST_APPS: '{"smartvid":{"publicKeyPem":"nope","home":"https://smartvid.app"}}' }, 'SSO_HOST_APPS')
})

test('preflight cross-check: a signing key that does not match the broker is a FAIL', () => {
  const a = parsed(gen().files), b = parsed(gen().files)
  assert.deepEqual(fails(checkCross(a.service, a.remix, a.ohb)), [])
  assert.ok(fails(checkCross(a.service, b.remix, a.ohb)).some((n) => n.startsWith('remix')))
  assert.ok(fails(checkCross(a.service, a.remix, b.ohb)).some((n) => n.startsWith('ohb')))
  assert.ok(fails(checkCross(a.service, a.remix, { ...a.ohb, POSTMILL_SSO_PRIVATE_KEY: a.remix.POSTMILL_SSO_PRIVATE_KEY })).length > 0)
})

test('preflight host: bridge keys must be a pair and origins must agree', () => {
  const p = parsed(gen().files), other = parsed(gen().files)
  assert.ok(fails(checkHost('remix', { ...p.remix, VITE_POSTMILL_BRIDGE_PUBLIC_KEY: other.remix.VITE_POSTMILL_BRIDGE_PUBLIC_KEY })).some((n) => n.includes('matches the private key')))
  assert.ok(fails(checkHost('remix', { ...p.remix, POSTMILL_BRIDGE_ORIGINS: 'https://*.smartvid.app' })).length > 0)
  assert.ok(fails(checkHost('ohb', { ...p.ohb, POSTMILL_HOST_APP: 'smartvid' })).includes('POSTMILL_HOST_APP'))
  assert.ok(fails(checkHost('ohb', { ...p.ohb, POSTMILL_URL: 'http://social.smartvid.app' })).includes('POSTMILL_URL'))
})

test('the committed templates list exactly the variables gen-keys produces (no drift, no secret values)', () => {
  const { files } = gen()
  const keys = (t) => Object.keys(parseEnv(t)).sort()
  const svc = readFileSync(join(here, '../env.example'), 'utf8'), hosts = readFileSync(join(here, '../env.hosts.example'), 'utf8')
  assert.deepEqual(keys(svc), keys(files['service.env']))
  assert.deepEqual([...new Set(keys(hosts))].sort(), [...new Set([...keys(files['host-remix.env']), ...keys(files['host-ohb.env'])])].sort())
  for (const t of [svc, hosts]) assert.equal(/BEGIN (PRIVATE|PUBLIC) KEY-----[A-Za-z0-9+/=]{20,}|=[A-Za-z0-9_-]{43,}\s*$/m.test(t), false, 'template must not contain a generated secret')
})

test('preflight accepts the Supabase session pooler for the runtime role and rejects it for the wrong project', () => {
  const p = parsed(gen().files)
  const svc = filled(p.service)
  const pooled = (user) => ({ ...svc, DATABASE_URL: `postgresql://${user}:pw@aws-0-us-east-1.pooler.supabase.com:5432/postgres?schema=postmill` })
  assert.deepEqual(fails(checkService(pooled('postmill_runtime.bzxohkrxcwodllketcpz'))), [])
  assert.ok(fails(checkService(pooled('postmill_runtime.someotherprojectref'))).includes('DATABASE_URL (guard)'))
})

test('always-on host: --redis-local gives matching Redis URL and compose password; preflight accepts it; remote plain redis:// is refused', () => {
  const { files } = buildFiles({ socialHost: 'social.smartvid.app', apiHost: 'api.social.smartvid.app', redisLocal: true })
  const svc = parseEnv(files['service.env']), compose = parseEnv(files['compose.env'])
  assert.equal(new URL(svc.REDIS_URL).host, 'redis:6379')
  assert.equal(decodeURIComponent(new URL(svc.REDIS_URL).password), compose.REDIS_PASSWORD)
  assert.ok(compose.REDIS_PASSWORD.length >= 32)
  const ready = { ...svc, DATABASE_URL: filled(svc).DATABASE_URL, INNGEST_EVENT_KEY: 'evt', INNGEST_SIGNING_KEY: 'sig' }
  assert.deepEqual(fails(checkService(ready, { mode: 'always-on' })), [])
  assert.ok(fails(checkService(ready)).includes('REDIS_URL'), 'the compose sidecar is accepted only with --mode always-on; the default (Beam) mode needs an external rediss:// Redis')
  assert.ok(fails(checkService({ ...ready, REDIS_URL: 'redis://:pw@cache.example.com:6379' }, { mode: 'always-on' })).includes('REDIS_URL'), 'plain redis:// to a remote host must be refused')
  assert.ok(fails(checkService({ ...ready, REDIS_URL: 'rediss://cache.example.com:6379' })).includes('REDIS_URL has a password'))
  assert.equal(svc.VIDEO_RENDER_CONCURRENCY, '1')
  assert.equal(buildFiles({ socialHost: 'a.example', apiHost: 'b.example' }).files['compose.env'], undefined)
})

test('always-on host files: only Caddy publishes ports; one Postmill replica; both host names are served', () => {
  const compose = readFileSync(join(here, '../host/docker-compose.yml'), 'utf8')
  const caddy = readFileSync(join(here, '../host/Caddyfile'), 'utf8')
  assert.equal((compose.match(/^\s+ports:/gm) || []).length, 1, 'exactly one service (caddy) publishes ports')
  assert.doesNotMatch(compose, /\n\s+replicas:|scale:/)
  assert.doesNotMatch(compose, /\n\s+build:/, 'the compose file must never build on the server')
  assert.match(caddy, /^social\.smartvid\.app, api\.social\.smartvid\.app \{/m)
  assert.match(caddy, /reverse_proxy postmill:5000/)
})

// ---- entrypoint with the embedded Redis (single-container hosts such as Beam) ----
import { spawn, spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
const haveRedis = spawnSync('sh', ['-c', 'command -v redis-server && command -v redis-cli']).status === 0
const entryEnv = (dir, extra) => {
  writeFileSync(join(dir, 'upstream.sh'), '#!/usr/bin/env bash\nsleep 300 &\nwait\n'); chmodSync(join(dir, 'upstream.sh'), 0o755)
  writeFileSync(join(dir, 'broker.mjs'), 'setInterval(() => {}, 1e6)\n')
  return { PATH: process.env.PATH, SMARTVIDEO_UPSTREAM_ENTRYPOINT: join(dir, 'upstream.sh'), SMARTVIDEO_BROKER_ENTRY: join(dir, 'broker.mjs'),
    SSO_HOST_APPS: '{}', SSO_SIGNING_SECRET: 'x', SSO_CLIENT_ID: 'x', SSO_CLIENT_SECRET: 'x', FRONTEND_URL: 'https://social.example', ...extra }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('entrypoint: embedded Redis refuses a non-loopback or password-less REDIS_URL', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ep-'))
  const run = (url) => spawnSync('bash', [join(here, '../entrypoint.sh')], { env: entryEnv(dir, { SMARTVIDEO_EMBEDDED_REDIS: '1', REDIS_URL: url }), timeout: 10000 })
  assert.equal(run('redis://:pw@cache.example.com:6379').status, 66)
  assert.equal(run('redis://127.0.0.1:6379').status, 66)
})

test('entrypoint: embedded Redis serves only with the password on loopback, and SIGTERM stops everything', { skip: !haveRedis && 'redis-server not installed here' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ep-'))
  const port = 20000 + Math.floor(Math.random() * 20000)
  const child = spawn('bash', [join(here, '../entrypoint.sh')], { env: entryEnv(dir, { SMARTVIDEO_EMBEDDED_REDIS: '1', REDIS_URL: `redis://:s3cretpw@127.0.0.1:${port}` }), stdio: 'ignore' })
  const exited = new Promise((r) => child.on('exit', (code, signal) => r({ code, signal })))
  const cli = (...a) => spawnSync('redis-cli', ['-h', '127.0.0.1', '-p', String(port), ...a], { encoding: 'utf8', timeout: 5000 })
  let up = false
  for (let i = 0; i < 40 && !up; i++) { await sleep(100); up = /PONG|NOAUTH/.test(cli('ping').stdout) }
  assert.ok(up, 'embedded redis did not start')
  assert.match(cli('ping').stdout, /NOAUTH/, 'a client without the password must be refused')
  assert.match(cli('-a', 's3cretpw', '--no-auth-warning', 'ping').stdout, /PONG/)
  child.kill('SIGTERM')
  const r = await Promise.race([exited, sleep(10000).then(() => 'timeout')])
  assert.notEqual(r, 'timeout', 'entrypoint did not stop on SIGTERM')
  await sleep(300)
  assert.doesNotMatch(cli('ping').stdout + cli('ping').stderr, /PONG|NOAUTH/, 'redis must be gone after SIGTERM')
})

test('beam pod definition: explicit entrypoint and ports, no secret values, refuses *.beam.cloud origins', () => {
  const src = readFileSync(join(here, '../beam/beam_app.py'), 'utf8')
  assert.match(src, /entrypoint=\["bash", "\/app\/smartvideo\/entrypoint\.sh"\]/)
  assert.match(src, /ports=\[5000, 3000\]/)
  assert.match(src, /endswith\("\.beam\.cloud"\)/)
  assert.doesNotMatch(src, /"SMARTVIDEO_EMBEDDED_REDIS":/, 'a sleeping pod must not hold Redis inside itself')
  assert.doesNotMatch(src, /BEGIN (PRIVATE|PUBLIC) KEY|postgresql:\/\/|redis:\/\/:[^<]/)
  for (const name of ['DATABASE_URL', 'REDIS_URL', 'JWT_SECRET', 'INNGEST_SIGNING_KEY', 'SSO_CLIENT_SECRET']) assert.match(src, new RegExp(`"${name}"`))
  const compiled = spawnSync('python3', ['-c', 'import sys; compile(open(sys.argv[1]).read(), sys.argv[1], "exec")', join(here, '../beam/beam_app.py')])
  assert.equal(compiled.status, 0, String(compiled.stderr))
})

test('gen-keys: a loopback (in-container) Redis can still be generated for local runs, but preflight refuses it in both modes (PORT-FIX-08)', () => {
  const { files } = buildFiles({ socialHost: 'social.smartvid.app', apiHost: 'api.social.smartvid.app', redisLocal: true, redisHost: '127.0.0.1' })
  const svc = parseEnv(files['service.env'])
  assert.equal(new URL(svc.REDIS_URL).host, '127.0.0.1:6379')
  const ready = { ...svc, DATABASE_URL: filled(svc).DATABASE_URL, INNGEST_EVENT_KEY: 'e', INNGEST_SIGNING_KEY: 's' }
  for (const mode of ['beam', 'always-on']) assert.ok(fails(checkService(ready, { mode })).includes('REDIS_URL is not loopback'), mode)
})

test('seamless login: generated config, example env and the Beam pod turn SMARTVIDEO_SSO on; preflight fails when it is off', () => {
  const { files } = gen()
  const svc = parseEnv(files['service.env'])
  assert.equal(svc.SMARTVIDEO_SSO, '1')
  assert.match(readFileSync(join(here, '../beam/beam_app.py'), 'utf8'), /"SMARTVIDEO_SSO": "1"/)
  assert.match(readFileSync(join(here, '../env.example'), 'utf8'), /^SMARTVIDEO_SSO=1$/m)
  const row = (env) => checkService(env).find((r) => r.name === 'SMARTVIDEO_SSO')
  assert.equal(row(filled(svc)).status, 'PASS')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_SSO: '' }).status, 'FAIL')
  const patch = readFileSync(join(here, '../../patches/0006-smartvideo-seamless-login.patch'), 'utf8')
  for (const needle of ['SMARTVIDEO_SSO', 'setupCompletedAt', 'smartvideo-sign-in', 'SMARTVIDEO_SSO_SESSION_SECONDS']) assert.match(patch, new RegExp(needle))
})

test('scale-to-zero: generated config and the Beam pod both turn it on; preflight fails when it is off on Beam (warns on the always-on host)', () => {
  const { files } = gen()
  const svc = parseEnv(files['service.env'])
  assert.equal(svc.SMARTVIDEO_SCALE_TO_ZERO, '1')
  assert.match(readFileSync(join(here, '../beam/beam_app.py'), 'utf8'), /"SMARTVIDEO_SCALE_TO_ZERO": "1"/)
  const row = (env) => checkService(env).find((r) => r.name === 'SMARTVIDEO_SCALE_TO_ZERO')
  assert.equal(row(filled(svc)).status, 'PASS')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_SCALE_TO_ZERO: '' }).status, 'FAIL')
  assert.equal(checkService({ ...filled(svc), SMARTVIDEO_SCALE_TO_ZERO: '' }, { mode: 'always-on' }).find((r) => r.name === 'SMARTVIDEO_SCALE_TO_ZERO').status, 'WARN')
  const patch = readFileSync(join(here, '../../patches/0005-smartvideo-scale-to-zero-schedules.patch'), 'utf8')
  for (const id of ['comments-collection', 'comms-matrix-sync', 'analytics-collection']) assert.match(patch, new RegExp(id))
})

test('PUB-02: Bluesky Publish Now needs the hosts\' approval public keys; unset warns (nothing publishes), malformed fails, the provider allow-list stays empty', async () => {
  const { generateKeyPairSync } = await import('node:crypto')
  const pub = () => generateKeyPairSync('ed25519').publicKey.export({ type: 'spki', format: 'pem' })
  const p = parsed(gen().files)
  const row = (service) => checkService(filled(service)).find((r) => r.name === 'SMARTVIDEO_APPROVAL_PUBLIC_KEYS')
  assert.equal(row(p.service).status, 'WARN')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: 'not json' }).status, 'FAIL')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: 'nope' }) }).status, 'FAIL')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ unknownhost: pub() }) }).status, 'FAIL')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: pub(), go: pub() }) }).status, 'PASS')
  // key rotation: up to 4 keys per host app (patch 0009); an empty list, 5 keys or a non-Ed25519 entry fail
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: [pub(), pub()] }) }).status, 'PASS')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: [] }) }).status, 'FAIL')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: [pub(), pub(), pub(), pub(), pub()] }) }).status, 'FAIL')
  assert.equal(row({ ...p.service, SMARTVIDEO_APPROVAL_PUBLIC_KEYS: JSON.stringify({ smartvid: [pub(), 'nope'] }) }).status, 'FAIL')
  // Patch 0022: native providers are enabled in code by the classification table; the allow-list is empty or a SUBSET of the enabled ids.
  for (const bad of ['x', 'peertube', 'skool', 'nostr', 'telegram,peertube', '*']) assert.deepEqual(fails(checkService(filled({ ...p.service, SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS: bad }))), ['social provider allow-list'], bad)
  for (const good of ['', ' ', 'telegram', 'bluesky, telegram', 'misskey,wordpress,line']) assert.deepEqual(fails(checkService(filled({ ...p.service, SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS: good }))), [], JSON.stringify(good))
  const example = readFileSync(join(here, '../env.example'), 'utf8')
  assert.match(example, /^SMARTVIDEO_APPROVAL_PUBLIC_KEYS=/m)
  assert.match(example, /^SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS=$/m)
  assert.match(gen().files['service.env'], /^SMARTVIDEO_APPROVAL_PUBLIC_KEYS=$/m)
})

test('native-social-providers.json is generated from the classification table (patch 0022 drift check)', async () => {
  const { execFileSync } = await import('node:child_process')
  execFileSync(process.execPath, [join(here, '../gen-native-providers.mjs'), '--check'], { stdio: 'pipe' })
  const enabled = JSON.parse(readFileSync(join(here, '../native-social-providers.json'), 'utf8')).enabled
  assert.ok(enabled.includes('bluesky') && enabled.includes('telegram'))
  for (const never of ['x', 'youtube', 'peertube', 'lemmy', 'nostr', 'skool', 'listmonk', 'odysee', 'moltbook']) assert.ok(!enabled.includes(never), never)
})

test('PORT-FIX-05 (patch 0100): customer-owned OpenAI key and the postmill Mastra schema are in every deploy template, and preflight fails closed without them', () => {
  const { files } = gen()
  const svc = parseEnv(files['service.env'])
  assert.equal(svc.SMARTVIDEO_AI_PROVIDERS, 'openai')
  assert.equal(svc.SMARTVIDEO_MASTRA_SCHEMA, 'postmill')
  const example = readFileSync(join(here, '../env.example'), 'utf8')
  assert.match(example, /^SMARTVIDEO_AI_PROVIDERS=openai$/m)
  assert.match(example, /^SMARTVIDEO_MASTRA_SCHEMA=postmill$/m)
  // the embedding build args are documented next to the runtime variables (build-time, so commented)
  assert.match(example, /^# SMARTVIDEO_FRAME_ANCESTORS=https:\/\/smartvid\.app,https:\/\/go\.smartvid\.app$/m)
  assert.match(example, /^# NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=https:\/\/smartvid\.app=smartvid,https:\/\/go\.smartvid\.app=go$/m)
  const beam = readFileSync(join(here, '../beam/beam_app.py'), 'utf8')
  assert.match(beam, /"SMARTVIDEO_AI_PROVIDERS": "openai"/)
  assert.match(beam, /"SMARTVIDEO_MASTRA_SCHEMA": "postmill"/)
  const row = (env, name) => checkService(env).find((r) => r.name === name)
  for (const name of ['SMARTVIDEO_AI_PROVIDERS', 'SMARTVIDEO_MASTRA_SCHEMA', 'no deployment AI key']) assert.equal(row(filled(svc), name).status, 'PASS', name)
  assert.equal(row({ ...filled(svc), SMARTVIDEO_MASTRA_SCHEMA: '' }, 'SMARTVIDEO_MASTRA_SCHEMA').status, 'FAIL')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_MASTRA_SCHEMA: 'public' }, 'SMARTVIDEO_MASTRA_SCHEMA').status, 'FAIL')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_AI_PROVIDERS: '' }, 'SMARTVIDEO_AI_PROVIDERS').status, 'FAIL')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_AI_PROVIDERS: 'openai,anthropic' }, 'SMARTVIDEO_AI_PROVIDERS').status, 'FAIL')
  // a deployment-wide AI key is never acceptable: the service has no key of its own
  for (const k of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY', 'GEMINI_API_KEY']) assert.equal(row({ ...filled(svc), [k]: 'sk-x' }, 'no deployment AI key').status, 'FAIL', k)
  // the carried patch exists and pins the two safety properties
  const patch = readFileSync(join(here, '../../patches/0100-smartvideo-customer-ai-key.patch'), 'utf8')
  for (const needle of ['SMARTVIDEO_AI_PROVIDERS', 'AgentRuntimeNotReady', 'Add your OpenAI key in Settings > AI.', 'enforceAgentRate']) assert.match(patch, new RegExp(needle))
})

test('PORT-FIX-06 part B (patch 0111): SMARTVIDEO_CALENDAR_SHARE=1 is in every deploy template; preflight warns when it is off and fails a value that silently leaves it off', () => {
  const { files } = gen()
  const svc = parseEnv(files['service.env'])
  assert.equal(svc.SMARTVIDEO_CALENDAR_SHARE, '1')
  assert.match(readFileSync(join(here, '../env.example'), 'utf8'), /^SMARTVIDEO_CALENDAR_SHARE=1$/m)
  assert.match(readFileSync(join(here, '../beam/beam_app.py'), 'utf8'), /"SMARTVIDEO_CALENDAR_SHARE": "1"/)
  const row = (env, name) => checkService(env).find((r) => r.name === name)
  assert.equal(row(filled(svc), 'SMARTVIDEO_CALENDAR_SHARE').status, 'PASS')
  assert.equal(row(filled(svc), 'SMARTVIDEO_CALENDAR_SHARE value').status, 'PASS')
  // unset keeps the code path default-off (every logged-out link answers 404): a warning, not a failure
  assert.equal(row({ ...filled(svc), SMARTVIDEO_CALENDAR_SHARE: '' }, 'SMARTVIDEO_CALENDAR_SHARE').status, 'WARN')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_CALENDAR_SHARE: '' }, 'SMARTVIDEO_CALENDAR_SHARE value').status, 'PASS')
  assert.equal(row({ ...filled(svc), SMARTVIDEO_CALENDAR_SHARE: '0' }, 'SMARTVIDEO_CALENDAR_SHARE value').status, 'PASS')
  // the backend only accepts the exact value 1, so these would silently leave sharing off
  for (const bad of ['true', 'yes', 'on', ' 1', '1 ']) assert.equal(row({ ...filled(svc), SMARTVIDEO_CALENDAR_SHARE: bad }, 'SMARTVIDEO_CALENDAR_SHARE value').status, 'FAIL', JSON.stringify(bad))
  // the carried patches exist and name the same variable
  for (const f of ['0010-smartvideo-calendar-share-switch.patch', '0111-smartvideo-calendar-share-and-org-settings.patch']) {
    assert.match(readFileSync(join(here, '../../patches', f), 'utf8'), /SMARTVIDEO_CALENDAR_SHARE/)
  }
})
