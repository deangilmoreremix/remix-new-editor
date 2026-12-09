// @vitest-environment jsdom
/**
 * Step 4 renders the overlay editor AND its own one-click fixes / safe-zone guides. Before the opt-out,
 * both copies showed on the live site (found by driving it in a real browser). The editor keeps its
 * copies by default (Advanced Editing mounts it directly) and drops them when Step 4 asks it to.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { OverlayEditor } from '../OverlayEditor'
import { createDefaultPreviewSettings } from '../../preview/presets'
import type { PreviewInputProps } from '../../preview/types'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))

const INPUT_PROPS: PreviewInputProps = {
  videoUrl: null,
  posterUrl: null,
  isImageSource: false,
  audioUrl: null,
  settings: createDefaultPreviewSettings(),
  brand: { businessName: 'Acme', headline: 'Hi', offer: '', cta: 'Book', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
}

function mount(showReviewPanels?: boolean): void {
  vi.mocked(useDemoPersonalize).mockImplementation(
    () =>
      ({
        previewSettings: createDefaultPreviewSettings(),
        updatePreviewLayer: vi.fn(),
        updatePreviewComposition: vi.fn(),
        resetPreviewLayout: vi.fn(),
        assets: {},
      }) as unknown as ReturnType<typeof useDemoPersonalize>,
  )
  render(<OverlayEditor inputProps={INPUT_PROPS} {...(showReviewPanels === undefined ? {} : { showReviewPanels })} />)
}

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function () {
    return { width: 960, height: 540, top: 0, left: 0, right: 960, bottom: 540, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  }
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('OverlayEditor review panels', () => {
  it('keeps the safe-zone guides by default (Advanced Editing)', () => {
    mount()
    expect(screen.queryAllByTestId('safe-zone-controls').length).toBe(1)
  })

  it('leaves the one-click fixes and safe-zone guides out when Step 4 supplies its own', () => {
    mount(false)
    expect(screen.queryAllByTestId('safe-zone-controls').length).toBe(0)
    expect(screen.queryAllByTestId('fix-center').length).toBe(0)
  })
})
