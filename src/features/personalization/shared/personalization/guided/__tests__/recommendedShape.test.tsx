// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { RecommendedForBusiness } from '../RecommendedForBusiness'
import type { TemplateMatch } from '../templateMatch'

const match = { id: 'lib:1', demo: { title: 'Pizza', aspectRatio: '16:9' }, score: 60, reasons: ['Made for restaurants'], supports: [], missing: [], limitations: [], level: 'niche' } as unknown as TemplateMatch
const props = { matches: [match], businessName: 'Pizza Place', selectedUrl: null, videoSrcFor: () => '/v.mp4', posterFor: () => '/p.jpg', onPick: vi.fn() }

afterEach(cleanup)

describe('video shape choice', () => {
  it('offers Any plus the four shapes and reports the person’s choice', () => {
    const onShape = vi.fn()
    render(<RecommendedForBusiness {...props} shape="" onShape={onShape} />)
    const select = screen.getByTestId('recommended-shape') as HTMLSelectElement
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual(['Any', '16:9', '9:16', '1:1', '4:5'])
    expect(select.value).toBe('')
    fireEvent.change(select, { target: { value: '9:16' } })
    expect(onShape).toHaveBeenCalledWith('9:16')
  })
  it('shows no shape control when the parent does not handle it', () => {
    render(<RecommendedForBusiness {...props} />)
    expect(screen.queryByTestId('recommended-shape')).toBeNull()
  })
})
