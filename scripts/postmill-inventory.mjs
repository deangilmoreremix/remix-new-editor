#!/usr/bin/env node
// Derives the Postmill feature inventory from the vendored upstream source (vendor/postmill) — counts are computed, not asserted.
// Writes docs/postmill/feature-inventory.json (deterministic). Run: node scripts/postmill-inventory.mjs [--check]
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = process.cwd()
const V = join(root, 'vendor/postmill')
const UPSTREAM = '28dbf3bccfe7448d74ab8904d038b664fdd67379' // v2.0.0 (previous pin 21505377e1fdb4560b26856d86c9ab19465953c4, v1.6.0)
const rel = (p) => relative(V, p).split('\\').join('/')
const ls = (d) => (existsSync(d) ? readdirSync(d) : [])
const dirs = (d) => ls(d).filter((n) => statSync(join(d, n)).isDirectory() && n !== 'node_modules')
const files = (d, re) => ls(d).filter((n) => statSync(join(d, n)).isFile() && re.test(n) && !/\.(spec|int-spec)\./.test(n))
const read = (p) => readFileSync(p, 'utf8')

const entries = []
const add = (category, slug, upstreamPath, extra = {}) => entries.push({ id: `PM-${category}-${slug}`, category, upstreamPath, ...extra })

// 1) Provider modules (machine-generated upstream table)
const inv = read(join(V, 'libraries/providers/PROVIDERS_INVENTORY.md'))
for (const m of inv.matchAll(/^\|\s*([\w-]+)\s*\|\s*(\w+)\s*\|\s*([\w-]+)\s*\|\s*(v\d+)\s*\|\s*(\w+)\s*\|\s*(yes|no)\s*\|/gm)) {
  const [, pkg, domain, providerId, , status] = m
  add(`PROV-${domain.toUpperCase()}`, `${pkg}${providerId !== pkg ? `-${providerId}` : ''}`, `libraries/providers/${pkg}`, { domain, providerId, upstreamStatus: status })
}

// 2) Agent tools and agents
const chat = join(V, 'libraries/nestjs-libraries/src/chat')
for (const f of files(join(chat, 'tools'), /\.ts$/)) if (/\.tool\.ts$|^integration\./.test(f)) add('AGENTTOOL', f.replace(/\.ts$/, '').replace(/\.tool$/, ''), `libraries/nestjs-libraries/src/chat/tools/${f}`)
for (const f of files(join(chat, 'agents'), /\.ts$/)) add('AGENT', f.replace(/\.ts$/, ''), `libraries/nestjs-libraries/src/chat/agents/${f}`)
add('AGENT', 'mcp-server', 'libraries/nestjs-libraries/src/chat/start.mcp.ts')
add('AGENT', 'mastra-service', 'libraries/nestjs-libraries/src/chat/mastra.service.ts')
add('AGENT', 'agent-graph', 'libraries/nestjs-libraries/src/agent/agent.graph.service.ts')

// 3) Backend controllers and their routes
const routes = join(V, 'apps/backend/src/api/routes')
for (const f of files(routes, /\.controller\.ts$/)) {
  const src = read(join(routes, f))
  const verbs = [...src.matchAll(/@(Get|Post|Put|Patch|Delete)\(/g)].length
  add('API', f.replace(/\.controller\.ts$/, ''), `apps/backend/src/api/routes/${f}`, { routes: verbs })
}

// 4) Background workflows (Inngest)
for (const f of files(join(V, 'apps/backend/src/inngest/functions'), /\.ts$/)) if (f !== 'index.ts') add('WORKFLOW', f.replace(/\.ts$/, ''), `apps/backend/src/inngest/functions/${f}`)

// 5) Frontend feature areas, and media tools (each tool directory)
const comp = join(V, 'apps/frontend/src/components')
for (const d of dirs(comp)) add('UI', d, `apps/frontend/src/components/${d}`)
const mt = join(comp, 'media-tools')
const PROVIDER_DIR = new Set(dirs(join(V, 'libraries/providers')))
for (const d of dirs(mt)) add(PROVIDER_DIR.has(d) ? 'MEDIAPROVIDERUI' : 'MEDIATOOL', d, `apps/frontend/src/components/media-tools/${d}`)

// 6) Other deliverables
for (const [slug, p] of [['sdk', 'apps/sdk'], ['cli-commands', 'apps/commands'], ['browser-extension', 'apps/extension'], ['openapi', 'openapi.yml'], ['e2e-tests', 'e2e'], ['i18n', 'i18n.json']]) if (existsSync(join(V, p))) add('PLATFORM', slug, p)
for (const f of files(join(V, 'agents'), /\.md$/)) add('AGENTDOC', f.replace(/\.md$/, ''), `agents/${f}`)

entries.sort((a, b) => a.id.localeCompare(b.id))
const ids = new Set(); for (const e of entries) { if (ids.has(e.id)) e.id += `-${e.upstreamPath.replace(/\W+/g, '-')}`; ids.add(e.id) }
const missing = entries.filter((e) => !existsSync(join(V, e.upstreamPath)))
const byCategory = {}; for (const e of entries) byCategory[e.category] = (byCategory[e.category] ?? 0) + 1
const out = { upstream: { repo: 'postmill-ai/postmill-app', commit: UPSTREAM }, total: entries.length, byCategory, entries }
const text = JSON.stringify(out, null, 2) + '\n'
const target = join(root, 'docs/postmill/feature-inventory.json')
if (process.argv.includes('--check')) {
  const same = existsSync(target) && read(target) === text
  console.log(same ? `inventory up to date (${entries.length} entries)` : 'inventory is stale: run node scripts/postmill-inventory.mjs')
  process.exit(same && !missing.length ? 0 : 1)
}
writeFileSync(target, text)
console.log(`${entries.length} entries; paths missing in vendor: ${missing.length}`)
console.log(byCategory)
if (missing.length) { console.error(missing.map((m) => m.upstreamPath).join('\n')); process.exit(1) }
