/**
 * A polite request-start gate: consecutive request STARTS are at least `minIntervalMs` apart, process-wide
 * for the gate instance. Requests may overlap once started. The wait is abortable so a spent budget
 * releases its slot instead of holding the queue.
 */
function abortError(): Error {
  const err = new Error('The operation was aborted')
  err.name = 'AbortError'
  return err
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(abortError()); return }
    const onAbort = () => { clearTimeout(timer); reject(abortError()) }
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve() }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export interface StartGate {
  reserve(signal?: AbortSignal): Promise<void>
  reset(): void
}

export function createStartGate(minIntervalMs: number): StartGate {
  let chain: Promise<void> = Promise.resolve()
  let lastStartedAt = 0
  return {
    async reserve(signal) {
      const turn = chain.then(async () => {
        if (signal?.aborted) throw abortError()
        const wait = minIntervalMs - (Date.now() - lastStartedAt)
        if (wait > 0) await sleep(wait, signal)
        if (signal?.aborted) throw abortError()
        lastStartedAt = Date.now()
      })
      chain = turn.then(() => undefined, () => undefined)
      await turn
    },
    reset() { lastStartedAt = 0; chain = Promise.resolve() },
  }
}
