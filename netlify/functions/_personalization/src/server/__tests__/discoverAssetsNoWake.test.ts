// @vitest-environment node
/**
 * The Scrapling worker scales to zero. A job that already finished is answered from its saved row, so reading it again (a reopened profile, a second
 * tab, the Outreach card) never wakes the worker. Only a job that is still queued or running asks the worker for progress.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../shims/clerk-server', () => ({ auth: vi.fn(async () => ({ userId: 'user-1' })) }))
let job: Record<string, unknown>
vi.mock('../discoveryJobAccess', () => ({ loadJobForCaller: vi.fn(async () => job) }))
vi.mock('../discoveryJobs', () => ({ createDiscoveryJob: vi.fn(), updateDiscoveryJob: vi.fn(async () => job), getDiscoveryJobForUser: vi.fn(async () => job), getDiscoveryJobById: vi.fn(async () => job) }))
const getBeamJobStatus = vi.fn(async () => ({ job_id: 'beam-9', status: 'running', pages_discovered: 4, pages_completed: 2, result: null }))
vi.mock('../discoveryBeamClient', () => ({ getBeamJobStatus: (...a: unknown[]) => (getBeamJobStatus as any)(...a), isBeamConfigured: () => true, isBeamTransportError: (b: any) => !('job_id' in b), startBeamDiscovery: vi.fn(), cancelBeamJob: vi.fn() }))
vi.mock('../dbTimeout', async () => {
  const actual = await vi.importActual<typeof import('../dbTimeout')>('../dbTimeout')
  return { ...actual, withDbTimeout: <T,>(p: Promise<T>) => p }
})

import { GET } from '../../../app/api/personalization/discover-assets/route'
import { NextRequest } from '../../../shims/next-server'

const row = (over: Record<string, unknown> = {}) => ({
  id: 'job-1', clerk_user_id: 'user-1', website_url: 'https://a.example', status: 'complete', fast_result_json: null, browser_result_json: null,
  final_result_json: { discoveredAssets: [{ id: 'x', sourceUrl: 'https://a.example/x.jpg', category: 'logo' }] }, telemetry_json: { beamJobId: 'beam-9' },
  error_code: null, error_message: null, created_at: '2026-01-01T00:00:00Z', started_at: '2026-01-01T00:00:01Z', completed_at: '2026-01-01T00:01:00Z', expires_at: '2099-01-01T00:00:00Z', ...over,
})
const get = () => new NextRequest('http://localhost/api/personalization/discover-assets?jobId=job-1')

beforeEach(() => { vi.clearAllMocks(); job = row() })

describe('GET /api/personalization/discover-assets?jobId= does not wake the worker for a finished job', () => {
  for (const status of ['complete', 'error', 'cancelled']) {
    it(`answers a ${status} job from its saved row`, async () => {
      job = row({ status })
      const res = await GET(get()); expect(res.status).toBe(200)
      expect(getBeamJobStatus).not.toHaveBeenCalled()
      expect((await res.json()).status).toBe(status)
    })
  }
  it('still asks the worker about a job that is running', async () => {
    job = row({ status: 'running', completed_at: null, final_result_json: null })
    const res = await GET(get()); expect(getBeamJobStatus).toHaveBeenCalledTimes(1)
    expect((await res.json()).pagesCrawled).toBe(4)
  })
})
