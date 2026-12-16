/** TEST-ONLY fakes for the publish side. */
import { createPublishNowApproval } from '../src/publish/approval'
import type { EngineInput, EngineOutcome, PublishEngine } from '../src/publish/engine'
import type { PublishApproval, PublishContent } from '../src/publish/types'
import type { Clock } from '../src/store'

export const VIDEO = 'https://cdn.example.com/v.mp4'

export function content(over: Partial<PublishContent> = {}): PublishContent {
  return {
    tenantId: 'tenant-a',
    postId: 'post-1',
    asset: { type: 'video', url: VIDEO },
    copy: { master: 'Hello world', platforms: { youtube: { title: 'My title' } }, title: 'My title' },
    destinations: [{ id: 'd1', platform: 'youtube', accountId: '101', enabled: true }],
    ...over,
  }
}

export const humanApproval = (c: PublishContent, clock: Clock, over: Partial<PublishApproval> = {}): PublishApproval => ({
  ...createPublishNowApproval(c, { approvedBy: 'user_alice', nowMs: clock.now() }),
  ...over,
})

export interface FakeEngine {
  engine: PublishEngine
  publishCalls: EngineInput[]
  validateCalls: number
  /** What the next publish() does, per `${platform}:${accountId}`; default = published. */
  script: Map<string, (input: EngineInput, n: number) => EngineOutcome | Promise<EngineOutcome>>
  validationErrors: Map<string, string[]>
}

export function fakeEngine(): FakeEngine {
  const f: FakeEngine = {
    publishCalls: [],
    validateCalls: 0,
    script: new Map(),
    validationErrors: new Map(),
    engine: {
      validate(input) {
        f.validateCalls++
        return { errors: f.validationErrors.get(`${input.destination.platform}:${input.destination.accountId}`) ?? [], warnings: [] }
      },
      async publish(input) {
        f.publishCalls.push(input)
        const k = `${input.destination.platform}:${input.destination.accountId}`
        const step = f.script.get(k)
        const n = f.publishCalls.filter((c) => `${c.destination.platform}:${c.destination.accountId}` === k).length
        if (step) return step(input, n)
        input.onSubmitted?.(`req_${k}_${n}`)
        return { kind: 'published', requestId: `req_${k}_${n}`, url: `https://${input.destination.platform}.example/p/${n}`, externalId: `ext_${k}` }
      },
    },
  }
  return f
}
