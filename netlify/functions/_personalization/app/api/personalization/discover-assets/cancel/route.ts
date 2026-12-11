import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { auth } from '../../../../../shims/clerk-server'
import { updateDiscoveryJob } from '../../../../../src/server/discoveryJobs'
import { loadJobForCaller } from '../../../../../src/server/discoveryJobAccess'
import { withDbTimeout, DiscoveryDbTimeoutError, DISCOVERY_BUSY_MESSAGE } from '../../../../../src/server/dbTimeout'
import { buildDiscoveryJobResponse } from '../../../../../src/server/discoveryJobResponse'
import { cancelBeamJob } from '../../../../../src/server/discoveryBeamClient'

export const dynamic = "force-dynamic";

export const runtime = 'nodejs'

/**
 * Stop a discovery job. Owner-scoped exactly like /status (another user's job is "not found"), free like the
 * rest of the Business Asset Finder, and the only way a Deep run's paid worker time is actually stopped:
 * the modal's Cancel button calls this so the Beam crawl does not keep running after the user walked away.
 * Idempotent: a job that already finished is returned unchanged.
 */
export async function POST(req: NextRequest) {
  let jobId = ''
  try {
    const body = await req.json()
    jobId = typeof body?.jobId === 'string' ? body.jobId : ''
  } catch {
    // fall through to the 400 below
  }
  if (!jobId) return NextResponse.json({ error: 'jobId is required' }, { status: 400 })

  const { userId } = await auth()
  const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || undefined
  const jobOwnerId = userId || (clientIp ? `anon-${clientIp}` : 'anon')

  let job: Awaited<ReturnType<typeof loadJobForCaller>>
  try {
    job = await withDbTimeout(loadJobForCaller(jobId, jobOwnerId))
  } catch (err) {
    if (err instanceof DiscoveryDbTimeoutError) {
      return NextResponse.json({ error: DISCOVERY_BUSY_MESSAGE }, { status: 503, headers: { 'Retry-After': '60' } })
    }
    throw err
  }
  if (!job) return NextResponse.json({ error: 'Job not found' }, { status: 404 })

  if (job.status !== 'queued' && job.status !== 'running') {
    return NextResponse.json(buildDiscoveryJobResponse(job))
  }

  const telemetry = job.telemetry_json && typeof job.telemetry_json === 'object'
    ? (job.telemetry_json as Record<string, unknown>)
    : null
  const beamJobId = typeof telemetry?.['beamJobId'] === 'string' ? (telemetry['beamJobId'] as string) : null
  // Tell the worker first so it stops spending compute; the job row is closed either way.
  if (beamJobId) await cancelBeamJob(beamJobId)

  const updated = await updateDiscoveryJob(job.id, {
    status: 'error',
    completedAt: new Date().toISOString(),
    errorCode: 'CANCELLED',
    errorMessage: 'Cancelled by the user',
    expectedStatus: job.status as 'queued' | 'running',
  })
  const current = updated ?? (await loadJobForCaller(job.id, jobOwnerId))
  return NextResponse.json(current ? buildDiscoveryJobResponse(current) : { status: 'error', errorCode: 'CANCELLED' })
}
