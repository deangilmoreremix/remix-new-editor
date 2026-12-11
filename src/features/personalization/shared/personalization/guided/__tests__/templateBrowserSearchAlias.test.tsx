// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { listRemotionDesignTemplates } from '../../templates'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { PersonalizationTemplateBrowser } from '../PersonalizationTemplateBrowser'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

function setup() {
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({
    previewSettings: createDefaultPreviewSettings(), setPreviewLayout: vi.fn(), source: null, previewVideo: null, clientForm: {}, assets: {},
    remotionDesignTemplates: listRemotionDesignTemplates(), activeRemotionDesignId: null, setRemotionDesign: vi.fn(), remotionDesignError: null,
  }) as unknown as ReturnType<typeof useDemoPersonalize>)
  return render(<PersonalizationTemplateBrowser designsOnly />)
}

describe('gallery search keeps the old category names', () => {
  const search = (text: string) => {
    fireEvent.change(screen.getByPlaceholderText(/Search by name or category/), { target: { value: text } })
    return screen.queryAllByTestId('personalization-template-card').length
  }
  it('finds every promo design by its old tab name, "calls to action"', () => {
    setup()
    const promoDesigns = listRemotionDesignTemplates().filter((d) => d.category === 'promo-cta').length
    expect(promoDesigns).toBeGreaterThan(0)
    expect(search('calls to action')).toBeGreaterThanOrEqual(promoDesigns)
  })
  it('finds nothing for a phrase no design has', () => {
    setup()
    expect(search('zzzz-no-such-design')).toBe(0)
    expect(screen.getByText(/No templates match that search/)).toBeTruthy()
  })
})
