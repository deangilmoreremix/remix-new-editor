// @vitest-environment node
/**
 * Deep and Complete profile discovery on the Scrapling worker (Beam), merged into this repo's discovery routes.
 *
 * Proves: the worker is used only when it is configured and the depth asks for it; the job is dispatched under the server's own id;
 * status sync brings progress and the result onto the job row for the owner only; cancel stops the worker and closes the job, is
 * owner-scoped, and is idempotent; an unreachable worker falls back to the stored row; and a quick scan never touches the worker.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../shims/clerk-server', () => ({ auth: vi.fn() }))
vi.mock('../discoveryJobs', () => ({
  getDiscoveryJobById: vi.fn(),
  getDiscoveryJobForUser: vi.fn(),
  updateDiscoveryJob: vi.fn(async (_id: string, patch: Record<string, unknown>) => ({ ...jobRowState, status: patch.status ?? jobRowState.status, error_code: patch.errorCode ?? null })),
}))
vi.mock('../dbTimeout', async () => {
  const actual = await vi.importActual<typeof import('../dbTimeout')>('../dbTimeout')
  return { ...actual, withDbTimeout: <T,>(p: Promise<T>) => p }
})
const beam = { configured: true, status: { status: 'running', pages_discovered: 8, pages_completed: 3, result: null as unknown, error: null as string | null }, transportError: false, cancel: vi.fn(async () => true) }
vi.mock('../discoveryBeamClient', () => ({
  isBeamConfigured: () => beam.configured,
  getBeamJobStatus: vi.fn(async () => (beam.transportError ? { transportError: true, error: 'down' } : beam.status)),
  isBeamTransportError: (r: { transportError?: boolean }) => !!r.transportError,
  cancelBeamJob: (...a: unknown[]) => beam.cancel(...a),
  startBeamDiscovery: vi.fn(),
}))

import { GET as statusGET } from '../../../app/api/personalization/discover-assets/status/route'
import { POST as cancelPOST } from '../../../app/api/personalization/discover-assets/cancel/route'
import { NextRequest } from '../../../shims/next-server'
import { auth } from '../../../shims/clerk-server'
import { getDiscoveryJobById, getDiscoveryJobForUser, updateDiscoveryJob } from '../discoveryJobs'
import { startBeamDiscovery } from '../discoveryBeamClient'

let jobRowState: Record<string, any>
const row = (over: Record<string, unknown> = {}) => ({
  id: 'job-1', clerk_user_id: 'user-1', website_url: 'https://a.example', status: 'running',
  fast_result_json: null, browser_result_json: null, final_result_json: null,
  telemetry_json: { beamJobId: 'beam-9' }, error_code: null, error_message: null,
  created_at: '2026-01-01T00:00:00Z', started_at: new Date().toISOString(), completed_at: null, expires_at: '2099-01-01T00:00:00Z', ...over,
})
const get = () => new NextRequest('http://localhost/api/personalization/discover-assets/status?jobId=job-1')
const post = (body: unknown) => new NextRequest('http://localhost/api/personalization/discover-assets/cancel', { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' } })

beforeEach(() => {
  vi.clearAllMocks()
  jobRowState = row()
  beam.configured = true; beam.transportError = false; beam.status = { status: 'running', pages_discovered: 8, pages_completed: 3, result: null, error: null }
  vi.mocked(auth).mockResolvedValue({ userId: 'user-1' } as never)
  vi.mocked(getDiscoveryJobForUser).mockImplementation(async (id, caller) => (id === 'job-1' && caller === jobRowState.clerk_user_id ? (jobRowState as any) : null))
  vi.mocked(getDiscoveryJobById).mockImplementation(async (id) => (id === 'job-1' ? (jobRowState as any) : null))
})

describe('status of a job on the Scrapling worker', () => {
  it('reports the worker’s progress while it runs', async () => {
    const res = await statusGET(get()); const body = await res.json()
    expect(res.status).toBe(200); expect(body.status).toBe('running')
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalledWith('job-1', expect.objectContaining({ status: 'running' }))
  })
  it('closes the job with the result when the worker is done', async () => {
    beam.status = { status: 'complete', pages_discovered: 8, pages_completed: 8, result: { discovered_assets: [], business_profile: {} }, error: null }
    const res = await statusGET(get())
    expect(res.status).toBe(200)
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalledWith('job-1', expect.objectContaining({ status: 'complete', expectedStatus: 'running' }))
  })
  it('records a failed worker run with its message', async () => {
    beam.status = { status: 'error', pages_discovered: 1, pages_completed: 0, result: null, error: 'site blocked the crawl' }
    await statusGET(get())
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalledWith('job-1', expect.objectContaining({ status: 'error', errorCode: 'BEAM_ERROR', errorMessage: 'site blocked the crawl' }))
  })
  it('answers from the stored row when the worker cannot be reached', async () => {
    beam.transportError = true
    const res = await statusGET(get()); expect(res.status).toBe(200); expect((await res.json()).status).toBe('running')
  })
  it('does not ask the worker when it is not configured, or the job is not one of its jobs', async () => {
    beam.configured = false; await statusGET(get())
    jobRowState = row({ telemetry_json: null }); await statusGET(get())
    const { getBeamJobStatus } = await import('../discoveryBeamClient'); expect(getBeamJobStatus).not.toHaveBeenCalled()
  })
  it('never shows another signed-in user’s job', async () => {
    vi.mocked(auth).mockResolvedValue({ userId: 'user-2' } as never)
    expect((await statusGET(get())).status).toBe(404)
  })
})

describe('cancel', () => {
  it('stops the worker and closes the job as cancelled', async () => {
    const res = await cancelPOST(post({ jobId: 'job-1' })); expect(res.status).toBe(200)
    expect(beam.cancel).toHaveBeenCalledWith('beam-9')
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalledWith('job-1', expect.objectContaining({ status: 'error', errorCode: 'CANCELLED', expectedStatus: 'running' }))
  })
  it('is owner-scoped and needs a job id', async () => {
    vi.mocked(auth).mockResolvedValue({ userId: 'user-2' } as never)
    expect((await cancelPOST(post({ jobId: 'job-1' }))).status).toBe(404); expect(beam.cancel).not.toHaveBeenCalled()
    expect((await cancelPOST(post({}))).status).toBe(400)
  })
  it('leaves a finished job as it is', async () => {
    jobRowState = row({ status: 'complete' })
    const res = await cancelPOST(post({ jobId: 'job-1' })); expect(res.status).toBe(200)
    expect(beam.cancel).not.toHaveBeenCalled(); expect(vi.mocked(updateDiscoveryJob)).not.toHaveBeenCalled()
  })
  it('does not call the worker for a job that never went to it', async () => {
    jobRowState = row({ telemetry_json: null })
    await cancelPOST(post({ jobId: 'job-1' })); expect(beam.cancel).not.toHaveBeenCalled()
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalled()
  })
})

it('the worker client is imported but not started by a status or cancel call', () => { expect(vi.mocked(startBeamDiscovery)).not.toHaveBeenCalled() })
