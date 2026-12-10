// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { VideoDemo } from '@ohb/data/types'
import { RecommendedForBusiness } from '../RecommendedForBusiness'
import type { TemplateMatch } from '../templateMatch'

const match = (id: string, over: Partial<TemplateMatch> = {}): TemplateMatch => ({
  id, demo: { title: `Clip ${id}` } as VideoDemo, score: 60, reasons: ['Made for Restaurants & Food'],
  supports: ['Your name, headline and call to action as text'], missing: [], limitations: [], ...over,
})
const props = { businessName: 'Bella', selectedUrl: '/v/a.mp4', videoSrcFor: (id: string) => `/v/${id}.mp4`, posterFor: () => '', onPick: vi.fn() }

afterEach(cleanup)

describe('RecommendedForBusiness', () => {
  it('shows the reasons, what it can carry, what is missing and the limits', () => {
    render(<RecommendedForBusiness {...props} matches={[match('b', { missing: ['Product photos (none found yet)'], limitations: ['Not checked yet for logos or watermarks'] })]} />)
    expect(screen.getByText('Recommended for Bella')).toBeTruthy()
    expect(screen.getByText('Made for Restaurants & Food')).toBeTruthy()
    expect(screen.getByTestId('recommended-supports-b').textContent).toMatch(/Can carry/)
    expect(screen.getByTestId('recommended-missing-b').textContent).toMatch(/none found yet/)
    expect(screen.getByTestId('recommended-limits-b').textContent).toMatch(/Not checked/)
  })

  it('only picks when asked, and never marks the current video as pickable again', () => {
    const onPick = vi.fn()
    render(<RecommendedForBusiness {...props} onPick={onPick} matches={[match('a'), match('b')]} />)
    expect(onPick).not.toHaveBeenCalled()
    expect(screen.queryByTestId('recommended-use-a')).toBeNull() // already selected
    fireEvent.click(screen.getByTestId('recommended-use-b'))
    expect(onPick).toHaveBeenCalledWith('b')
  })

  it('says there is no close match when the business is known but nothing fits, and stays silent when nothing is known', () => {
    const { rerender } = render(<RecommendedForBusiness {...props} matches={[]} hasSignal />)
    expect(screen.getByTestId('recommended-none').textContent).toMatch(/No video in the library is a close match/)
    rerender(<RecommendedForBusiness {...props} matches={[]} hasSignal={false} />)
    expect(screen.queryByTestId('recommended-none')).toBeNull()
    expect(screen.queryByTestId('recommended-templates')).toBeNull()
  })
})
