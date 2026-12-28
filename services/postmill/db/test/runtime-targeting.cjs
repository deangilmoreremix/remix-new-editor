// Proves, with the REAL upstream Prisma client (6.5.0), that the restricted runtime role works only inside `postmill`.
// Run against the local rehearsal DB after test/simulate-supabase.sh. Needs upstream's generated @prisma/client on the path:
//   cd <patched copy of vendor/postmill> && node <repo>/services/postmill/db/test/runtime-targeting.cjs
const { PrismaClient } = require('@prisma/client')
const url = process.env.RUNTIME_URL || 'postgresql://postmill_runtime:rt@127.0.0.1:5432/svsim?schema=postmill'
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`) }
;(async () => {
  const p = new PrismaClient({ datasourceUrl: url })
  const sp = (await p.$queryRawUnsafe('show search_path'))[0].search_path
  check('Prisma forces search_path to postmill only', sp === '"postmill"', sp)
  const org = await p.organization.create({ data: { name: 'Runtime targeting check' } })
  check('model write lands in postmill."Organization"', !!org.id)
  check('model read works', (await p.organization.count()) >= 1)
  await p.organization.delete({ where: { id: org.id } })
  for (const [name, sql] of [['read public (existing customer data)', 'select count(*) from public.customer_canary'], ['read another app schema', 'select count(*) from smartcrm.contacts'], ['create a table in postmill (runtime DDL)', 'create table "Leak" (a int)'], ['create a table in public', 'create table public."Leak" (a int)'], ['drop a postmill table', 'drop table "Organization"']]) {
    try { await p.$executeRawUnsafe(sql); check(`${name} is refused`, false, 'was allowed') } catch (e) { check(`${name} is refused`, /permission denied|must be owner/.test(String(e.message))) }
  }
  // Known, documented limitation: Prisma overrides search_path, so Supabase's `extensions.vector` type is not visible.
  try { await p.$queryRawUnsafe("select '[1,2]'::vector"); check('pgvector type visible (unexpected)', true) } catch (e) { check('pgvector unreachable from postmill (expected; upstream falls back to text search)', /does not exist/.test(String(e.message))) }
  await p.$disconnect()
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('ERR', String(e.message).slice(0, 300)); process.exit(1) })
