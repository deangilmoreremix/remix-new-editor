/**
 * Plain-language notes about a running deep crawl, from the three flags the worker reports with a job's status:
 * results exist for the pages read so far, the job's progress is saved, and the crawl is shared with another request for the same site.
 * Nothing is shown for a job that reports none of them, and nothing is shown once the crawl has finished.
 */
export interface DiscoveryJobFlags { partial: boolean; checkpoint: boolean; shared: boolean }

export const NO_JOB_FLAGS: DiscoveryJobFlags = { partial: false, checkpoint: false, shared: false }

export const jobFlagsFromStatus = (status: unknown): DiscoveryJobFlags => {
  const s = (status && typeof status === 'object' ? status : {}) as Record<string, unknown>
  return { partial: s.partialResults === true, checkpoint: s.checkpointAvailable === true, shared: s.sharedCrawl === true }
}

export function discoveryJobNote(flags: DiscoveryJobFlags | null | undefined): string | null {
  if (!flags) return null
  const parts: string[] = []
  if (flags.shared) parts.push('Another request is already reading this website, so these results are shared with it and no page is read twice.')
  if (flags.partial) parts.push('What you see is what has been read so far; more can appear.')
  if (flags.checkpoint) parts.push('Progress is saved, so if this stops it can carry on from where it left off.')
  return parts.length ? parts.join(' ') : null
}
