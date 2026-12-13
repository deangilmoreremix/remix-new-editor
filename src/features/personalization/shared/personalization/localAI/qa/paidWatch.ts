import { findPaidCalls, type PaidReport } from './paidHosts'

const BUFFER = 5000
let installed = false
let overflowed = false
let inspected = 0
const seen: string[] = []
const record = (name: string) => { inspected++; if (findPaidCalls([name], location.host).length) seen.push(name.split(/[?#]/)[0]) }

/**
 * Starts recording the addresses this page requests (the browser's own resource timing, which lists every fetch, image, media and
 * script request). Entries from before this call are read from the browser's buffer; if that buffer had already filled up, the
 * report says it may be incomplete instead of claiming a clean session.
 */
export function startPaidWatch(): void {
  if (installed || typeof performance === 'undefined') return
  installed = true
  // index.html enlarges the buffer before anything loads (window.__rtBuf); without that the default holds 250 entries
  const size = (window as unknown as { __rtBuf?: number }).__rtBuf ?? 250
  if (size < BUFFER) { try { performance.setResourceTimingBufferSize(BUFFER) } catch { /* not allowed here */ } }
  const existing = performance.getEntriesByType('resource') as PerformanceResourceTiming[]
  // a page that has made as many requests as the buffer holds may have lost the oldest
  if (existing.length >= size) overflowed = true
  for (const e of existing) record(e.name)
  try {
    const obs = new PerformanceObserver((list) => { for (const e of list.getEntries()) record(e.name) })
    obs.observe({ type: 'resource' })
  } catch { overflowed = true }
  try { performance.addEventListener('resourcetimingbufferfull', () => { overflowed = true }) } catch { /* ignore */ }
}

export function paidReport(): PaidReport {
  return { calls: findPaidCalls(seen, location.host), inspected, complete: installed && !overflowed }
}

/** Test helper: forget what was recorded. */
export function resetPaidWatch(): void { seen.length = 0; inspected = 0; overflowed = false }
