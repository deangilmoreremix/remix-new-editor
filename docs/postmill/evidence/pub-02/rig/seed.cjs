// RIG ONLY: throwaway users/organisations in the local throwaway Postgres, plus forged session JWTs (instead of Clerk + the broker SSO).
const path = '/tmp/pm-e2e/postmill/'
const { PrismaClient } = require(path + 'node_modules/@prisma/client')
const jwt = require(path + 'node_modules/jsonwebtoken')
const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
const stamp = Date.now().toString(36)
;(async () => {
  const roles = Object.fromEntries((await p.appRole.findMany()).map((r) => [r.key, r.id]))
  const out = {}
  for (const [name, provider, role] of [['sv1', 'smartvid:user_pub02_A', 'owner'], ['sv2', 'smartvid:user_pub02_B', 'owner'], ['go1', 'go:user_pub02_A', 'owner']]) {
    const user = await p.user.create({ data: { email: `pub02-${name}-${stamp}@example.invalid`, providerName: 'GENERIC', providerId: provider + '_' + stamp, activated: true, tosAcceptedAt: new Date(), tosVersion: '1' } })
    const org = await p.organization.create({ data: { name: `pub02-${name}-${stamp}`, setupCompletedAt: new Date() } })
    await p.userOrganization.create({ data: { userId: user.id, organizationId: org.id, roleId: roles[role] } })
    out[name] = { user: user.id, org: org.id, providerId: user.providerId, jwt: jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '2d' }) }
  }
  require('fs').writeFileSync('/tmp/pub02/rig/accounts.json', JSON.stringify(out))
  console.log(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { org: v.org, providerId: v.providerId }])))
  await p.$disconnect()
})().catch((e) => { console.error(String(e.message).slice(0, 400)); process.exit(1) })
