#!/usr/bin/env node
// Generate every secret the shared Postmill deployment needs, for BOTH host apps, in one place.
// Output goes only to files (mode 0600 in a 0700 directory) that git must ignore; the terminal shows file names and
// public-key fingerprints, never a secret. Existing output is never overwritten without --force.
//
//   node services/postmill/deploy/gen-keys.mjs [--out .postmill-secrets] [--social-host social.smartvid.app]
//        [--api-host api.social.smartvid.app] [--redis-local [--redis-host redis]] [--agent-actor smartvid|go] [--force]
//
// Files written:
//   service.env     values for the Postmill container (secrets plus the URLs derived from the host names)
//   host-remix.env  values for smartvid.app   (remix-new-editor, host id "smartvid")
//   host-ohb.env    values for go.smartvid.app (OpenHiggsBolt,   host id "go")
//   build-args.txt  the docker build arguments (no secrets)
//   compose.env     only with --redis-local: the password for the Redis container that runs beside Postmill on the always-on host (never for Beam: a sleeping host needs an EXTERNAL durable Redis, REDIS_URL stays REPLACE_ME)
//   agent-tools.env only with --agent-actor <host>: service-side agent tools variables (single host app; see DEPLOYMENT_CONFIGURATION.md)
import { generateKeyPairSync, randomBytes, createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, existsSync, chmodSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'

export const HOSTS = {
  smartvid: { file: 'host-remix.env', label: 'SmartVideo AI', home: 'https://smartvid.app', publicPrefix: 'VITE_' },
  go: { file: 'host-ohb.env', label: 'SmartVideo GO AI', home: 'https://go.smartvid.app', publicPrefix: 'NEXT_PUBLIC_' },
}
const b64 = (n) => randomBytes(n).toString('base64url')
const oneLine = (pem) => pem.trim().replace(/\n/g, '\\n') // both host functions turn "\n" back into newlines
const pair = () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  return { publicPem: publicKey.export({ type: 'spki', format: 'pem' }), privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
}
export const fingerprint = (publicPem) => createHash('sha256').update(publicPem.trim()).digest('hex').slice(0, 16)

export function buildFiles({ socialHost, apiHost, redisLocal = false, redisHost = 'redis', agentActor = null }) {
  if (agentActor !== null && !(agentActor in HOSTS)) throw new Error(`agentActor must be one of ${Object.keys(HOSTS).join(', ')}`)
  const social = `https://${socialHost}`
  const api = `https://${apiHost}`
  const sso = {}, bridge = {}
  for (const id of Object.keys(HOSTS)) { sso[id] = pair(); bridge[id] = pair() }
  const hostApps = Object.fromEntries(Object.entries(HOSTS).map(([id, h]) => [id, { publicKeyPem: sso[id].publicPem.trim(), label: h.label, home: h.home }]))
  const clientId = 'smartvideo-sso'
  const clientSecret = b64(32)
  const redisPassword = b64(32) // base64url: safe inside a redis:// URL
  const files = {}
  let actorFingerprint = null
  files['service.env'] = [
    '# Postmill container environment. Put these in the platform secret manager; do not commit, do not `source` this file.',
    `MAIN_URL=${social}`, `FRONTEND_URL=${social}`, `NEXT_PUBLIC_BACKEND_URL=${api}`, 'BACKEND_INTERNAL_URL=http://localhost:3000',
    'IS_GENERAL=true', 'DISABLE_REGISTRATION=true', 'USE_INNGEST=true',
    '# One render at a time: the Bulk Video Factory renders in the customer browser, and a headless-Chromium render is the only heavy server job.',
    'VIDEO_RENDER_CONCURRENCY=1',
    '# Hosts that sleep when idle (Beam): do not register the Inngest jobs that only wake the service to do nothing (patch 0005). 0 or unset = upstream schedule.',
    'SMARTVIDEO_SCALE_TO_ZERO=1',
    '# No Postmill login: the SmartVideo sign-in is passed along, first sign-ins are registered automatically and skip the setup wizard (patch 0006). Unset = upstream login.',
    'SMARTVIDEO_SSO=1',
    '# Optional, SSO mode: absolute Postmill session lifetime in seconds (default 28800 = 8 h, clamped 300 to 86400). Sessions are never extended; the customer reopens Social from the SmartVideo app for a fresh handoff, which re-checks Clerk and the entitlement.',
    '# SMARTVIDEO_SSO_SESSION_SECONDS=28800',
    '# The identity broker keeps handoff ids and codes in REDIS_URL (or SSO_REPLAY_REDIS_URL) and fails closed when Redis is down. Never set SSO_REPLAY_STORE=memory or SMARTVIDEO_EMBEDDED_REDIS=1 on a deployment (preflight refuses both).',
    '# Client calendar sharing (patches 0010, 0111): an admin makes a read-only, expiring, revocable link to the PLANNING calendar (planning only: nothing on it publishes). Also gates the analytics, campaign and design public links. Unset = every logged-out link answers 404. Must be exactly 1 to turn on; the backend and the frontend read this same value.',
    'SMARTVIDEO_CALENDAR_SHARE=1',
    "# AI assistant (patch 0100): the customer's OWN OpenAI key from Settings > AI is the only AI key. The service holds none; with no key the assistant answers 'Add your OpenAI key in Settings > AI.'. The list is the only providers an organization may save; set but empty allows none.",
    'SMARTVIDEO_AI_PROVIDERS=openai',
    '# Agent memory lives in the postmill schema (patch 0013, tables from migrations 0001 and 0004); the agents refuse to start without it and send no DDL.',
    'SMARTVIDEO_MASTRA_SCHEMA=postmill',
    '# Optional spend and abuse limits for the assistant (patch 0100); defaults shown, clamped by the code (per user 1-120, per organization 1-600 runs a minute, steps 1-25, output tokens 256-32768, timeout 10000-600000 ms). In memory per process. The customer pays OpenAI for what it uses.',
    '# SMARTVIDEO_AGENT_RATE_PER_USER_MIN=12',
    '# SMARTVIDEO_AGENT_RATE_PER_ORG_MIN=30',
    '# SMARTVIDEO_AGENT_MAX_STEPS=10',
    '# SMARTVIDEO_AGENT_MAX_OUTPUT_TOKENS=4096',
    '# SMARTVIDEO_AGENT_TIMEOUT_MS=120000',
    '# Optional (patch 0110): lifetime of a team invitation link in hours (default 72, clamped to 1-336). Invitations live in Redis, so REDIS_URL must be a durable, real Redis (the ledger uses EVAL). Synthetic SSO addresses are never mailed.',
    '# SMARTVIDEO_INVITE_TTL_HOURS=72',
    '# Optional (patch 0121): webhooks one organization may have (default 10, 1-50) and deliveries it may make per minute on one server (default 60, 1-600). Delivery is inline and best effort; WEBHOOK_TIMEOUT_MS may only lower the 5 second ceiling.',
    '# SMARTVIDEO_WEBHOOKS_MAX_PER_ORG=10',
    '# SMARTVIDEO_WEBHOOKS_MAX_PER_MINUTE=60',
    '# WEBHOOK_TIMEOUT_MS=5000',
    '# SmartVideo agent tools (OFF unless the module path is set; see AGENT_TOOLS_HOOK.md). The built file is per host app, so a service shared by both apps cannot use it yet: leave all of these unset on the shared service. If set, every one must be set (preflight checks).',
    '# SMARTVIDEO_AGENT_TOOLS_MODULE=/opt/smartvideo/smartvideo-agent-tools.mjs',
    '# SMARTVIDEO_HOST_BASE_URL=https://smartvid.app',
    '# POSTMILL_AGENT_ACTOR_PRIVATE_KEY=   # ed25519 PKCS8 PEM, newlines as \\n; node gen-keys.mjs --agent-actor <smartvid|go>; its own key pair, never the bridge or SSO key',
    '# POSTMILL_AGENT_ACTOR_ORIGIN=https://social.smartvid.app',
    '# POSTMILL_AGENT_PAID_GENERATION=0   # 1 lets an agent PROPOSE a paid generation; the customer still approves each one on the host screen',
    '# POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL=5',
    '# BUILD-TIME (docker build --build-arg, not runtime; see the Dockerfile header and build-args.txt): the embedding allow-lists. They are baked into the image, so changing them needs a rebuild. preflight checks them with --build-args.',
    `# SMARTVIDEO_FRAME_ANCESTORS=${Object.values(HOSTS).map((h) => h.home).join(',')}`,
    `# NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=${Object.entries(HOSTS).map(([id, h]) => `${h.home}=${id}`).join(',')}`,
    '# Secret used to sign outgoing webhooks (HMAC). Separate from JWT_SECRET so rotating one does not break the other; when unset the code falls back to JWT_SECRET (preflight warns).',
    `WEBHOOK_SIGNING_SECRET=${b64(48)}`,
    '# Optional: S3-compatible storage instead of the /uploads volume (set S3_BUCKET and the S3_* keys per upstream docs, then UPLOAD_DIRECTORY may stay unused). A host that sleeps needs one or the other to be durable.',
    `JWT_SECRET=${b64(48)}`,
    "# Filled in by hand: the runtime role's connection string (...@<project host>:5432/postgres?schema=postmill), the Redis URL, Inngest keys.",
    'DATABASE_URL=REPLACE_ME', 'POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz', 'POSTMILL_ALLOWED_DB_NAME=postgres', `REDIS_URL=${redisLocal ? `redis://:${redisPassword}@${redisHost}:6379` : 'REPLACE_ME'}`,
    'INNGEST_EVENT_KEY=REPLACE_ME', 'INNGEST_SIGNING_KEY=REPLACE_ME', `INNGEST_SERVE_ORIGIN=${api}`, 'UPLOAD_DIRECTORY=/uploads',
    '# Identity broker (runs inside the same container).',
    `SSO_SIGNING_SECRET=${b64(48)}`, `SSO_CLIENT_ID=${clientId}`, `SSO_CLIENT_SECRET=${clientSecret}`, 'SSO_PORT=5100',
    `SSO_HOST_APPS='${JSON.stringify(hostApps)}'`,
    '# Postmill sign-in through the broker (generic OIDC).',
    'POSTMILL_GENERIC_OAUTH=true', `POSTMILL_OAUTH_AUTH_URL=${social}/sso/authorize`, `POSTMILL_OAUTH_TOKEN_URL=${social}/sso/token`, `POSTMILL_OAUTH_USERINFO_URL=${social}/sso/userinfo`,
    `POSTMILL_OAUTH_CLIENT_ID=${clientId}`, `POSTMILL_OAUTH_CLIENT_SECRET=${clientSecret}`, 'NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME=SmartVideo',
    '# Keep empty (default): registers exactly the providers the code table enables (patch 0022). MuAPI platforms publish through MuAPI. A non-empty comma list can only NARROW that set; it can never add a provider.',
    'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS=',
    "# Bluesky Publish Now (PUB-02): the public halves of each host's POSTMILL_APPROVAL_SIGNING_KEY (Ed25519 SPKI PEM). Unset = Bluesky Publish Now answers 503 and nothing publishes. Needs Redis (REDIS_URL).",
    'SMARTVIDEO_APPROVAL_PUBLIC_KEYS=',
  ].join('\n') + '\n'
  for (const [id, h] of Object.entries(HOSTS)) {
    files[h.file] = [
      `# ${h.label} (${h.home}) environment. Set in the host's Netlify site settings. The *_PUBLIC_* values are build-time and public.`,
      `POSTMILL_URL=${social}`, `POSTMILL_HOST_APP=${id}`,
      `POSTMILL_SSO_PRIVATE_KEY=${oneLine(sso[id].privatePem)}`,
      `POSTMILL_BRIDGE_PRIVATE_KEY=${oneLine(bridge[id].privatePem)}`, `POSTMILL_BRIDGE_ORIGINS=${social}`,
      `${h.publicPrefix}POSTMILL_BRIDGE_PUBLIC_KEY=${oneLine(bridge[id].publicPem)}`,
      `${h.publicPrefix}POSTMILL_BRIDGE_ORIGINS=${social}`,
      '# CLERK_SECRET_KEY already exists on this site.',
      '# Optional, per host (see DEPLOYMENT_CONFIGURATION.md): approvals signing key pair (POSTMILL_APPROVAL_SIGNING_KEY here, its public half in the service SMARTVIDEO_APPROVAL_PUBLIC_KEYS), spend caps, agent-actor public key.',
      '# POSTMILL_SPEND_DAILY_CAP_USD=   # positive number; at least one cap is needed for any paid spend to be approved',
      '# POSTMILL_SPEND_MONTHLY_CAP_USD=   # positive number, at least the daily cap',
      '# POSTMILL_AGENT_ACTOR_PUBLIC_KEY=   # only with the agent tools: public half of the service POSTMILL_AGENT_ACTOR_PRIVATE_KEY',
      '# POSTMILL_AGENT_ACTOR_ORIGINS=   # only with the agent tools: exact https Postmill origin(s)',
    ].join('\n') + '\n'
  }
  if (agentActor) {
    // One dedicated Ed25519 pair for the 60-second agent actor token. The service holds the private half, the host the public half.
    const a = pair(), h = HOSTS[agentActor]
    files['agent-tools.env'] = [
      `# Postmill service side of the agent tools for host "${agentActor}" (${h.home}). Append to service.env. One built module serves ONE host app: do not use on a service shared by both until the module can choose the host.`,
      'SMARTVIDEO_AGENT_TOOLS_MODULE=/opt/smartvideo/smartvideo-agent-tools.mjs', `SMARTVIDEO_HOST_BASE_URL=${h.home}`,
      `POSTMILL_AGENT_ACTOR_PRIVATE_KEY=${oneLine(a.privatePem)}`, `POSTMILL_AGENT_ACTOR_ORIGIN=${social}`, 'POSTMILL_AGENT_PAID_GENERATION=0', 'POSTMILL_AGENT_MAX_SPEND_USD_PER_CALL=5',
    ].join('\n') + '\n'
    files[h.file] += [`POSTMILL_AGENT_ACTOR_PUBLIC_KEY=${oneLine(a.publicPem)}`, `POSTMILL_AGENT_ACTOR_ORIGINS=${social}`].join('\n') + '\n'
    actorFingerprint = { [agentActor]: fingerprint(a.publicPem) }
  }
  if (redisLocal) files['compose.env'] = `# Read by docker compose for the always-on host (services/postmill/deploy/host). Same password as REDIS_URL in service.env.\nREDIS_PASSWORD=${redisPassword}\n`
  files['build-args.txt'] = [
    `SMARTVIDEO_API_HOST=${apiHost}`,
    `SMARTVIDEO_FRAME_ANCESTORS=${Object.values(HOSTS).map((h) => h.home).join(',')}`,
    `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=${Object.entries(HOSTS).map(([id, h]) => `${h.home}=${id}`).join(',')}`,
  ].join('\n') + '\n'
  const fingerprints = Object.fromEntries(Object.keys(HOSTS).map((id) => [id, { sso: fingerprint(sso[id].publicPem), bridge: fingerprint(bridge[id].publicPem) }]))
  return { files, fingerprints, actorFingerprint }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const opt = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d }
  const out = resolve(opt('--out', '.postmill-secrets'))
  const force = process.argv.includes('--force')
  if (existsSync(out) && !force) { console.error(`gen-keys: ${out} already exists; refusing to overwrite (use --force to replace every key)`); process.exit(2) }
  try { execFileSync('git', ['check-ignore', '-q', out], { stdio: 'ignore' }) } catch (e) {
    // exit 1 = inside a git work tree but not ignored; any other failure (not a repo, no git) is allowed.
    if (e.status === 1) { console.error(`gen-keys: ${out} is not git-ignored; choose an ignored path (default .postmill-secrets/)`); process.exit(2) }
  }
  const agentActor = opt('--agent-actor', null)
  const { files, fingerprints, actorFingerprint } = buildFiles({ agentActor, socialHost: opt('--social-host', 'social.smartvid.app'), apiHost: opt('--api-host', 'api.social.smartvid.app'), redisLocal: process.argv.includes('--redis-local'), redisHost: opt('--redis-host', 'redis') })
  mkdirSync(out, { recursive: true, mode: 0o700 }); chmodSync(out, 0o700)
  for (const [name, text] of Object.entries(files)) { const p = join(out, name); writeFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); console.log(`wrote ${p}`) }
  console.log('public-key fingerprints (sha256, first 16 hex):'); for (const [id, f] of Object.entries(fingerprints)) console.log(`  ${id}: sso ${f.sso}  bridge ${f.bridge}`)
  if (actorFingerprint) console.log(`agent actor public key fingerprint: ${JSON.stringify(actorFingerprint)}`)
  console.log('Secrets were written to the files only. Fill the REPLACE_ME values in service.env by hand (REDIS_URL is already set with --redis-local), then run preflight.mjs.')
}
