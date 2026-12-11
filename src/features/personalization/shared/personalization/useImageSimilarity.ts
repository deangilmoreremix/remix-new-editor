'use client'

/**
 * Marks later copies of the same photo in the discovered-asset list (`similarTo`), on the device and for free. Photos are read
 * two at a time through the same download path the background-removal queue uses, fingerprinted once per address, and the
 * list is only updated when a mark actually changes. The original file is used (not a cutout), so removing a background never
 * changes the answer. Nothing is deselected or removed; the grid only says so and recommendations skip the later copy.
 */
import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react'
import type { DiscoveredAsset } from './types'
import { loadImageBlob } from './backgroundRemoval/loadImageBlob'
import { fingerprintBlob } from './imageFingerprint'
import { findSimilar, type Fingerprint } from './imageSimilarity'

const MAX_PARALLEL = 2
const MAX_PHOTOS = 80

const addressOf = (a: DiscoveredAsset): string => a.originalPreviewUrl || a.previewUrl

export function useImageSimilarity(
  assets: DiscoveredAsset[],
  setAssets: Dispatch<SetStateAction<DiscoveredAsset[]>>,
  options: { paused?: boolean; anonymous?: boolean } = {},
): void {
  const cache = useRef(new Map<string, Fingerprint | null>())
  const inFlight = useRef(new Set<string>())
  // One queue and one pool for the whole life of the hook. The asset list changes while photos are still downloading
  // (incremental results, selections), and every change re-runs the effect: a pool started per run would add two more
  // downloads each time and keep working through a stale queue.
  const queue = useRef<string[]>([])
  const queued = useRef(new Set<string>())
  const active = useRef(0)
  const usableRef = useRef<DiscoveredAsset[]>([])
  const setAssetsRef = useRef(setAssets)
  setAssetsRef.current = setAssets
  const alive = useRef(true)
  const ctl = useRef<AbortController | null>(null)
  const { paused = false, anonymous = false } = options
  const anonymousRef = useRef(anonymous)
  anonymousRef.current = anonymous

  useEffect(() => {
    alive.current = true
    ctl.current = new AbortController()
    return () => { alive.current = false; ctl.current?.abort() }
  }, [])

  useEffect(() => {
    if (paused) return

    const apply = () => {
      if (!alive.current) return
      const usable = usableRef.current
      const marks = findSimilar(usable.map((a) => ({ id: a.id, fp: cache.current.get(addressOf(a)) ?? undefined })))
      setAssetsRef.current((prev) => {
        let changed = false
        const next = prev.map((a) => {
          const m = marks.get(a.id)
          const had = a.similarTo
          if ((m?.id ?? null) === (had?.id ?? null) && (m?.exact ?? null) === (had?.exact ?? null)) return a
          changed = true
          if (!m) { const { similarTo: _gone, ...rest } = a; void _gone; return rest as DiscoveredAsset }
          return { ...a, similarTo: m }
        })
        return changed ? next : prev
      })
    }

    // Starts workers up to the shared limit; each one hands over to the next address when it finishes.
    const pump = () => {
      const controller = ctl.current
      if (!controller) return
      while (active.current < MAX_PARALLEL && queue.current.length > 0 && !controller.signal.aborted) {
        const url = queue.current.shift() as string
        queued.current.delete(url)
        if (cache.current.has(url) || inFlight.current.has(url)) continue
        active.current += 1
        inFlight.current.add(url)
        void (async () => {
          try {
            const blob = await loadImageBlob(url, { signal: controller.signal, anonymous: anonymousRef.current })
            cache.current.set(url, await fingerprintBlob(blob))
          } catch {
            if (!controller.signal.aborted) cache.current.set(url, null) // unreadable: never matched, not retried
          } finally { inFlight.current.delete(url); active.current -= 1 }
          apply()
          pump()
        })()
      }
    }

    usableRef.current = assets.filter((a) => !a.rejected && addressOf(a) && /^(https?:|data:)/i.test(addressOf(a))).slice(0, MAX_PHOTOS)
    for (const a of usableRef.current) {
      const url = addressOf(a)
      if (cache.current.has(url) || inFlight.current.has(url) || queued.current.has(url)) continue
      queue.current.push(url)
      queued.current.add(url)
    }
    apply()
    pump()
  }, [assets, paused])
}
