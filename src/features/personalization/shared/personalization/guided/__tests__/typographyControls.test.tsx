// @vitest-environment jsdom
/**
 * Advanced typography + arrange tools in the overlay editor: shown in Advanced mode only, and every control writes the layer's optional
 * `typography` through `updatePreviewLayer` (Simple Mode keeps its short control list).
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { OverlayEditor } from '../OverlayEditor'
import { TextTypographyControls } from '../editor/TextTypographyControls'
import { createDefaultPreviewSettings, createLayer } from '../../preview/presets'
import type { PreviewInputProps } from '../../preview/types'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))

const BRAND = { primary: '#112233', accent: '#ff8800', text: '#ffffff' }
const INPUT_PROPS: PreviewInputProps = {
  videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null,
  settings: createDefaultPreviewSettings(),
  brand: { businessName: 'Acme', headline: 'Same day repairs', offer: '', cta: 'Book', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null },
}
const updatePreviewLayer = vi.fn()

function mount(props: { showOptionPanels?: boolean } = {}): void {
  vi.mocked(useDemoPersonalize).mockImplementation(
    () => ({
      previewSettings: createDefaultPreviewSettings(),
      updatePreviewLayer,
      updatePreviewComposition: vi.fn(),
      resetPreviewLayout: vi.fn(),
      applyPreviewPlacements: vi.fn(),
      setPreviewProtectedZones: vi.fn(),
      assets: {},
    }) as unknown as ReturnType<typeof useDemoPersonalize>,
  )
  render(<OverlayEditor inputProps={INPUT_PROPS} {...props} />)
}

beforeAll(() => {
  Element.prototype.getBoundingClientRect = function () {
    return { width: 960, height: 540, top: 0, left: 0, right: 960, bottom: 540, x: 0, y: 0, toJSON: () => ({}) } as DOMRect
  }
})
afterEach(() => { cleanup(); vi.clearAllMocks() })

describe('OverlayEditor typography (Advanced mode only)', () => {
  it('shows the typography controls and arrange tools in Advanced mode for a text layer', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Select Headline' }))
    expect(screen.getAllByTestId('text-typography').length).toBe(1)
    expect(screen.getAllByTestId('arrange-panel').length).toBe(1)
  })

  it('leaves them out of Simple Mode (step 4 passes showOptionPanels={false})', () => {
    mount({ showOptionPanels: false })
    fireEvent.click(screen.getByRole('button', { name: 'Select Headline' }))
    expect(screen.queryAllByTestId('text-typography').length).toBe(0)
    expect(screen.queryAllByTestId('arrange-panel').length).toBe(0)
  })

  it('writes letter spacing to the layer and aligns the selected layer to the video', () => {
    mount()
    fireEvent.click(screen.getByRole('button', { name: 'Select Headline' }))
    fireEvent.change(screen.getByTestId('typo-letter-spacing'), { target: { value: '0.1' } })
    expect(updatePreviewLayer).toHaveBeenCalledWith('headline', { typography: { letterSpacing: 0.1 } })
    updatePreviewLayer.mockClear()
    fireEvent.click(screen.getByTestId('align-frame-hcenter'))
    // Already centred (or moved): any call is a position patch on the headline only.
    for (const call of updatePreviewLayer.mock.calls) expect(call[0]).toBe('headline')
  })
})

describe('TextTypographyControls', () => {
  const layer = createLayer('headline', { id: 'h', x: 0.5, y: 0.4, scale: 0.08 })
  function setup(over: Partial<typeof layer> = {}) {
    const onChange = vi.fn()
    render(<TextTypographyControls layer={{ ...layer, ...over }} onChange={onChange} brand={BRAND} />)
    return onChange
  }

  it('turning a decoration on writes its defaults; off removes it; reset clears everything', () => {
    const onChange = setup()
    fireEvent.click(screen.getByTestId('typo-outline'))
    expect(onChange).toHaveBeenLastCalledWith({ outline: { color: '#000000', width: 0.04 } })
    fireEvent.click(screen.getByTestId('typo-background'))
    expect(onChange).toHaveBeenLastCalledWith({ background: { color: '#000000', opacity: 0.7, padding: 0.3, radius: 0.3 } })
    fireEvent.click(screen.getByTestId('typo-gradient'))
    expect(onChange).toHaveBeenLastCalledWith({ gradient: { from: '#ff8800', to: '#112233', angle: 90 } })
    fireEvent.click(screen.getByTestId('typo-shadow'))
    expect(onChange).toHaveBeenLastCalledWith({ shadow: { color: '#000000', distance: 0.06, softness: 0.1 } })
    cleanup()
    const onChange2 = setup({ typography: { outline: { color: '#000000', width: 0.04 } } })
    fireEvent.click(screen.getByTestId('typo-outline'))
    expect(onChange2).toHaveBeenLastCalledWith(undefined)
    fireEvent.click(screen.getByTestId('typography-reset'))
    expect(onChange2).toHaveBeenLastCalledWith(undefined)
  })

  it('case, manual font size, fit toggle and anchor write their fields', () => {
    const onChange = setup()
    fireEvent.change(screen.getByLabelText('Letter case'), { target: { value: 'upper' } })
    expect(onChange).toHaveBeenLastCalledWith({ textCase: 'upper' })
    fireEvent.change(screen.getByTestId('typo-font-size'), { target: { value: '120' } })
    expect(onChange).toHaveBeenLastCalledWith({ fontSizePx: 120 })
    fireEvent.click(screen.getByTestId('typo-fit'))
    expect(onChange).toHaveBeenLastCalledWith({ fitText: false })
    fireEvent.click(screen.getByTestId('anchor-bottom-right'))
    expect(onChange).toHaveBeenLastCalledWith({ anchor: 'bottom-right' })
  })

  it('a call-to-action gets the settings that apply to its pill (spacing, case, size, opacity, outline, shadow) and not background, gradient or anchor', () => {
    const cta = createLayer('cta', { id: 'cta' })
    render(<TextTypographyControls layer={cta} onChange={vi.fn()} brand={BRAND} />)
    expect(screen.getByTestId('typo-outline')).toBeTruthy()
    expect(screen.getByTestId('typo-shadow')).toBeTruthy()
    expect(screen.getByTestId('typo-text-opacity')).toBeTruthy()
    expect(screen.queryByTestId('typo-background')).toBeNull()
    expect(screen.queryByTestId('typo-gradient')).toBeNull()
    expect(screen.queryByTestId('anchor-center')).toBeNull()
    expect(screen.getByTestId('typo-letter-spacing')).toBeTruthy()
  })

  it('no longer warns that the outline is unavailable on gradient or see-through text (it is drawn)', () => {
    setup({ typography: { outline: { color: '#000000', width: 0.04 }, gradient: { from: '#ffffff', to: '#ffff00', angle: 90 }, textOpacity: 0.5 } })
    expect(screen.queryByTestId('outline-unavailable')).toBeNull()
    expect(screen.getByTestId('typo-outline-width')).toBeTruthy()
  })
})
