#!/usr/bin/env node
// Generate every secret the shared Postmill deployment needs, for BOTH host apps, in one place.
// Output goes only to files (mode 0600 in a 0700 directory) that git must ignore; the terminal shows file names and
// public-key fingerprints, never a secret. Existing output is never overwritten without --force.
//
//   node services/postmill/deploy/gen-keys.mjs [--out .postmill-secrets] [--social-host social.smartvid.app]
//        [--api-host api.social.smartvid.app] [--force]
//
// Files written:
//   service.env     values for the Postmill container (secrets plus the URLs derived from the host names)
//   host-remix.env  values for smartvid.app   (remix-new-editor, host id "smartvid")
//   host-ohb.env    values for go.smartvid.app (OpenHiggsBolt,   host id "go")
//   build-args.txt  the docker build arguments (no secrets)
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

export function buildFiles({ socialHost, apiHost }) {
  const social = `https://${socialHost}`
  const api = `https://${apiHost}`
  const sso = {}, bridge = {}
  for (const id of Object.keys(HOSTS)) { sso[id] = pair(); bridge[id] = pair() }
  const hostApps = Object.fromEntries(Object.entries(HOSTS).map(([id, h]) => [id, { publicKeyPem: sso[id].publicPem.trim(), label: h.label, home: h.home }]))
  const clientId = 'smartvideo-sso'
  const clientSecret = b64(32)
  const files = {}
  files['service.env'] = [
    '# Postmill container environment. Put these in the platform secret manager; do not commit, do not `source` this file.',
    `MAIN_URL=${social}`, `FRONTEND_URL=${social}`, `NEXT_PUBLIC_BACKEND_URL=${api}`, 'BACKEND_INTERNAL_URL=http://localhost:3000',
    'IS_GENERAL=true', 'DISABLE_REGISTRATION=true', 'USE_INNGEST=true',
    `JWT_SECRET=${b64(48)}`,
    "# Filled in by hand: the runtime role's connection string (...@<project host>:5432/postgres?schema=postmill), the Redis URL, Inngest keys.",
    'DATABASE_URL=REPLACE_ME', 'POSTMILL_ALLOWED_DB_HOST=bzxohkrxcwodllketcpz', 'POSTMILL_ALLOWED_DB_NAME=postgres', 'REDIS_URL=REPLACE_ME',
    'INNGEST_EVENT_KEY=REPLACE_ME', 'INNGEST_SIGNING_KEY=REPLACE_ME', `INNGEST_SERVE_ORIGIN=${api}`, 'UPLOAD_DIRECTORY=/uploads',
    '# Identity broker (runs inside the same container).',
    `SSO_SIGNING_SECRET=${b64(48)}`, `SSO_CLIENT_ID=${clientId}`, `SSO_CLIENT_SECRET=${clientSecret}`, 'SSO_PORT=5100',
    `SSO_HOST_APPS='${JSON.stringify(hostApps)}'`,
    '# Postmill sign-in through the broker (generic OIDC).',
    'POSTMILL_GENERIC_OAUTH=true', `POSTMILL_OAUTH_AUTH_URL=${social}/sso/authorize`, `POSTMILL_OAUTH_TOKEN_URL=${social}/sso/token`, `POSTMILL_OAUTH_USERINFO_URL=${social}/sso/userinfo`,
    `POSTMILL_OAUTH_CLIENT_ID=${clientId}`, `POSTMILL_OAUTH_CLIENT_SECRET=${clientSecret}`, 'NEXT_PUBLIC_POSTMILL_OAUTH_DISPLAY_NAME=SmartVideo',
    '# No social provider registers until the owner lists one; publishing goes through MuAPI.',
    'SMARTVIDEO_ALLOWED_SOCIAL_PROVIDERS=',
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
    ].join('\n') + '\n'
  }
  files['build-args.txt'] = [
    `SMARTVIDEO_API_HOST=${apiHost}`,
    `SMARTVIDEO_FRAME_ANCESTORS=${Object.values(HOSTS).map((h) => h.home).join(',')}`,
    `NEXT_PUBLIC_SMARTVIDEO_BRIDGE_HOSTS=${Object.entries(HOSTS).map(([id, h]) => `${h.home}=${id}`).join(',')}`,
  ].join('\n') + '\n'
  const fingerprints = Object.fromEntries(Object.keys(HOSTS).map((id) => [id, { sso: fingerprint(sso[id].publicPem), bridge: fingerprint(bridge[id].publicPem) }]))
  return { files, fingerprints }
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
  const { files, fingerprints } = buildFiles({ socialHost: opt('--social-host', 'social.smartvid.app'), apiHost: opt('--api-host', 'api.social.smartvid.app') })
  mkdirSync(out, { recursive: true, mode: 0o700 }); chmodSync(out, 0o700)
  for (const [name, text] of Object.entries(files)) { const p = join(out, name); writeFileSync(p, text, { mode: 0o600 }); chmodSync(p, 0o600); console.log(`wrote ${p}`) }
  console.log('public-key fingerprints (sha256, first 16 hex):'); for (const [id, f] of Object.entries(fingerprints)) console.log(`  ${id}: sso ${f.sso}  bridge ${f.bridge}`)
  console.log('Secrets were written to the files only. Fill the REPLACE_ME values in service.env by hand, then run preflight.mjs.')
}
