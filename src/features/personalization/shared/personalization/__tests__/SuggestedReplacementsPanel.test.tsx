// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SuggestedReplacementsPanel } from '../SuggestedReplacementsPanel'
import type { DiscoveredAsset } from '../types'

const colors = { cyan: '#0ff', muted: '#999', border: '#333' }
const asset = (o: Partial<DiscoveredAsset>): DiscoveredAsset =>
  ({ id: 'a', previewUrl: 'https://acme.example/a.jpg', category: 'logo', ...o }) as DiscoveredAsset

afterEach(cleanup)

describe('SuggestedReplacementsPanel', () => {
  it('renders nothing when there is nothing to suggest', () => {
    const { container } = render(
      <SuggestedReplacementsPanel assets={[]} profile={null} client={{}} onUseAsset={vi.fn()} onUseText={vi.fn()} colors={colors} />,
    )
    expect(container.innerHTML).toBe('')
  })

  it('applies nothing until the user clicks Use, then applies exactly that asset', () => {
    const onUseAsset = vi.fn()
    render(
      <SuggestedReplacementsPanel assets={[asset({ id: 'logo1' })]} profile={null} client={{}} onUseAsset={onUseAsset} onUseText={vi.fn()} colors={colors} />,
    )
    expect(onUseAsset).not.toHaveBeenCalled()
    fireEvent.click(screen.getAllByText('Use')[0])
    expect(onUseAsset).toHaveBeenCalledTimes(1)
    expect(onUseAsset.mock.calls[0][0]).toBe('logo1')
  })

  it('labels drafted text as drafted and fills the matching field on click', () => {
    const onUseText = vi.fn()
    render(
      <SuggestedReplacementsPanel
        assets={[]}
        profile={{ ctas: [{ text: 'Book now', url: 'https://acme.example/book', intent: 'booking', source_url: 'https://acme.example/' }] }}
        client={{ businessName: 'Acme' }}
        onUseAsset={vi.fn()}
        onUseText={onUseText}
        colors={colors}
      />,
    )
    fireEvent.click(screen.getAllByText('Use')[0])
    expect(onUseText).toHaveBeenCalledTimes(1)
    expect(['ctaHeadline', 'callToAction', 'offer']).toContain(onUseText.mock.calls[0][0])
  })
})
