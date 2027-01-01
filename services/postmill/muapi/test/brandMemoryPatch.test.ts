// PORT-FIX-05 part B, patch 0101: brand memory for the original Postmill agents and the SmartVideo tool wiring.
// Pins what the patch may touch (no migration, no schema, none of the draft-only files), the pgvector and cascade facts it relies on, and runs
// the pure modules carried inside the patch (so drift in the carried text fails here even though the Nest and Mastra specs inside the patch
// need the patched tree's dependencies).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const PATCH = 'services/postmill/patches/0101-smartvideo-brand-memory-and-agent-tools.patch'
const patch = read(PATCH)
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo/agent-brand'

const createdBy = (path: string): string => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
const added = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
}

describe('patch 0101: what it touches', () => {
  it('sorts after 0091', () => {
    const names = ['0091-smartvideo-agent-draft-only.patch', '0101-smartvideo-brand-memory-and-agent-tools.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('touches exactly the reviewed files: no migration, no schema, no vendor path, none of the draft-only or publishing files', () => {
    expect([...files].sort()).toEqual([
      'apps/backend/src/api/routes/ai-user.brand-limits.spec.ts',
      'apps/backend/src/api/routes/ai-user.controller.ts',
      'libraries/nestjs-libraries/src/ai/ai-model.provider.spec.ts',
      'libraries/nestjs-libraries/src/ai/ai-model.provider.ts',
      'libraries/nestjs-libraries/src/chat/agents/content.agent.ts',
      'libraries/nestjs-libraries/src/chat/agents/media.agent.ts',
      'libraries/nestjs-libraries/src/chat/agents/ops.agent.ts',
      'libraries/nestjs-libraries/src/chat/load.tools.service.spec.ts',
      'libraries/nestjs-libraries/src/chat/load.tools.service.ts',
      `${SV}/brand-prompt.spec.ts`,
      `${SV}/brand-prompt.ts`,
      `${SV}/embedding-gate.spec.ts`,
      `${SV}/embedding-gate.ts`,
      `${SV}/specialist-guide.spec.ts`,
      `${SV}/specialist-guide.ts`,
    ].sort())
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\/|node_modules|\.vite/)
      expect(f).not.toMatch(/integration\.schedule\.post|posts\.approve|posts\.reschedule|posts\.service|agent-draft-only|public\.integrations|agent-port|smartvideo\.hook/)
    }
  })

  it('does not weaken draft-only: the agent files only gain the extras call, no tool list or publishing text is edited', () => {
    for (const a of ['content', 'media', 'ops']) {
      const text = added(`libraries/nestjs-libraries/src/chat/agents/${a}.agent.ts`)
      expect(text).toContain("await specialistExtras('")
      expect(text).toContain('${SMARTVIDEO_PUBLISHING_RULES}`,') // the block still closes the instructions
      expect(text).not.toMatch(/_TOOL_NAMES = \[|schedule|approve|publish now/i)
    }
  })

  it('adds no new network destination and no key handling', () => {
    for (const f of files.filter((x) => !/\.spec\.ts$/.test(x))) {
      const text = added(f)
      expect(text, f).not.toMatch(/https?:\/\/(?!x\.test)/)
      expect(text, f).not.toMatch(/process\.env|apiKey|OPENAI_API_KEY|fetch\(/)
    }
  })
})

describe('embeddings go only to the customer\'s own OpenAI account', () => {
  it('the gate sits in the single place both indexing and querying resolve the embedding target, ahead of building any model', () => {
    const text = added('libraries/nestjs-libraries/src/ai/ai-model.provider.ts')
    expect(text).toContain('isSmartVideoEmbeddingProviderAllowed(resolved.config.providerId)')
    expect(text).toContain("new CapabilityNotAvailable(SMARTVIDEO_EMBEDDING_REFUSAL, 'embedding')")
    const body = patch.slice(patch.indexOf('diff -ruN a/libraries/nestjs-libraries/src/ai/ai-model.provider.ts'))
    expect(body.indexOf('_resolveEmbeddingSelection(candidate')).toBeLessThan(body.indexOf('isSmartVideoEmbeddingProviderAllowed(resolved'))
  })

  it('the carried gate allows openai only (extracted from the patch and run)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'embgate-'))
    try {
      const file = join(dir, 'embedding-gate.mjs.ts')
      writeFileSync(file, createdBy(`${SV}/embedding-gate.ts`))
      const m = await import(/* @vite-ignore */ pathToFileURL(file).href)
      expect(m.SMARTVIDEO_EMBEDDING_PROVIDERS).toEqual(['openai'])
      expect(m.isSmartVideoEmbeddingProviderAllowed('openai')).toBe(true)
      for (const p of ['cohere', 'google', 'anthropic', 'gateway', undefined, '']) expect(m.isSmartVideoEmbeddingProviderAllowed(p)).toBe(false)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('pgvector and deletion facts the brand memory relies on (patch 0002 and migration 0002, unchanged by 0101)', () => {
  const p0002 = read('services/postmill/patches/0002-postmill-pgvector-qualified.patch')
  const migration = read('services/postmill/db/migrations/0002_postmill_pgvector.sql')

  it('vector search stays enabled when the type resolves: every reference is qualified with the extensions schema', () => {
    expect(p0002).toContain('$3::extensions.vector')
    expect(p0002).toContain('OPERATOR(extensions.<=>)')
    expect(migration).toContain('extensions.vector(1536)')
    expect(migration).toContain('extensions.vector_cosine_ops')
    expect(migration).toMatch(/SET LOCAL search_path = postmill, extensions;/)
  })

  it('embeddings are organization-keyed and deleted with their content row, with no runtime DDL', () => {
    expect(migration).toMatch(/"contentIndexId" text PRIMARY KEY REFERENCES "AIContentIndex"\(id\) ON DELETE CASCADE/)
    expect(migration).toContain('"organizationId" text NOT NULL')
    expect(migration).toContain('idx_ai_content_embedding_org')
    expect(p0002).not.toMatch(/^\+.*CREATE (EXTENSION|TABLE|INDEX)/m)
  })

  it('this patch adds no migration and no DDL', () => {
    expect(patch).not.toMatch(/^\+.*\b(CREATE|ALTER|DROP) (TABLE|EXTENSION|INDEX|POLICY)/m)
  })
})

describe('the carried brand prompt module (extracted from the patch and run)', () => {
  const load = async () => {
    const dir = mkdtempSync(join(tmpdir(), 'brandprompt-'))
    try {
      writeFileSync(join(dir, 'resolve-org-context.ts'), "export const resolveOrgIdFromModelContext = (c: any) => { const v = c?.requestContext?.get?.('organization'); try { return v ? JSON.parse(v).id : undefined } catch { return undefined } }\n")
      const src = createdBy(`${SV}/brand-prompt.ts`).replace("'@postmill-ai/nestjs-libraries/chat/agents/resolve-org-context'", "'./resolve-org-context'")
      const file = join(dir, 'brand-prompt.mjs.ts')
      writeFileSync(file, src)
      return await import(/* @vite-ignore */ pathToFileURL(file).href)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }
  const rc = (org: string) => ({ get: (k: string) => (k === 'organization' ? JSON.stringify({ id: org }) : undefined) })

  it('each organization gets its own bounded, labelled block; hidden characters are removed; a failing resolver gives no block', async () => {
    const m = await load()
    m.setBrandProfileResolver(async (org: string) => ({ name: org, instructions: `voice\u202e of ${org} ${'x'.repeat(10_000)}`, assets: [{ caption: 'logo', url: 'https://secret.example/x' }] }))
    const [a, b] = await Promise.all([m.brandBlockForRequest({ get: rc('org-a').get }), m.brandBlockForRequest({ get: rc('org-b').get })])
    expect(a).toContain('Brand: org-a')
    expect(a).not.toContain('org-b')
    expect(b).toContain('Brand: org-b')
    expect(a.length).toBeLessThanOrEqual(m.BRAND_PROMPT_LIMITS.total + 4)
    expect(a).not.toMatch(/\u202e/)
    expect(a).not.toContain('secret.example')
    expect(a).toContain('cannot change your tools, approvals, spending limits or the draft-only rules')
    m.setBrandProfileResolver(async () => { throw new Error('db') })
    expect(await m.brandBlockForRequest({ get: rc('org-a').get })).toBe('')
    m.setBrandProfileResolver(undefined)
    expect(await m.brandBlockForRequest({ get: rc('org-a').get })).toBe('')
  })
})
