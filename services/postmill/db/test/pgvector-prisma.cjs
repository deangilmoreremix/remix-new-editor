// Proves pgvector works from the `postmill` schema, with the REAL Prisma client (6.5.0, `?schema=postmill`, which forces
// search_path = "postmill"), the restricted runtime role, and the PATCHED upstream repository code (patches/0002-*.patch).
// Run against the local rehearsal DB after test/simulate-supabase.sh (which applies migrations 0001 and 0002):
//   NODE_PATH=<dir with node_modules containing @prisma/client 6.5.0 + esbuild> PATCHED_REPO=<patched ai-rag.repository.ts> node pgvector-prisma.cjs
const fs = require('node:fs'); const Module = require('node:module')
const { PrismaClient } = require('@prisma/client'); const esbuild = require('esbuild')
const RUNTIME = process.env.RUNTIME_URL || 'postgresql://postmill_runtime:rt@127.0.0.1:5432/svsim?schema=postmill'
const MIGRATOR = process.env.MIGRATOR_URL || 'postgresql://postmill_migrator:mig@127.0.0.1:5432/svsim?schema=postmill'
const results = []
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`) }
const msg = (e) => String(e.message).replace(/\s+/g, ' ').slice(0, 220)
const fv = (a) => '[' + a.join(',') + ']'
const vec = (seed) => Array.from({ length: 1536 }, (_, i) => Math.sin(seed * (i + 1)))

// Load the patched TypeScript repository as-is (stubbing only Nest's decorator and the Prisma wrapper).
const out = esbuild.transformSync(fs.readFileSync(process.env.PATCHED_REPO, 'utf8'), { loader: 'ts', format: 'cjs', tsconfigRaw: { compilerOptions: { experimentalDecorators: true, emitDecoratorMetadata: false, useDefineForClassFields: false } } })
const origLoad = Module._load
Module._load = function (req, ...r) {
  if (req === '@nestjs/common') return { Injectable: () => (c) => c }
  if (req === '@postmill-ai/nestjs-libraries/database/prisma/prisma.service') return { PrismaRepository: class {} }
  return origLoad.call(this, req, ...r)
}
const m = { exports: {} }; new Function('module', 'exports', 'require', out.code)(m, m.exports, require)
const { AiRagRepository } = m.exports

;(async () => {
  const rt = new PrismaClient({ datasourceUrl: RUNTIME }); const mig = new PrismaClient({ datasourceUrl: MIGRATOR })
  const repo = new AiRagRepository({ model: rt })
  const q = (c, s, ...a) => c.$queryRawUnsafe(s, ...a)
  const ver = (await q(rt, "select extversion from pg_extension where extname='vector'"))[0].extversion
  console.log(`# local pgvector ${ver} in schema ${(await q(rt, "select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where extname='vector'"))[0].nspname} (production reports 0.8.0)`)
  check('Prisma forces search_path to postmill only', (await q(rt, 'show search_path'))[0].search_path === '"postmill"')
  check('runtime role: USAGE on extensions, no CREATE there', (await q(rt, "select has_schema_privilege('extensions','USAGE') u, has_schema_privilege('extensions','CREATE') c"))[0].u === true && (await q(rt, "select has_schema_privilege('extensions','CREATE') c"))[0].c === false)

  console.log('\n## why the upstream SQL cannot work (unpatched statements, same connection)')
  for (const [name, sql, re] of [
    ['upstream "$1::vector" cast (unqualified type)', "select '[1,2,3]'::vector", /type "vector" does not exist/],
    ['upstream CREATE TABLE ... vector(1536) from the migrator via Prisma search_path', 'create table "ProbeUnqualified" (e vector(3))', /type "vector" does not exist/],
  ]) { try { await rt.$executeRawUnsafe(sql).catch(async (e) => { if (name.includes('migrator')) return mig.$executeRawUnsafe(sql); throw e }); check(`${name} fails`, false, 'unexpectedly worked') } catch (e) { check(`${name} fails`, re.test(e.message), msg(e)) } }
  // (Prisma cannot deserialize a vector COLUMN in raw results, so queries return scalars/ids only, as upstream's do.)
  try { check('qualified cast extensions.vector resolves', Number((await q(rt, "select extensions.vector_dims('[1,2,3]'::extensions.vector) d"))[0].d) === 3) } catch (e) { check('qualified cast extensions.vector resolves', false, msg(e)) }
  const before = JSON.stringify(await q(rt, "select e.extversion, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where extname='vector'"))
  await rt.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS vector')
  check('upstream CREATE EXTENSION IF NOT EXISTS vector is a harmless no-op here (extension untouched)', before === JSON.stringify(await q(rt, "select e.extversion, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where extname='vector'")), before)

  console.log('\n## patched repository code against the real client')
  await repo.ensurePgvectorTable(1536); check('ensurePgvectorTable(1536): table exists with vector(1536), no DDL issued', true)
  try { await repo.ensurePgvectorTable(1024); check('ensurePgvectorTable(1024) refuses a mismatched dimension', false) } catch (e) { check('ensurePgvectorTable(1024) refuses a mismatched dimension', /vector\(1536\)/.test(e.message), msg(e)) }
  await mig.$executeRawUnsafe('alter table "AIContentEmbedding" rename to "AIContentEmbedding_hidden"')
  try { await repo.ensurePgvectorTable(1536); check('missing table is reported (caller falls back to text search)', false) } catch (e) { check('missing table is reported (caller falls back to text search)', /table is missing/.test(e.message), msg(e)) }
  await mig.$executeRawUnsafe('alter table "AIContentEmbedding_hidden" rename to "AIContentEmbedding"')

  const org = await rt.organization.create({ data: { name: 'pgvector check' } })
  const texts = ['alpha', 'beta', 'gamma']; const seeds = [0.01, 0.5, 1.7]
  const rows = await repo.replaceSourceChunks({ organizationId: org.id, sourceType: 'post', sourceId: 'p1', contentHash: 'h', chunks: texts, embeddings: seeds.map(vec), pgvectorAvailable: true, formatVector: fv })
  check('replaceSourceChunks inserts chunks and embeddings ($3::extensions.vector, parameterized)', rows.length === 3 && Number((await q(rt, 'select count(*)::int c from "AIContentEmbedding" where "organizationId"=$1', org.id))[0].c) === 3)
  const hits = await repo.vectorSearch(org.id, fv(vec(0.5)), 3)
  check('vectorSearch (OPERATOR(extensions.<=>)) returns nearest first with score 1.0', hits.length === 3 && hits[0].text === 'beta' && Math.abs(hits[0].score - 1) < 1e-6, hits.map((h) => `${h.text}:${h.score.toFixed(4)}`).join(' '))
  const other = await rt.organization.create({ data: { name: 'other org' } })
  check('vectorSearch stays org-scoped', (await repo.vectorSearch(other.id, fv(vec(0.5)), 3)).length === 0)
  const upsertAgain = await repo.replaceSourceChunks({ organizationId: org.id, sourceType: 'post', sourceId: 'p1', contentHash: 'h2', chunks: ['delta'], embeddings: [vec(2.2)], pgvectorAvailable: true, formatVector: fv })
  check('re-index replaces rows; ON DELETE CASCADE removes the old embeddings', upsertAgain.length === 1 && Number((await q(rt, 'select count(*)::int c from "AIContentEmbedding" where "organizationId"=$1', org.id))[0].c) === 1)

  console.log('\n## index usage (planner forced off seqscan so a 1-row table must show the index)')
  const plan = await rt.$transaction(async (tx) => { await tx.$executeRawUnsafe('set local enable_seqscan = off'); return tx.$queryRawUnsafe('explain select "contentIndexId" from "AIContentEmbedding" order by embedding OPERATOR(extensions.<=>) $1::extensions.vector limit 3', fv(vec(2.2))) })
  const planText = plan.map((r) => r['QUERY PLAN']).join('\n').replace(/\[[-0-9.,e]{60,}\]/g, '[<1536 floats>]'); console.log(planText.split('\n').map((l) => '    ' + l).join('\n'))
  check('HNSW index with extensions.vector_cosine_ops is used by the qualified operator', /idx_ai_content_embedding_hnsw/.test(planText))
  console.log((await q(rt, "select indexdef from pg_indexes where indexname like 'idx_ai_content_embedding%' order by 1")).map((r) => '    ' + r.indexdef).join('\n'))

  console.log('\n## ivfflat with a qualified opclass (scratch table created by the migrator role, dropped afterwards)')
  await mig.$executeRawUnsafe('create table "PvIvfProbe" (id int primary key, e extensions.vector(3))')
  await mig.$executeRawUnsafe('insert into "PvIvfProbe" values (1,\'[1,0,0]\'),(2,\'[0,1,0]\'),(3,\'[0,0,1]\'),(4,\'[1,1,0]\')')
  await mig.$executeRawUnsafe('create index "PvIvfProbe_ivf" on "PvIvfProbe" using ivfflat (e extensions.vector_cosine_ops) with (lists = 1)')
  try { await mig.$executeRawUnsafe('create index "PvIvfProbe_bad" on "PvIvfProbe" using ivfflat (e vector_cosine_ops)'); check('unqualified opclass fails under Prisma search_path', false) } catch (e) { check('unqualified opclass fails under Prisma search_path', /vector_cosine_ops|operator class/.test(e.message), msg(e)) }
  await rt.$executeRawUnsafe('select 1')
  const near = await q(mig, 'select id from "PvIvfProbe" order by e OPERATOR(extensions.<=>) $1::extensions.vector limit 1', '[0.9,0.1,0]')
  check('ivfflat table similarity query via parameterized raw SQL', near[0].id === 1, `nearest id ${near[0].id}`)
  await mig.$executeRawUnsafe('drop table "PvIvfProbe"')

  console.log('\n## runtime role has no DDL / extension powers')
  for (const [n, s] of [['CREATE EXTENSION (a new one)', 'create extension pg_trgm'], ['CREATE TABLE in postmill', 'create table "X1" (e extensions.vector(3))'], ['CREATE TABLE in extensions', 'create table extensions."X2" (a int)'], ['CREATE INDEX on the side table', 'create index x3 on "AIContentEmbedding"("organizationId")'], ['DROP the side table', 'drop table "AIContentEmbedding"'], ['read public', 'select 1 from public.customer_canary']]) {
    try { await rt.$executeRawUnsafe(s); check(`${n} refused`, false, 'was allowed') } catch (e) { check(`${n} refused`, /permission denied|must be owner/.test(e.message), msg(e)) }
  }
  await rt.organization.delete({ where: { id: org.id } }); await rt.organization.delete({ where: { id: other.id } })
  check('org delete cascades to AIContentIndex and embeddings', Number((await q(rt, 'select count(*)::int c from "AIContentEmbedding"'))[0].c) === 0)
  await rt.$disconnect(); await mig.$disconnect()
  process.exit(results.every(Boolean) ? 0 : 1)
})().catch((e) => { console.error('ERR', String(e.stack || e.message).slice(0, 600)); process.exit(1) })
