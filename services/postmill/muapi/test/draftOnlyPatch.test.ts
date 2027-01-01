// PORT-FIX-04 part B, patch 0091: every automated content-creation path (agent tools, MCP, public API, CLI, autopost) stores a DRAFT only.
// Pins what the patch may touch, that it adds no migration, and runs the pure clamp module carried inside the patch (so a drift in the
// carried text fails here even though the Nest specs inside the patch need the patched tree's dependencies).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0091-smartvideo-agent-draft-only.patch')
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)\t/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo'

const createdBy = (path: string): string => {
  const at = patch.indexOf(`\n+++ b/${path}\t`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
/** The added lines of one file's hunks (new files and edits alike). */
const added = (path: string): string => {
  const start = patch.indexOf(`diff -ruN a/${path} b/${path}\n`)
  if (start < 0) throw new Error(`the patch does not touch ${path}`)
  const next = patch.indexOf('\ndiff -ruN ', start + 1)
  return patch.slice(start, next < 0 ? undefined : next).split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')
}

describe('patch 0091: drafts only for automated paths', () => {
  it('sorts after 0080 and before any later patch name', () => {
    const names = ['0080-smartvideo-published-import.patch', '0091-smartvideo-agent-draft-only.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('touches exactly the reviewed files, none of them a migration, a schema or vendor/postmill itself', () => {
    expect([...files].sort()).toEqual([
      'apps/backend/src/api/routes/billing-cap-access.spec.ts', // PORT-FIX-10: the public status route now refuses `schedule` with 403 draft_only
      'apps/backend/src/public-api/routes/v1/public.integrations.controller.ts',
      'apps/backend/src/public-api/routes/v1/public.integrations.posts.spec.ts',
      'libraries/nestjs-libraries/src/chat/tools/__tests__/integration.schedule.post.spec.ts',
      'libraries/nestjs-libraries/src/chat/tools/__tests__/tool-test.harness.ts',
      'libraries/nestjs-libraries/src/chat/tools/integration.schedule.post.ts',
      'libraries/nestjs-libraries/src/chat/tools/posts.approve.tool.spec.ts',
      'libraries/nestjs-libraries/src/chat/tools/posts.approve.tool.ts',
      'libraries/nestjs-libraries/src/chat/tools/posts.reschedule.tool.spec.ts',
      'libraries/nestjs-libraries/src/chat/tools/posts.reschedule.tool.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/posts.service.draft-only.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts',
      `${SV}/agent-draft-only.paths.spec.ts`,
      `${SV}/agent-draft-only.spec.ts`,
      `${SV}/agent-draft-only.ts`,
    ].sort())
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\//)
      expect(f).not.toMatch(/node_modules|\.vite/)
    }
  })

  it('clamps at the service for every automated creation method, before the body is mapped', () => {
    const svc = added('libraries/nestjs-libraries/src/database/prisma/posts/posts.service.ts')
    expect(svc).toContain('body = this._clampAutomatedCreate(body, creationMethod);')
    expect(svc).toContain('rawBody = this._clampAutomatedCreate(rawBody, creationMethod);')
    expect(svc).toContain('isAgentCreationMethod(creationMethod)')
    expect(svc).toContain("code: err.code")
  })

  it('the agent tool stores type draft with the AI tag, refuses now, and never forwards the model\'s type', () => {
    const tool = added('libraries/nestjs-libraries/src/chat/tools/integration.schedule.post.ts')
    expect(tool).toContain("type: 'draft',")
    expect(tool).toContain('tags: [{ ...AI_DRAFT_TAG }]')
    expect(tool).toContain('normalizeAgentSchedulePostArgs')
    expect(tool).toContain('"now" is refused')
    expect(tool).not.toMatch(/type: post\.type/)
  })

  it('approveDraft needs a server-recorded confirmation and reschedule moves the date only', () => {
    expect(added('libraries/nestjs-libraries/src/chat/tools/posts.approve.tool.ts')).toContain("requireHumanConfirmation(toolContext, 'approveDraft')")
    expect(added('libraries/nestjs-libraries/src/chat/tools/posts.reschedule.tool.ts')).toContain("'update'")
  })

  it('the public API refuses a status change to schedule', () => {
    expect(added('apps/backend/src/public-api/routes/v1/public.integrations.controller.ts')).toContain("code: 'draft_only'")
  })

  it('adds no publish, workflow, native-approval or network call anywhere', () => {
    const code = files.filter((f) => !f.endsWith('.spec.ts') && !f.endsWith('harness.ts')).map(added).join('\n')
    expect(code).not.toMatch(/startWorkflow|startRepeatWorkflow|fetch\(|axios|verifyAndConsume|Ed25519|publish\/now|inngest/i)
  })

  describe('the carried clamp module (extracted from the patch and run)', () => {
    const load = async () => {
      const dir = mkdtempSync(join(tmpdir(), 'draftonly-'))
      try {
        const file = join(dir, 'agent-draft-only.mjs.ts')
        writeFileSync(file, createdBy(`${SV}/agent-draft-only.ts`))
        return await import(/* @vite-ignore */ pathToFileURL(file).href)
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }

    it('clamps schedule to draft, refuses now and queue, drops repeat, tags the draft', async () => {
      const m = await load()
      expect(m.AGENT_CREATION_METHODS).toEqual(['MCP', 'API', 'CLI', 'AUTOPOST'])
      for (const method of m.AGENT_CREATION_METHODS) {
        const r = m.clampAgentCreateBody({ type: 'schedule', date: '2030-01-01T00:00:00Z', inter: 3, tags: [], posts: [] }, method)
        expect(r.body.type).toBe('draft')
        expect('inter' in r.body).toBe(false)
        for (const bad of ['now', 'queue', 'QUEUE', undefined]) expect(() => m.clampAgentCreateBody({ type: bad }, method)).toThrow(/drafts only/)
      }
      expect(m.clampAgentCreateBody({ type: 'draft', tags: [] }, 'MCP').body.tags).toEqual([{ value: 'ai-draft', label: 'AI draft' }])
    })

    it('human confirmation needs a server record for exactly that tool', async () => {
      const m = await load()
      expect(() => m.requireHumanConfirmation({}, 'approveDraft')).toThrow(/needs a person/)
      expect(() => m.requireHumanConfirmation({ confirmedAction: { toolId: 'deletePost', confirmationId: 'x' } }, 'approveDraft')).toThrow()
      expect(() => m.requireHumanConfirmation({ confirmedAction: { toolId: 'approveDraft', confirmationId: 'x' } }, 'approveDraft')).not.toThrow()
    })

    it('is carried with no imports, so it cannot reach a service', () => {
      expect(createdBy(`${SV}/agent-draft-only.ts`)).not.toMatch(/^\s*import\s/m)
    })
  })
})
