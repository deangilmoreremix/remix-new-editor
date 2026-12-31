// RIG ONLY: throwaway users/orgs in the local throwaway Postgres + forged session JWTs (no Clerk, no broker).
const T = process.env.RIG_TREE + '/'
const { PrismaClient } = require(T + 'node_modules/@prisma/client')
const jwt = require(T + 'node_modules/jsonwebtoken')
const fs = require('fs')
const p = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL })
const stamp = Date.now().toString(36)
;(async () => {
  const roles = Object.fromEntries((await p.appRole.findMany()).map((r) => [r.key, r.id]))
  const out = {}
  for (const [name, provider, role] of [['a', 'smartvid:user_t2_A', 'owner'], ['b', 'smartvid:user_t2_B', 'owner'], ['m', 'smartvid:user_t2_M', 'member']]) {
    const user = await p.user.create({ data: { email: `t2-${name}-${stamp}@example.invalid`, providerName: 'GENERIC', providerId: provider + '_' + stamp, activated: true, tosAcceptedAt: new Date(), tosVersion: '1' } })
    const org = name === 'm' ? { id: out.a.org } : await p.organization.create({ data: { name: `t2-${name}-${stamp}`, setupCompletedAt: new Date() } })
    await p.userOrganization.create({ data: { userId: user.id, organizationId: org.id, roleId: roles[role] } })
    out[name] = { user: user.id, org: org.id, providerId: user.providerId, jwt: jwt.sign(user, process.env.JWT_SECRET, { expiresIn: '2d' }) }
  }
  fs.writeFileSync('accounts.json', JSON.stringify(out), { mode: 0o600 })
  console.log('seeded', Object.keys(out))
  await p.$disconnect()
})().catch((e) => { console.error(String(e.message).slice(0, 600)); process.exit(1) })
