// @vitest-environment node
/**
 * A deep crawl that the worker lost (it restarted) is started again from its checkpoint by the status route. The restart must
 * carry the same scope the crawl was first asked for, including the paths the caller included or excluded.
 */
import { describe, expect, it, vi, beforeEach } from 'vitest'

vi.mock('../../../shims/clerk-server', () => ({ auth: vi.fn(async () => ({ userId: 'user_1' })) }))

vi.mock('../discoveryJobs', () => ({
  getDiscoveryJobById: vi.fn(),
  getDiscoveryJobForUser: vi.fn(),
  updateDiscoveryJob: vi.fn(async () => null),
}))

vi.mock('../dbTimeout', async () => {
  const actual = await vi.importActual<typeof import('../dbTimeout')>('../dbTimeout')
  return { ...actual, withDbTimeout: <T,>(p: Promise<T>) => p }
})

vi.mock('../discoveryBeamClient', () => ({
  isBeamConfigured: () => true,
  isBeamTransportError: () => false,
  getBeamJobStatus: vi.fn(async () => ({ status: 'interrupted', pages_discovered: 3, pages_completed: 3 })),
  startBeamDiscovery: vi.fn(async () => ({ jobId: 'beam-1' })),
}))

import { GET } from '../../../app/api/personalization/discover-assets/status/route'
import { NextRequest } from '../../../shims/next-server'
import { getDiscoveryJobById, getDiscoveryJobForUser, updateDiscoveryJob } from '../discoveryJobs'
import { startBeamDiscovery } from '../discoveryBeamClient'

const row = {
  id: 'job-1', clerk_user_id: 'user_1', website_url: 'https://shop.example/', status: 'running',
  fast_result_json: null, browser_result_json: null, final_result_json: null, error_code: null, error_message: null,
  created_at: new Date().toISOString(), started_at: new Date().toISOString(), completed_at: null, expires_at: '2099-01-02T00:00:00Z',
  telemetry_json: {
    beamJobId: 'beam-1', depth: 'deep', maxPages: 12, maxAssets: 30, categories: ['logo'], profileSections: ['products'],
    includeSections: ['/menu', '/shop'], excludeSections: ['/blog'],
  },
}

describe('resuming an interrupted crawl', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(getDiscoveryJobForUser).mockResolvedValue(row as never)
    vi.mocked(getDiscoveryJobById).mockResolvedValue(row as never)
  })

  it('forwards the path restrictions it was first asked for', async () => {
    await GET(new NextRequest('http://localhost/api/personalization/discover-assets/status?jobId=job-1'))
    expect(startBeamDiscovery).toHaveBeenCalledTimes(1)
    expect(vi.mocked(startBeamDiscovery).mock.calls[0][0]).toMatchObject({
      job_id: 'beam-1', depth: 'deep', max_pages: 12, categories: ['logo'],
      include_sections: ['/menu', '/shop'], exclude_sections: ['/blog'],
    })
  })

  it('ends the job with an error once the allowed restarts are used up, instead of reporting it as running', async () => {
    const used = { ...row, telemetry_json: { ...row.telemetry_json, beamResumes: 2 } }
    vi.mocked(getDiscoveryJobForUser).mockResolvedValue(used as never)
    vi.mocked(getDiscoveryJobById).mockResolvedValue(used as never)
    await GET(new NextRequest('http://localhost/api/personalization/discover-assets/status?jobId=job-1'))
    expect(startBeamDiscovery).not.toHaveBeenCalled()
    expect(vi.mocked(updateDiscoveryJob)).toHaveBeenCalledTimes(1)
    expect(vi.mocked(updateDiscoveryJob).mock.calls[0]).toEqual(['job-1', expect.objectContaining({ status: 'error', errorCode: 'BEAM_INTERRUPTED', expectedStatus: 'running' })])
  })
})
