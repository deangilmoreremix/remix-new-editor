import { NextRequest, NextResponse } from '../../../../../shims/next-server'
import { auth } from '../../../../../shims/clerk-server'
import { updateDiscoveryJob } from '../../../../../src/server/discoveryJobs'
import { loadJobForCaller } from '../../../../../src/server/discoveryJobAccess'
import { withDbTimeout, DiscoveryDbTimeoutError, DISCOVERY_BUSY_MESSAGE } from '../../../../../src/server/dbTimeout'
import { buildDiscoveryJobResponse } from '../../../../../src/server/discoveryJobResponse'
import { getBeamJobStatus, isBeamConfigured, isBeamTransportError, startBeamDiscovery } from '../../../../../src/server/discoveryBeamClient'
import { normalizeBeamResult, normalizeBlockedReason, BLOCKED_SITE_MESSAGE } from '../../../../../src/server/discoveryBeamPoll'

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

  // Deep / complete-profile jobs run on the Scrapling Beam worker. The client
  // polls this route, so sync the job row from Beam here (owner already checked).
  const telemetry = job.telemetry_json && typeof job.telemetry_json === 'object'
    ? (job.telemetry_json as Record<string, unknown>)
    : null
  const beamJobId = typeof telemetry?.['beamJobId'] === 'string' ? (telemetry['beamJobId'] as string) : null
  if (beamJobId && isBeamConfigured() && (job.status === 'queued' || job.status === 'running')) {
    const beam = await getBeamJobStatus(beamJobId, jobId)
    if (!isBeamTransportError(beam)) {
      const progress = {
        ...telemetry,
        beamStatus: beam.status,
        pagesDiscovered: beam.pages_discovered,
        pagesCompleted: beam.pages_completed,
        pagesCrawled: beam.pages_completed,
        partialResults: beam.partial_results === true,
        checkpointAvailable: beam.checkpoint_available === true,
        sharedCrawl: beam.shared_crawl === true,
      }
      if (beam.status === 'complete' || beam.status === 'error') {
        const updated = await updateDiscoveryJob(job.id, {
          status: beam.status === 'complete' ? 'complete' : 'error',
          completedAt: new Date().toISOString(),
          finalResult: normalizeBeamResult(beam.result) ?? undefined,
          telemetry: progress,
          errorCode: beam.status === 'error' ? (normalizeBlockedReason(beam.result?.blocked_reason) ? 'DISCOVERY_SITE_BLOCKED' : 'BEAM_ERROR') : undefined,
          errorMessage: beam.status === 'error' ? (normalizeBlockedReason(beam.result?.blocked_reason) ? BLOCKED_SITE_MESSAGE : (beam.error || 'Deep discovery failed')) : undefined,
          expectedStatus: job.status as 'queued' | 'running',
        })
        const current = updated ?? (await loadJobForCaller(job.id, jobOwnerId))
        if (current) return NextResponse.json(buildDiscoveryJobResponse(current))
      } else {
        // The worker lost the job (it restarted) but kept a checkpoint: post the same job id again so it resumes
        // from the pages already visited. Tried at most twice, so a worker that keeps dying cannot loop forever.
        const resumes = typeof telemetry?.['beamResumes'] === 'number' ? (telemetry['beamResumes'] as number) : 0
        // The worker lost it again after the allowed restarts: nothing can finish this job any more (the stale-job watchdog skips jobs that
        // have a worker id), so end it here with what was found and an error the caller can show, instead of reporting "running" forever.
        if (beam.status === 'interrupted' && resumes >= 2) {
          const updated = await updateDiscoveryJob(job.id, {
            status: 'error',
            completedAt: new Date().toISOString(),
            finalResult: normalizeBeamResult(beam.result) ?? undefined,
            telemetry: progress,
            errorCode: 'BEAM_INTERRUPTED',
            errorMessage: 'Discovery was interrupted and could not be resumed. The pages found so far are kept. Try again.',
            expectedStatus: job.status as 'queued' | 'running',
          })
          const current = updated ?? (await loadJobForCaller(job.id, jobOwnerId))
          if (current) return NextResponse.json(buildDiscoveryJobResponse(current))
        }
        let resumed = progress as Record<string, unknown>
        if (beam.status === 'interrupted' && resumes < 2) {
          const depth: 'deep' | 'complete_profile' = telemetry?.['depth'] === 'complete_profile' ? 'complete_profile' : 'deep'
          const restart = await startBeamDiscovery({
            website_url: job.website_url,
            depth,
            max_pages: typeof telemetry?.['maxPages'] === 'number' ? (telemetry['maxPages'] as number) : undefined,
            max_assets: typeof telemetry?.['maxAssets'] === 'number' ? (telemetry['maxAssets'] as number) : undefined,
            categories: Array.isArray(telemetry?.['categories']) ? (telemetry['categories'] as string[]) : undefined,
            profile_sections: Array.isArray(telemetry?.['profileSections']) ? (telemetry['profileSections'] as string[]) : undefined,
            include_assets: telemetry?.['includeAssets'] === false ? false : undefined,
            include_sections: Array.isArray(telemetry?.['includeSections']) ? (telemetry['includeSections'] as string[]) : undefined,
            exclude_sections: Array.isArray(telemetry?.['excludeSections']) ? (telemetry['excludeSections'] as string[]) : undefined,
            cache_reuse: true,
            job_id: beamJobId,
          }, jobId)
          if (!restart.error) resumed = { ...progress, beamResumes: resumes + 1 }
        }
        await updateDiscoveryJob(job.id, { status: 'running', telemetry: resumed }).catch(() => undefined)
        // Assets found so far, shown while the crawl is still going.
        const partialAssets = normalizeBeamResult(beam.result)?.['discoveredAssets']
        return NextResponse.json({
          ...buildDiscoveryJobResponse({ ...job, status: 'running', telemetry_json: resumed } as typeof job),
          status: 'running',
          partialAssets: Array.isArray(partialAssets) ? partialAssets : [],
        })
      }
    }
    // Beam unreachable: fall through to the stored row.
  }

  // Stale-job watchdog: recover jobs stuck in `running` that the background
  // worker will never finish.
  if (!beamJobId && job.status === 'running' && job.started_at) {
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
