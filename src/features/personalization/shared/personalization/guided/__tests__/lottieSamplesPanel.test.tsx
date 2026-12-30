// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { defaultLottieClip } from '../../preview/lottie'
import { LOTTIE_SAMPLES } from '../../preview/lottieSamples'
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { LottiePanel } from '../LottiePanel'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
afterEach(() => { cleanup(); vi.restoreAllMocks() })

const setup = (extra: Record<string, unknown> = {}) => {
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({ previewSettings: { ...createDefaultPreviewSettings(), ...extra }, updatePreviewComposition: update }) as unknown as ReturnType<typeof useDemoPersonalize>)
  return update
}

describe('Lottie samples and brand colours', () => {
  it('adds a first-party sample as a clip', () => {
    const update = setup()
    render(<LottiePanel />)
    fireEvent.click(screen.getByTestId('lottie-toggle-panel'))
    fireEvent.click(screen.getByTestId('lottie-sample-sample-spinner'))
    const clip = update.mock.calls.at(-1)![0].lotties[0]
    expect(clip.name).toBe('Spinner')
    expect(screen.getByTestId('lottie-message').textContent).toMatch(/checked in a downloaded video/)
  })
  it('saves a replaced colour on the clip and offers reset', () => {
    const clip = defaultLottieClip('c1', 'Pulse', LOTTIE_SAMPLES[0].build())
    const update = setup({ lotties: [clip] })
    render(<LottiePanel selectedId="c1" />)
    fireEvent.change(screen.getByTestId('lottie-color-2563eb'), { target: { value: '#ff0000' } })
    expect(update.mock.calls.at(-1)![0].lotties[0].colors).toEqual({ '#2563eb': '#ff0000' })
  })
})
