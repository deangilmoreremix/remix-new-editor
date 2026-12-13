// @vitest-environment jsdom
import { useState } from 'react'
import { act, render, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { DiscoveredAsset } from '../types'

const prints: Record<string, { sha256?: string; dhash?: string; aspect?: number }> = {
  'https://s.test/a.png': { sha256: 'same', dhash: '00ff00ff00ff00ff', aspect: 1.5 },
  'https://s.test/b.png': { sha256: 'same', dhash: '00ff00ff00ff00ff', aspect: 1.5 },
  'https://s.test/c.png': { sha256: 'other', dhash: 'ffffffff00000000', aspect: 1.5 },
}
vi.mock('../backgroundRemoval/loadImageBlob', () => ({ loadImageBlob: vi.fn(async (url: string) => ({ url })) }))
vi.mock('../imageFingerprint', () => ({
  fingerprintBlob: vi.fn(async (blob: { url: string }) => prints[blob.url] ?? {}),
}))

import { useImageSimilarity } from '../useImageSimilarity'
import { loadImageBlob } from '../backgroundRemoval/loadImageBlob'

const asset = (id: string): DiscoveredAsset => ({
  id, sourceUrl: `https://s.test/${id}.png`, previewUrl: `https://s.test/${id}.png`, sourceType: 'website', category: 'product',
  recommended: true, selected: true, rejected: false, assignedSection: 'none', autoAssigned: false,
} as unknown as DiscoveredAsset)

let latest: DiscoveredAsset[] = []
function Harness({ initial, paused = false }: { initial: DiscoveredAsset[]; paused?: boolean }) {
  const [assets, setAssets] = useState(initial)
  latest = assets
  useImageSimilarity(assets, setAssets, { paused })
  return <div data-testid="n">{assets.length}</div>
}

describe('useImageSimilarity', () => {
  it('marks the later copy, leaves the original and the different photo alone, and removes nothing', async () => {
    render(<Harness initial={[asset('a'), asset('b'), asset('c')]} />)
    await waitFor(() => expect(latest.find((x) => x.id === 'b')?.similarTo).toEqual({ id: 'a', exact: true }))
    expect(latest.map((x) => x.id)).toEqual(['a', 'b', 'c'])
    expect(latest.find((x) => x.id === 'a')?.similarTo).toBeUndefined()
    expect(latest.find((x) => x.id === 'c')?.similarTo).toBeUndefined()
    // Nothing is deselected or hidden: only a note is added.
    expect(latest.find((x) => x.id === 'b')).toMatchObject({ selected: true, recommended: true, rejected: false })
  })
  it('does nothing while paused', async () => {
    render(<Harness initial={[asset('a'), asset('b')]} paused />)
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(latest.every((x) => !x.similarTo)).toBe(true)
  })
  it('never runs more than two downloads at once, even when the list changes while photos are still loading', async () => {
    let running = 0, peak = 0
    const waiting: Array<() => void> = []
    const seen: string[] = []
    vi.mocked(loadImageBlob).mockImplementation((async (url: string) => {
      seen.push(url); running += 1; peak = Math.max(peak, running)
      await new Promise<void>((r) => waiting.push(r))
      running -= 1
      return { url }
    }) as never)
    let push: (list: DiscoveredAsset[]) => void = () => {}
    function Grow() {
      const [assets, setAssets] = useState<DiscoveredAsset[]>([asset('a'), asset('b')])
      push = setAssets
      useImageSimilarity(assets, setAssets)
      return null
    }
    render(<Grow />)
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    await act(async () => { push([asset('a'), asset('b'), asset('c')]) })
    await act(async () => { push([asset('a'), asset('b'), asset('c'), asset('d')]) })
    await act(async () => { await new Promise((r) => setTimeout(r, 10)) })
    expect(peak).toBe(2)
    // Let everything finish: each photo is downloaded exactly once.
    for (let i = 0; i < 20; i++) { await act(async () => { waiting.splice(0).forEach((r) => r()); await new Promise((r) => setTimeout(r, 5)) }) }
    expect(peak).toBe(2)
    expect([...seen].sort()).toEqual(['https://s.test/a.png', 'https://s.test/b.png', 'https://s.test/c.png', 'https://s.test/d.png'])
  })
})
