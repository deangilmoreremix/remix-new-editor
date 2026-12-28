// PORT-FIX-05 part A, patch 0100: the original Postmill AI agents run on the CUSTOMER's own OpenAI key only.
// Pins what the patch may touch (no migration, no schema, no vendor edit), that no deployment key is read, that every human-confirmation patch
// is untouched, and runs the two pure modules carried inside the patch (so drift fails here even though the Nest specs inside the patch need
// the patched tree's dependencies).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..')
const read = (p: string) => readFileSync(join(repo, p), 'utf8')
const patch = read('services/postmill/patches/0100-smartvideo-customer-ai-key.patch')
const files = [...patch.matchAll(/^\+\+\+ b\/(\S+)$/gm)].map((m) => m[1])
const SV = 'libraries/nestjs-libraries/src/smartvideo/ai'

const createdBy = (path: string): string => {
  const at = patch.indexOf(`\n+++ b/${path}\n`)
  if (at < 0) throw new Error(`the patch does not create ${path}`)
  const rest = patch.slice(patch.indexOf('\n', at + 1) + 1)
  const hunk = /^@@ -0,0 \+1,(\d+) @@\n/.exec(rest)
  if (!hunk) throw new Error(`${path} is not a new file in the patch`)
  return rest.slice(hunk[0].length).split('\n').slice(0, Number(hunk[1])).map((l) => l.slice(1)).join('\n') + '\n'
}
const addedLines = patch.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).map((l) => l.slice(1)).join('\n')

describe('patch 0100: customer-owned OpenAI key for the original Postmill agents', () => {
  it('sorts after 0091 and before 0101', () => {
    const names = ['0091-smartvideo-agent-draft-only.patch', '0100-smartvideo-customer-ai-key.patch', '0101-smartvideo-brand-memory-and-agent-tools.patch']
    expect([...names].sort()).toEqual(names)
  })

  it('touches exactly the reviewed files, none of them a migration, a schema or vendor/postmill itself', () => {
    expect([...files].sort()).toEqual([
      'apps/backend/src/api/routes/copilot.controller.ts',
      'apps/frontend/src/components/agents/agent.chat.tsx',
      'apps/frontend/src/components/settings/shared/kit/descriptors/ai.descriptor.spec.ts',
      'apps/frontend/src/components/settings/shared/kit/descriptors/ai.descriptor.ts',
      'libraries/nestjs-libraries/src/ai/ai-model.provider.ts',
      'libraries/nestjs-libraries/src/ai/defaults/ai-defaults.service.ts',
      'libraries/nestjs-libraries/src/chat/load.tools.service.ts',
      'libraries/nestjs-libraries/src/chat/mastra.service.fail-closed.spec.ts',
      'libraries/nestjs-libraries/src/chat/mastra.service.ts',
      'libraries/nestjs-libraries/src/database/prisma/ai-settings/org-ai-settings.customer-key.spec.ts',
      'libraries/nestjs-libraries/src/database/prisma/ai-settings/org-ai-settings.service.ts',
      `${SV}/agent-limits.spec.ts`,
      `${SV}/agent-limits.ts`,
      `${SV}/customer-ai-key.spec.ts`,
      `${SV}/customer-ai-key.ts`,
    ].sort())
    for (const f of files) {
      expect(f).not.toMatch(/migration|schema\.prisma|^vendor\//)
      expect(f).not.toMatch(/node_modules|\.vite/)
    }
  })

  it('never reads a deployment AI key and adds no background AI job', () => {
    expect(addedLines).not.toMatch(/process\.env\.(OPENAI|ANTHROPIC|GEMINI|GOOGLE|AZURE)[A-Z_]*KEY/)
    expect(addedLines).not.toMatch(/inngest\.|setInterval|createFunction|@Cron/i)
  })

  it('leaves the human-confirmation and draft-only gates alone', () => {
    for (const f of files) expect(f).not.toMatch(/comms-confirmation|agent-draft-only\.ts$|nativeApproval|posts\.approve|requireHumanConfirmation/)
    expect(addedLines).not.toMatch(/confirmedAction|requireHumanConfirmation|CommsConfirmationGate\)/)
  })

  it('the settings route and the agent routes refuse honestly', () => {
    expect(addedLines).toMatch(/ai_key_missing/)
    expect(addedLines).toMatch(/Add your OpenAI key in Settings > AI\./)
    expect(addedLines).toMatch(/SERVICE_UNAVAILABLE/)
    expect(addedLines).toMatch(/TOO_MANY_REQUESTS/)
    expect(addedLines).toMatch(/enforceAgentRate\(organization\.id, user\.id\)/)
  })

  describe('the carried pure modules', () => {
    const load = async () => {
      const dir = mkdtempSync(join(tmpdir(), 'custkey-'))
      try {
        writeFileSync(join(dir, 'customer-ai-key.ts'), createdBy(`${SV}/customer-ai-key.ts`))
        writeFileSync(join(dir, 'agent-limits.ts'), createdBy(`${SV}/agent-limits.ts`))
        const key = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'customer-ai-key.ts')).href)
        const limits = await import(/* @vite-ignore */ pathToFileURL(join(dir, 'agent-limits.ts')).href)
        return { key, limits }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }

    it('lists OpenAI only and refuses a Base URL on the customer key', async () => {
      const { key } = await load()
      const env = { SMARTVIDEO_AI_PROVIDERS: 'openai' }
      expect(key.allowedAiProviders(env)).toEqual(['openai'])
      expect(key.isAiProviderAllowed('anthropic', env)).toBe(false)
      expect(() => key.assertCustomerKeyCredentials('openai', { apiKey: 'sk', baseURL: 'https://x.example' }, env)).toThrow(/not accepted/)
      expect(() => key.assertCustomerKeyCredentials('openai', { apiKey: 'sk' }, env)).not.toThrow()
      expect(key.allowedAiProviders({})).toBeNull()
      expect(key.isAiProviderAllowed('openai', { SMARTVIDEO_AI_PROVIDERS: '' })).toBe(false)
    })

    it('fails closed without SMARTVIDEO_MASTRA_SCHEMA, and the honest missing-key text is exact', async () => {
      const { key } = await load()
      expect(key.AI_MISSING_KEY_MESSAGE).toBe('Add your OpenAI key in Settings > AI.')
      expect(() => key.assertAgentRuntimeEnv({ SMARTVIDEO_AI_PROVIDERS: 'openai', SMARTVIDEO_SSO: '1' })).toThrow(/SMARTVIDEO_MASTRA_SCHEMA is not set/)
      expect(() => key.assertAgentRuntimeEnv({ SMARTVIDEO_AI_PROVIDERS: 'openai', SMARTVIDEO_SSO: '1', SMARTVIDEO_MASTRA_SCHEMA: 'postmill' })).not.toThrow()
      expect(key.agentRuntimeEnvProblems({})).toEqual([])
    })

    it('bounds a run: rate, steps, tokens, timeout', async () => {
      const { limits } = await load()
      const env = { SMARTVIDEO_AI_PROVIDERS: 'openai', SMARTVIDEO_AGENT_RATE_PER_USER_MIN: '2' }
      expect(limits.agentLimits(env)).toMatchObject({ perUserPerMinute: 2, maxSteps: 10, maxOutputTokens: 4096, timeoutMs: 120000 })
      expect(limits.agentRunDefaults(env)).toEqual({ maxSteps: 10, modelSettings: { maxOutputTokens: 4096 } })
      const lim = new limits.AgentRateLimiter(() => 1)
      limits.enforceAgentRate('o', 'u', env, lim)
      limits.enforceAgentRate('o', 'u', env, lim)
      expect(() => limits.enforceAgentRate('o', 'u', env, lim)).toThrow(/Too many assistant requests/)
    })

    it('are carried with no imports beyond each other, so they cannot reach a service', async () => {
      expect(createdBy(`${SV}/customer-ai-key.ts`)).not.toMatch(/^\s*import\s/m)
      expect([...createdBy(`${SV}/agent-limits.ts`).matchAll(/^\s*import\s.*$/gm)].map((m) => m[0].trim())).toEqual(["import { customerKeyMode } from './customer-ai-key';"])
    })
  })
})
