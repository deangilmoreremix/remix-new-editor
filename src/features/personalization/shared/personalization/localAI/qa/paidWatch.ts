import { findPaidCalls, type PaidReport } from './paidHosts'

const BUFFER = 5000
let installed = false
let overflowed = false
let inspected = 0
const seen: string[] = []
const record = (name: string) => { inspected++; if (findPaidCalls([name]).length) seen.push(name.split(/[?#]/)[0]) }

/**
 * Starts recording the addresses this page requests (the browser's own resource timing, which lists every fetch, image, media and
 * script request). Entries from before this call are read from the browser's buffer; if that buffer had already filled up, the
 * report says it may be incomplete instead of claiming a clean session.
 */
export function startPaidWatch(): void {
  if (installed || typeof performance === 'undefined') return
  installed = true
  try { performance.setResourceTimingBufferSize(BUFFER) } catch { /* not allowed here */ }
  const existing = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
  // the default buffer holds 250 entries: a page that has made that many may have lost the oldest
  if (existing.length >= 250) overflowed = true
  for (const e of existing) record(e.name)
  try {
    const obs = new PerformanceObserver((list) => { for (const e of list.getEntries()) record(e.name) })
    obs.observe({ type: 'resource' })
  } catch { overflowed = true }
  try { performance.addEventListener('resourcetimingbufferfull', () => { overflowed = true }) } catch { /* ignore */ }
}

export function paidReport(): PaidReport {
  return { calls: findPaidCalls(seen), inspected, complete: installed && !overflowed }
}

/** Test helper: forget what was recorded. */
export function resetPaidWatch(): void { seen.length = 0; inspected = 0; overflowed = false }
