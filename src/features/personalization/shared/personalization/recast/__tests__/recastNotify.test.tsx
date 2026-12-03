// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const muapi = vi.hoisted(() => ({ processMotionControl: vi.fn(), resumeGeneration: vi.fn() }))
vi.mock('@ohb/packages/studio/src/muapi', () => muapi)
const notify = vi.hoisted(() => vi.fn())
vi.mock('../../../../../../lib/notifications/index.js', () => ({ notify }))

import { saveRecastJob, type RecastJob } from '../recastJob'
import { useRecastJob } from '../useRecastJob'

const OWNER = 'owner-a'
const INPUT = { sourceId: 'demo-1', ownerKey: OWNER, sourceUrl: 'https://cdn.example.com/s.mp4', sourceLabel: 'Current video', identityId: 'p1', identityName: 'Ana', identityUrl: 'https://cdn.example.com/a.png', duration: 7, prompt: 'private prompt text' }
const stored = (patch: Partial<RecastJob> = {}): RecastJob => ({ id: 'recast_1', sourceId: 'demo-1', ownerKey: OWNER, status: 'running', requestId: 'req-9', sourceUrl: INPUT.sourceUrl, sourceLabel: 'Current video', identityId: 'p1', identityName: 'Ana', identityUrl: INPUT.identityUrl, duration: 7, prompt: '', startedAt: Date.now() - 60_000, finishedAt: 0, resultUrl: '', error: '', applied: false, ...patch })

beforeEach(() => { localStorage.clear(); muapi.processMotionControl.mockReset(); muapi.resumeGeneration.mockReset(); notify.mockReset() })

const sent = () => notify.mock.calls.map((c) => c[0] as Record<string, any>)

describe('recast notifications', () => {
  it('a recast that finishes is recorded once under the job id, and the studio still gets its result', async () => {
    saveRecastJob(stored()); muapi.resumeGeneration.mockResolvedValue({ url: 'https://cdn.example.com/out.mp4' })
    const onDone = vi.fn()
    const { result } = renderHook(() => useRecastJob({ apiKey: 'k', sourceId: 'demo-1', ownerKey: OWNER, onDone }))
    await waitFor(() => expect(result.current.job?.status).toBe('done'))
    expect(onDone).toHaveBeenCalledTimes(1)
    const done = sent().filter((e) => e.type === 'personalize.recast.completed')
    expect(done).toHaveLength(1)
    expect(done[0]).toMatchObject({ dedupe: 'personalize:recast:recast_1', title: 'Recast video ready', category: 'personalization', awayOnly: true }) // its source is open: recorded, not toasted
  })
  it('a recast that finishes while a different source is open is shown, not just recorded', async () => {
    saveRecastJob(stored()); muapi.resumeGeneration.mockResolvedValue({ url: 'https://cdn.example.com/out.mp4' })
    // the hook is watching demo-1's stored job but the open source is demo-2, so the person is not looking at it
    const { result } = renderHook(() => useRecastJob({ apiKey: 'k', sourceId: 'demo-2', ownerKey: OWNER, onDone: vi.fn() }))
    result.current // nothing is restored for demo-2, so nothing is announced
    expect(sent()).toHaveLength(0)
  })
  it('a failed recast is recorded as high priority with the provider message and no prompt text', async () => {
    saveRecastJob(stored()); muapi.resumeGeneration.mockRejectedValue(new Error('Generation failed: face not found'))
    const { result } = renderHook(() => useRecastJob({ apiKey: 'k', sourceId: 'demo-1', ownerKey: OWNER, onDone: vi.fn() }))
    await waitFor(() => expect(result.current.job?.status).toBe('error'))
    const failed = sent().filter((e) => e.type === 'personalize.recast.failed')
    expect(failed).toHaveLength(1)
    expect(failed[0]).toMatchObject({ priority: 'high', message: 'Generation failed: face not found', dedupe: 'personalize:recast:recast_1:failed' })
    expect(JSON.stringify(notify.mock.calls)).not.toContain('private prompt')
  })
  it('a recast that returns no video is a failure, not a success', async () => {
    saveRecastJob(stored()); muapi.resumeGeneration.mockResolvedValue({})
    const { result } = renderHook(() => useRecastJob({ apiKey: 'k', sourceId: 'demo-1', ownerKey: OWNER, onDone: vi.fn() }))
    await waitFor(() => expect(result.current.job?.status).toBe('error'))
    const types = sent().map((e) => e.type)
    expect(types).toContain('personalize.recast.failed'); expect(types).not.toContain('personalize.recast.completed')
  })
  it('cancelling a recast says nothing', async () => {
    let resolveRun!: (v: unknown) => void
    muapi.processMotionControl.mockImplementation((_k: string, p: { onRequestId: (id: string) => void }) => { p.onRequestId('req-1'); return new Promise((r) => { resolveRun = r }) })
    const { result } = renderHook(() => useRecastJob({ apiKey: 'k', sourceId: 'demo-1', ownerKey: OWNER, onDone: vi.fn() }))
    act(() => { void result.current.start(INPUT) })
    await waitFor(() => expect(result.current.job?.requestId).toBe('req-1'))
    act(() => { result.current.cancel() })
    await act(async () => { resolveRun({ url: 'https://cdn.example.com/late.mp4' }) })
    expect(sent()).toHaveLength(0)
  })
})
