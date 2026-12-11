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
  const alive = useRef(true)
  const ctl = useRef<AbortController | null>(null)
  const { paused = false, anonymous = false } = options

  useEffect(() => {
    alive.current = true
    ctl.current = new AbortController()
    return () => { alive.current = false; ctl.current?.abort() }
  }, [])

  useEffect(() => {
    if (paused) return
    const usable = assets.filter((a) => !a.rejected && addressOf(a) && /^(https?:|data:)/i.test(addressOf(a))).slice(0, MAX_PHOTOS)

    const apply = () => {
      if (!alive.current) return
      const marks = findSimilar(usable.map((a) => ({ id: a.id, fp: cache.current.get(addressOf(a)) ?? undefined })))
      setAssets((prev) => {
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

    const todo = usable.filter((a) => !cache.current.has(addressOf(a)) && !inFlight.current.has(addressOf(a)))
    if (todo.length === 0) { apply(); return }
    const controller = ctl.current
    if (!controller) return
    let cursor = 0
    const worker = async () => {
      while (cursor < todo.length && !controller.signal.aborted) {
        const asset = todo[cursor++]
        const url = addressOf(asset)
        inFlight.current.add(url)
        try {
          const blob = await loadImageBlob(url, { signal: controller.signal, anonymous })
          cache.current.set(url, await fingerprintBlob(blob))
        } catch {
          if (!controller.signal.aborted) cache.current.set(url, null) // unreadable: never matched, not retried
        } finally { inFlight.current.delete(url) }
        apply()
      }
    }
    void Promise.all(Array.from({ length: Math.min(MAX_PARALLEL, todo.length) }, worker))
  }, [assets, paused, anonymous, setAssets])
}
