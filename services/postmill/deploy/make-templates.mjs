#!/usr/bin/env node
// Regenerate env.example and env.hosts.example from gen-keys.mjs so the templates cannot drift from what the generator writes.
// Every secret value is replaced by REPLACE_ME (or a shape hint); run after changing gen-keys.mjs.  node make-templates.mjs
import { buildFiles } from './gen-keys.mjs'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const { files } = buildFiles({ socialHost: 'social.smartvid.app', apiHost: 'api.social.smartvid.app' })
const hint = {
  JWT_SECRET: '=REPLACE_ME   # at least 32 random characters; gen-keys.mjs makes one',
  SSO_SIGNING_SECRET: '=REPLACE_ME   # gen-keys.mjs',
  WEBHOOK_SIGNING_SECRET: '=REPLACE_ME   # gen-keys.mjs; at least 32 characters, different from JWT_SECRET',
  SSO_CLIENT_SECRET: '=REPLACE_ME   # gen-keys.mjs; same value as POSTMILL_OAUTH_CLIENT_SECRET',
  POSTMILL_OAUTH_CLIENT_SECRET: '=REPLACE_ME   # same value as SSO_CLIENT_SECRET',
  SSO_HOST_APPS: `='{"smartvid":{"publicKeyPem":"-----BEGIN PUBLIC KEY-----\\n...\\n-----END PUBLIC KEY-----","label":"SmartVideo AI","home":"https://smartvid.app"},"go":{"publicKeyPem":"...","label":"SmartVideo GO AI","home":"https://go.smartvid.app"}}'`,
  POSTMILL_SSO_PRIVATE_KEY: '=REPLACE_ME   # ed25519 PKCS8 PEM, newlines written as \\n; gen-keys.mjs',
  POSTMILL_BRIDGE_PRIVATE_KEY: '=REPLACE_ME   # ed25519 PKCS8 PEM, newlines written as \\n; gen-keys.mjs',
  VITE_POSTMILL_BRIDGE_PUBLIC_KEY: '=REPLACE_ME   # the public half of POSTMILL_BRIDGE_PRIVATE_KEY',
  NEXT_PUBLIC_POSTMILL_BRIDGE_PUBLIC_KEY: '=REPLACE_ME   # the public half of POSTMILL_BRIDGE_PRIVATE_KEY',
}
const scrub = (text) => text.split('\n').map((l) => { const k = l.split('=')[0]; return hint[k] ? k + hint[k] : l }).join('\n')
const header = '# TEMPLATE, no secrets. Generate real values: node services/postmill/deploy/gen-keys.mjs (writes the git-ignored .postmill-secrets/)\n# Check them: node services/postmill/deploy/preflight.mjs all --service <service.env> --remix <host-remix.env> --ohb <host-ohb.env>\n'
writeFileSync(join(here, 'env.example'), header + scrub(files['service.env']))
writeFileSync(join(here, 'env.hosts.example'), header + '# ---- remix-new-editor (smartvid.app): set in its Netlify site ----\n' + scrub(files['host-remix.env']) + '\n# ---- OpenHiggsBolt (go.smartvid.app): set in its hosting environment ----\n' + scrub(files['host-ohb.env']))
console.log('wrote env.example and env.hosts.example')
