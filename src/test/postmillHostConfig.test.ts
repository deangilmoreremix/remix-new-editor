// @vitest-environment node
// Host-side deployment configuration of SmartSocial (Postmill): reads files only, no network, no keys.
// docs/postmill/HOST_APP_CONFIGURATION.md lists every variable; this keeps .env.example and netlify.toml in step with the code.
import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const root = join(__dirname, '..', '..')
const read = (p: string) => readFileSync(join(root, p), 'utf8')
const toml = read('netlify.toml')
const envExample = read('.env.example')

const sources = [
  ...readdirSync(join(root, 'netlify/functions')).filter((f) => /^postmill-.*\.js$/.test(f)).map((f) => `netlify/functions/${f}`),
  'netlify/functions/_shared/postmillActorAuth.js',
  'src/features/personalization/shared/personalization/postmillBridgeConfig.ts',
  'src/lib/postmill/approvalFlag.ts',
  'services/postmill/host-core/src/config.ts',
  'services/postmill/host-core/src/spendLedger.ts',
  'services/postmill/host-core/src/signing.ts',
  'services/postmill/host-core/src/server.ts',
]
const used = new Set<string>()
for (const f of sources) for (const m of read(f).matchAll(/\b((?:VITE_)?POSTMILL_[A-Z0-9_]+[A-Z0-9])\b/g)) used.add(m[1])
// Names that are code constants or Postmill-service-only, not environment variables of the host.
const NOT_ENV = new Set(['POSTMILL_AGENT_ACTOR_PRIVATE_KEY' /* service side only */, 'POSTMILL_SCHEMA', 'POSTMILL_BRIDGE_APP_ID', 'POSTMILL_BRIDGE_TOKEN_ENDPOINT'])

describe('postmill host configuration', () => {
  it('documents every Postmill variable the host code reads in .env.example', () => {
    const missing = [...used].filter((n) => !NOT_ENV.has(n) && !new RegExp(`^${n}=`, 'm').test(envExample))
    expect(missing).toEqual([])
  })

  it('keeps .env.example free of values (names only)', () => {
    const filled = envExample.split('\n').filter((l) => /^(VITE_)?POSTMILL_[A-Z0-9_]+=.+/.test(l) && !/^POSTMILL_HOST_APP=smartvid$/.test(l))
    expect(filled).toEqual([])
  })

  it('bundles the TypeScript-importing Postmill functions with esbuild', () => {
    for (const fn of ['postmill-bridge-token', 'postmill-agent-entitlement', 'postmill-approvals']) expect(toml).toContain(`[functions."${fn}"]`)
  })

  it('lists only PUBLIC Postmill values in SECRETS_SCAN_OMIT_KEYS', () => {
    const omit = /SECRETS_SCAN_OMIT_KEYS = "([^"]+)"/.exec(toml)![1].split(',')
    expect(omit).toContain('VITE_POSTMILL_BRIDGE_PUBLIC_KEY')
    for (const k of omit.filter((x) => /POSTMILL/.test(x))) expect(k).not.toMatch(/PRIVATE|SIGNING|SECRET|SERVICE_ROLE/)
  })

  it('never uses a wildcard in the frame-ancestors policy or in the Postmill origins', () => {
    const fa = /frame-ancestors ([^"]+)"/.exec(toml)![1]
    expect(fa).not.toContain('*')
    expect(toml).not.toMatch(/frame-src[^\n"]*\*/)
    expect(envExample).not.toMatch(/^[A-Z_]*POSTMILL_[A-Z_]*ORIGINS=.*\*/m)
  })

  it('has no Netlify function that publishes: the Postmill functions only sign tokens and approvals', () => {
    for (const f of sources.filter((s) => s.startsWith('netlify/functions/postmill-'))) {
      const code = read(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')
      expect(code).not.toMatch(/publishOne|publishToYouTube|publishToInstagram|schedulePost|\/publish/)
    }
  })
})
