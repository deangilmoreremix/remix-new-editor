/**
 * TEST-ONLY helpers. The fake MuAPI transport lives here and is injected by tests; nothing under src/ imports this file.
 */
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { CallOptions, MuapiTransport } from '../src/transport'
import type { GenerationPlan } from '../src/planner'
import type { SpendAuthorization } from '../src/spend'
import type { Clock } from '../src/store'

export const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO_ROOT = resolve(HERE, '../../../..')

export class FakeClock implements Clock {
  constructor(public t = Date.parse('2026-12-16T12:00:00.000Z')) {}
  now() {
    return this.t
  }
  advance(ms: number) {
    this.t += ms
  }
}

export interface SubmitCall {
  endpoint: string
  payload: Record<string, unknown>
  purpose?: CallOptions['purpose']
}

/** Scriptable stand-in for MuAPI. Records every call. */
export class FakeTransport implements MuapiTransport {
  name = 'fake'
  supportsRemoteCancel = false
  submitCalls: SubmitCall[] = []
  resultCalls: string[] = []
  jsonCalls: string[] = []
  cancelCalls: string[] = []
  private n = 0
  submitImpl: (call: SubmitCall, n: number) => unknown | Promise<unknown> = (_c, n) => ({ request_id: `req_${n}`, status: 'processing' })
  resultImpl: (requestId: string) => unknown | Promise<unknown> = () => ({ status: 'processing' })
  jsonImpl: (path: string) => unknown | Promise<unknown> = () => ({ accounts: [] })
  cancel?: (requestId: string) => Promise<void>

  async submit(endpoint: string, payload: Record<string, unknown>, opts?: CallOptions) {
    const call = { endpoint, payload, purpose: opts?.purpose }
    this.submitCalls.push(call)
    return this.submitImpl(call, ++this.n)
  }
  async getResult(requestId: string) {
    this.resultCalls.push(requestId)
    return this.resultImpl(requestId)
  }
  async getJson(path: string) {
    this.jsonCalls.push(path)
    return this.jsonImpl(path)
  }
  get totalCalls() {
    return this.submitCalls.length + this.resultCalls.length + this.jsonCalls.length + this.cancelCalls.length
  }
}

export const completed = (urls: string[]) => ({ status: 'completed', outputs: urls })

export function authFor(plan: GenerationPlan, clock: Clock, over: Partial<SpendAuthorization> = {}): SpendAuthorization {
  return {
    maxSpendUsd: 10,
    maxJobs: 10,
    approvedBy: 'user_alice',
    approvedAt: new Date(clock.now() - 1000).toISOString(),
    expiresAt: new Date(clock.now() + 3_600_000).toISOString(),
    planHash: plan.planHash,
    acceptUnpriced: true,
    ...over,
  }
}

export const noSleep = async () => undefined

/** Models used across tests (all declared by both catalogs; see capabilities tests). */
export const MODELS = {
  t2vEnum: 'gemini-omni-text-to-video', // durations 4,6,8,10; unpriced
  i2vPriced: 'veo3.1-lite-image-to-video', // price 0.3; duration enum [8]
  i2vPriced2: 'wan2.7-image-to-video', // price 0.1; duration 2..15
  t2i: 'bytedance-seedream-v3', // unpriced
  i2i: 'bytedance-seedream-5.0-pro-edit',
  fixedRes: 'happy-horse-1-image-to-video-1080p',
} as const

export const IMG = 'https://cdn.example.com/a.png'

/** The host's real publish orchestrator + payload builder, if this repo has them (path differs per repo). */
export function hostPublishModules(): { orchestrator: string; payloads: string } | null {
  const candidates = [
    'src/shared/api', // OpenHiggsBolt
    'src/features/personalization/shared/api', // remix
  ]
  for (const c of candidates) {
    const orchestrator = join(REPO_ROOT, c, 'publishOrchestrator.ts')
    const payloads = join(REPO_ROOT, c, 'socialPayloads.ts')
    if (existsSync(orchestrator) && existsSync(payloads)) return { orchestrator, payloads }
  }
  return null
}
export const importFile = (p: string) => import(/* @vite-ignore */ p)
