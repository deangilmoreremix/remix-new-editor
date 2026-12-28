// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useAssetOwners } from '../useAssetOwners'
import { thumbnailHandoff } from '../thumbnailHandoff'

const asset = (url: string) => ({ url }) as never

describe('which pictures belong to the selected client', () => {
  it('keeps a logo added for client A out of client B\'s handoff, even after B adds one of their own', () => {
    const a = { primaryLogo: asset('https://cdn.example/a-logo.png'), products: [] }
    const { result, rerender } = renderHook(({ assets, cid }) => useAssetOwners(assets, cid), { initialProps: { assets: a as never, cid: 'A' } })
    expect([...(result.current ?? [])]).toEqual(['https://cdn.example/a-logo.png'])
    rerender({ assets: a as never, cid: 'B' }) // B selected: the job still holds A's logo
    expect([...(result.current ?? [])]).toEqual([])
    const both = { primaryLogo: asset('https://cdn.example/a-logo.png'), products: [asset('https://cdn.example/b-p1.jpg')] }
    rerender({ assets: both as never, cid: 'B' })
    expect([...(result.current ?? [])]).toEqual(['https://cdn.example/b-p1.jpg'])
    const h = thumbnailHandoff({ businessName: 'B' } as never, both as never, result.current)
    expect(h.personalization).toEqual({ businessName: 'B', productUrls: ['https://cdn.example/b-p1.jpg'] })
  })
  it('treats a resumed project\'s pictures as the resumed client\'s, with no saved library needed', () => {
    const { result, rerender } = renderHook(({ assets, cid }) => useAssetOwners(assets, cid), { initialProps: { assets: {} as never, cid: '' } })
    expect(result.current).toBeNull() // no saved client: nothing to tell apart
    rerender({ assets: { primaryLogo: asset('https://cdn.example/c-logo.png') } as never, cid: 'C' })
    expect([...(result.current ?? [])]).toEqual(['https://cdn.example/c-logo.png'])
  })
})
