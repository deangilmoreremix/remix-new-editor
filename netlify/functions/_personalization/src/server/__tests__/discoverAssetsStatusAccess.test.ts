// @vitest-environment node
/**
 * Access rules for GET /api/personalization/discover-assets/status.
 *
 * Regression: an anonymous job is owned by `anon-<client ip>`, and the IP the
 * server sees changes between one visitor's requests (mobile networks, VPNs,
 * proxy pools). Requiring an IP match made the modal's first status poll 404
 * ("Failed to check discovery status") at random.
 *
 * Proves:
 * - the creator can poll its own job
 * - an anonymous job is readable from a different IP (job id is the token)
 * - a signed-in user's job is NOT readable by an anonymous caller or by
 *   another signed-in user
 * - an unknown job id is a 404
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('../../../shims/clerk-server', () => ({ auth: vi.fn() }))

vi.mock('../discoveryJobs', () => ({
  getDiscoveryJobById: vi.fn(),
  getDiscoveryJobForUser: vi.fn(),
  updateDiscoveryJob: vi.fn(async () => null),
}))

vi.mock('../dbTimeout', async () => {
  const actual = await vi.importActual<typeof import('../dbTimeout')>('../dbTimeout')
  return { ...actual, withDbTimeout: <T,>(p: Promise<T>) => p }
})

import { GET } from '../../../app/api/personalization/discover-assets/status/route'
import { NextRequest } from '../../../shims/next-server'
import { auth } from '../../../shims/clerk-server'
import { getDiscoveryJobById, getDiscoveryJobForUser } from '../discoveryJobs'

const jobRow = (clerkUserId: string) => ({
  id: 'job-1',
  clerk_user_id: clerkUserId,
  website_url: 'https://example.com',
  status: 'complete',
  fast_result_json: null,
  browser_result_json: null,
  final_result_json: { discoveredAssets: [], candidates: [], socialProfiles: [] },
  telemetry_json: null,
  error_code: null,
  error_message: null,
  created_at: '2024-01-01T00:00:00Z',
  started_at: '2024-01-01T00:00:01Z',
  completed_at: '2024-01-01T00:00:02Z',
  expires_at: '2099-01-02T00:00:00Z',
})

// Mirror the real data layer: owner-scoped lookup, plus lookup by id alone.
const seedJob = (ownerId: string) => {
  const row = jobRow(ownerId)
  vi.mocked(getDiscoveryJobForUser).mockImplementation(async (id, caller) =>
    id === row.id && caller === row.clerk_user_id ? (row as any) : null,
  )
  vi.mocked(getDiscoveryJobById).mockImplementation(async (id) => (id === row.id ? (row as any) : null))
}

const poll = (ip: string, jobId = 'job-1') =>
  GET(
    new NextRequest(`http://localhost/api/personalization/discover-assets/status?jobId=${jobId}`, {
      headers: { 'x-forwarded-for': ip },
    }),
  )

describe('GET /api/personalization/discover-assets/status access', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(auth).mockResolvedValue({ userId: null } as any)
  })

  it('lets the creator of an anonymous job poll it', async () => {
    seedJob('anon-1.1.1.1')
    expect((await poll('1.1.1.1')).status).toBe(200)
  })

  it('lets an anonymous job be polled from a different IP than it was created from', async () => {
    seedJob('anon-1.1.1.1')
    expect((await poll('2.2.2.2')).status).toBe(200)
  })

  it('lets a job owned by plain "anon" (no IP seen at create time) be polled', async () => {
    seedJob('anon')
    expect((await poll('2.2.2.2')).status).toBe(200)
  })

  it("does not let an anonymous caller read a signed-in user's job", async () => {
    seedJob('user_abc')
    expect((await poll('2.2.2.2')).status).toBe(404)
  })

  it("does not let another signed-in user read a signed-in user's job", async () => {
    seedJob('user_abc')
    vi.mocked(auth).mockResolvedValue({ userId: 'user_other' } as any)
    expect((await poll('2.2.2.2')).status).toBe(404)
  })

  it('lets the signed-in owner read their own job', async () => {
    seedJob('user_abc')
    vi.mocked(auth).mockResolvedValue({ userId: 'user_abc' } as any)
    expect((await poll('2.2.2.2')).status).toBe(200)
  })

  it('returns 404 for an unknown job id', async () => {
    seedJob('anon-1.1.1.1')
    expect((await poll('1.1.1.1', 'does-not-exist')).status).toBe(404)
  })

  it('requires a jobId', async () => {
    const res = await GET(new NextRequest('http://localhost/api/personalization/discover-assets/status'))
    expect(res.status).toBe(400)
  })
})
