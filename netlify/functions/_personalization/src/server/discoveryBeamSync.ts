import { getBeamJobStatus, isBeamConfigured, isBeamTransportError } from './discoveryBeamClient'
import { normalizeBeamResult } from './discoveryBeamPoll'
import { updateDiscoveryJob, type DiscoveryJobRow } from './discoveryJobs'
import { loadJobForCaller } from './discoveryJobAccess'
import { buildDiscoveryJobResponse, type DiscoveryJobResponse } from './discoveryJobResponse'

/** The Beam worker's id for a job, when the job was sent to the Scrapling worker (Deep and Complete profile scans). */
export function beamJobIdOf(job: DiscoveryJobRow): string | null {
  const t = job.telemetry_json && typeof job.telemetry_json === 'object' ? (job.telemetry_json as Record<string, unknown>) : null
  return typeof t?.['beamJobId'] === 'string' ? (t['beamJobId'] as string) : null
}

/**
 * Brings a Beam job's progress or result onto its job row and returns the response to send, or null when this is not a running Beam job
 * (or the worker cannot be reached), in which case the stored row is answered as it is. The caller has already checked who owns the job.
 */
export async function syncBeamJob(job: DiscoveryJobRow, jobOwnerId: string, correlationId?: string): Promise<DiscoveryJobResponse | null> {
  const beamJobId = beamJobIdOf(job)
  if (!beamJobId || !isBeamConfigured() || (job.status !== 'queued' && job.status !== 'running')) return null
  const beam = await getBeamJobStatus(beamJobId, correlationId || job.id)
  if (isBeamTransportError(beam)) return null // worker unreachable: the stored row (possibly stale) is answered
  const telemetry = job.telemetry_json && typeof job.telemetry_json === 'object' ? (job.telemetry_json as Record<string, unknown>) : {}
  const progress = { ...telemetry, beamStatus: beam.status, pagesDiscovered: beam.pages_discovered, pagesCompleted: beam.pages_completed, pagesCrawled: beam.pages_completed }
  if (beam.status === 'complete' || beam.status === 'error') {
    const updated = await updateDiscoveryJob(job.id, {
      status: beam.status === 'complete' ? 'complete' : 'error',
      completedAt: new Date().toISOString(),
      finalResult: normalizeBeamResult(beam.result) ?? undefined,
      telemetry: progress,
      errorCode: beam.status === 'error' ? 'BEAM_ERROR' : undefined,
      errorMessage: beam.status === 'error' ? (beam.error || 'Deep discovery failed') : undefined,
      expectedStatus: job.status as 'queued' | 'running',
    })
    const current = updated ?? (await loadJobForCaller(job.id, jobOwnerId))
    return current ? buildDiscoveryJobResponse(current) : null
  }
  await updateDiscoveryJob(job.id, { status: 'running', telemetry: progress }).catch(() => undefined)
  return { ...buildDiscoveryJobResponse({ ...job, status: 'running', telemetry_json: progress } as DiscoveryJobRow), status: 'running' } as DiscoveryJobResponse
}
