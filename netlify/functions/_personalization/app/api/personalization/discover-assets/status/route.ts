import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { auth } from '../../../../../shims/clerk-server'
import { updateDiscoveryJob } from '../../../../../src/server/discoveryJobs'
import { loadJobForCaller } from '../../../../../src/server/discoveryJobAccess'
import { withDbTimeout, DiscoveryDbTimeoutError, DISCOVERY_BUSY_MESSAGE } from '../../../../../src/server/dbTimeout'
import { buildDiscoveryJobResponse } from '../../../../../src/server/discoveryJobResponse'
import { syncBeamJob, beamJobIdOf } from '../../../../../src/server/discoveryBeamSync'

export const dynamic = "force-dynamic";

export const runtime = 'nodejs'

// A job that stays `running` longer than this was never picked up by the
// background worker (dispatch failed, worker crashed, site never responded).
// Mark it terminal so the caller stops polling instead of waiting forever.
const STALE_JOB_MS = 75_000

export async function GET(req: NextRequest) {
  const jobId = req.nextUrl.searchParams.get('jobId')

  if (!jobId) {
    return NextResponse.json({ error: 'jobId is required' }, { status: 400 })
  }

  const { userId } = await auth()

  // Discovery is FREE, so an anonymous caller may poll its job. A signed-in
  // user's job is scoped to that user's id; an anonymous job is found by its
  // id (see loadJobForCaller). A job that belongs to another signed-in user is
  // not found (404).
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

  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 })
  }

  // Deep / complete-profile jobs run on the Scrapling worker: bring its progress or result onto the job row (the owner is already checked).
  const synced = await syncBeamJob(job, jobOwnerId, jobId)
  if (synced) return NextResponse.json(synced)

  // Stale-job watchdog: recover jobs stuck in `running` that the background
  // worker will never finish.
  if (!beamJobIdOf(job) && job.status === 'running' && job.started_at) {
    const started = new Date(job.started_at).getTime()
    if (Date.now() - started > STALE_JOB_MS) {
      const updated = await updateDiscoveryJob(job.id, {
        status: 'error',
        completedAt: new Date().toISOString(),
        errorCode: 'BACKGROUND_DISPATCH_FAILED',
        errorMessage: 'Background discovery did not complete in time',
        expectedStatus: 'running',
      })

      if (updated === null) {
        const current = await loadJobForCaller(job.id, jobOwnerId)
        if (current) {
          return NextResponse.json(buildDiscoveryJobResponse(current))
        }
        return NextResponse.json({ error: 'Job not found' }, { status: 404 })
      }

      return NextResponse.json(buildDiscoveryJobResponse(updated))
    }
  }

  return NextResponse.json(buildDiscoveryJobResponse(job))
}
