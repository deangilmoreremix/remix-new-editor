// One-time import of the old vanilla Academy's progress (localStorage `smartsales.academy.v1`, one global slot for the whole browser)
// into the customer's own IndexedDB `progress` store, which the Progress tab and "Recommended next" read.
// Nothing is deleted: the old key is left untouched. It runs once per customer (a marker is kept in that customer's settings),
// and it never overwrites a lesson the customer already completed in the new Academy.
import { LESSONS } from '../data/smartsales/lessons.js'
import type { SmartSalesStorage } from '../components/SmartSales/Storage'

export const LEGACY_ACADEMY_KEY = 'smartsales.academy.v1'
export const LEGACY_IMPORTED_SETTING = 'academy:legacyImported'

const KNOWN = new Set((LESSONS as Array<{ id: string }>).map((l) => l.id))

/** Lesson ids the old Academy had marked complete (only ids that still exist), or [] when there is nothing readable. */
export function legacyCompletedLessonIds(read: (key: string) => string | null = (k) => globalThis.localStorage?.getItem(k) ?? null): string[] {
  try {
    const raw = read(LEGACY_ACADEMY_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as { completed?: Record<string, unknown> }
    const done = parsed && typeof parsed === 'object' && parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {}
    return Object.keys(done).filter((id) => done[id] && KNOWN.has(id))
  } catch { return [] }
}

/** Imports the completed lesson ids once for this customer. Returns how many lessons were newly marked complete. */
export async function importLegacyAcademyProgress(storage: SmartSalesStorage, read?: (key: string) => string | null): Promise<number> {
  if (await storage.getSetting<boolean>(LEGACY_IMPORTED_SETTING)) return 0
  const ids = legacyCompletedLessonIds(read)
  let added = 0
  if (ids.length) {
    const existing = await storage.allProgress()
    for (const id of ids) {
      if (existing[id]?.completed) continue
      await storage.saveLessonProgress(id, { completed: true })
      added += 1
    }
  }
  await storage.setSetting(LEGACY_IMPORTED_SETTING, true)
  return added
}
