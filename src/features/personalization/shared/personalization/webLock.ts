/**
 * Run `task` while holding a named browser lock, so two tabs of the same browser never run the same job at once (one waits for the
 * other). Where the Web Locks API is missing, or refuses, the task simply runs: the lock is a courtesy between tabs, never a
 * requirement, and a server-side check still decides what is accepted.
 */
export async function exclusively<T>(name: string, task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined
  if (!locks || typeof locks.request !== 'function') return task()
  try {
    return await locks.request(name, async () => task())
  } catch (error) {
    // A refused lock request (not the task's own failure) falls back to running unlocked.
    if (error instanceof DOMException && (error.name === 'SecurityError' || error.name === 'InvalidStateError' || error.name === 'NotSupportedError')) return task()
    throw error
  }
}
