// RIG ONLY: throwaway users/orgs/integration/posts in the local throwaway Postgres, plus forged session JWTs (instead of Clerk + broker SSO).
const T = '/tmp/claude-0/s/590833020237/scratchpad/v2b2b/tree/'
const { PrismaClient } = require(T + 'node_modules/@prisma/client')
const jwt = require(T + 'node_modules/jsonwebtoken')
const fs = require('fs')
const { AuthService } = require(T + 'apps/backend/dist/libraries/helpers/src/auth/auth.service.js')
const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
const stamp = Date.now().toString(36)
;(async () => {
  const roles = Object.fromEntries((await p.appRole.findMany()).map((r) => [r.key, r.id]))
  const out = {}
  for (const [name, provider, role] of [['a', 'smartvid:user_rig_A', 'owner'], ['b', 'smartvid:user_rig_B', 'owner'], ['m', 'smartvid:user_rig_M', 'member']]) {
    const user = await p.user.create({ data: { email: `rig-${name}-${stamp}@example.invalid`, providerName: 'GENERIC', providerId: provider + '_' + stamp, activated: true, tosAcceptedAt: new Date(), tosVersion: '1' } })
    const org = name === 'm' ? { id: out.a.org } : await p.organization.create({ data: { name: `rig-${name}-${stamp}`, setupCompletedAt: new Date() } })
    await p.userOrganization.create({ data: { userId: user.id, organizationId: org.id, roleId: roles[role] } })
    out[name] = { user: user.id, org: org.id, providerId: user.providerId, jwt: jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '2d' }) }
  }
  const integ = await p.integration.create({ data: { organizationId: out.a.org, internalId: 'did:plc:rigaaaaaaaaaaaaaaaaaaaa', name: 'Rig account', picture: '', providerIdentifier: 'bluesky', providerVersion: 'v1', type: 'social', token: AuthService.fixedEncryption('rig-token'), refreshToken: AuthService.fixedEncryption('rig-refresh'), customInstanceDetails: AuthService.fixedEncryption(JSON.stringify({ service: 'https://bsky.social', identifier: 'rig.bsky.social', password: 'rig-not-an-app-pw' })), profile: 'rig.bsky.social' } })
  const mk = (id, content, state, extra = {}) => p.post.create({ data: { id, organizationId: out.a.org, integrationId: integ.id, content, group: 'g-' + id, publishDate: new Date(Date.now() + 86400000), state, image: '[]', settings: '{"__type":"bluesky"}', ...extra } })
  await mk('rigpost-queue', '<p>Hello from the rig</p>', 'QUEUE')
  await mk('rigpost-published', '<p>Already published</p>', 'PUBLISHED', { releaseId: 'at://did:plc:rigaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3krig', releaseURL: 'https://bsky.app/profile/rig/post/3krig' })
  out.integration = integ.id
  fs.writeFileSync('accounts.json', JSON.stringify(out))
  console.log('seeded', Object.keys(out))
  await p.$disconnect()
})().catch((e) => { console.error(String(e.message).slice(0, 600)); process.exit(1) })
