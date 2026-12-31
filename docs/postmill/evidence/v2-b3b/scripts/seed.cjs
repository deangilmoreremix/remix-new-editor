// RIG ONLY (throwaway local DB): users/orgs/integration/posts and session JWTs signed with the local throwaway JWT secret.
const T = '/tmp/claude-0/s/590833020237/scratchpad/v2b3b/full/'
const { PrismaClient } = require(T + 'node_modules/@prisma/client')
const jwt = require(T + 'node_modules/jsonwebtoken')
const fs = require('fs')
const { AuthService } = require(T + 'apps/backend/dist/libraries/helpers/src/auth/auth.service.js')
const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
;(async () => {
  const roles = Object.fromEntries((await p.appRole.findMany()).map((r) => [r.key, r.id]))
  const out = {}
  for (const [name, done] of [['done', true], ['fresh', false]]) {
    const user = await p.user.create({ data: { email: `b3b-${name}@example.invalid`, providerName: 'GENERIC', providerId: 'smartvid:b3b_' + name, activated: true, tosAcceptedAt: new Date(), tosVersion: '1' } })
    const org = await p.organization.create({ data: { name: `b3b-${name}`, setupCompletedAt: done ? new Date() : null } })
    await p.userOrganization.create({ data: { userId: user.id, organizationId: org.id, roleId: roles.owner } })
    out[name] = { user: user.id, org: org.id, jwt: jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '2d' }) }
  }
  const integ = await p.integration.create({ data: { organizationId: out.done.org, internalId: 'did:plc:rigaaaaaaaaaaaaaaaaaaaa', name: 'Rig account', picture: '', providerIdentifier: 'bluesky', providerVersion: 'v1', type: 'social', token: AuthService.fixedEncryption('rig-token'), refreshToken: AuthService.fixedEncryption('rig-refresh'), customInstanceDetails: AuthService.fixedEncryption(JSON.stringify({ service: 'https://bsky.social', identifier: 'rig.bsky.social', password: 'rig-not-an-app-pw' })), profile: 'rig.bsky.social' } })
  const mk = (id, content, state, days, extra = {}) => p.post.create({ data: { id, organizationId: out.done.org, integrationId: integ.id, content, group: 'g-' + id, publishDate: new Date(Date.now() + days * 86400000), state, image: '[]', settings: '{"__type":"bluesky"}', ...extra } })
  await mk('b3bpost-queue', '<p>Planned post for the calendar</p>', 'QUEUE', 1)
  await mk('b3bpost-draft', '<p>A draft</p>', 'DRAFT', 2)
  await mk('b3bpost-published', '<p>Already published</p>', 'PUBLISHED', -1, { releaseId: 'at://did:plc:rigaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/3kb3b', releaseURL: 'https://bsky.app/profile/rig/post/3kb3b' })
  fs.writeFileSync(process.argv[2], JSON.stringify(out))
  console.log('seeded')
  await p.$disconnect()
})().catch((e) => { console.error(String(e.message).slice(0, 800)); process.exit(1) })
