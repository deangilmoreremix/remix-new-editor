// @vitest-environment jsdom
/**
 * When the branded render fails, the panel must say so where the person can see it (an alert, scrolled into view) and offer
 * "Try again". It used to be a small line far below the buttons that was easy to miss.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../ExtraFormatsExport', () => ({ ExtraFormatsExport: () => null }))
vi.mock('../ShapeExportPanel', () => ({ ShapeExportPanel: () => null }))

import { StepPreviewApprove } from '../StepPreviewApprove'

URL.createObjectURL = vi.fn(() => 'blob:http://localhost/test')
URL.revokeObjectURL = vi.fn()

afterEach(() => {
  cleanup()
  for (const key of Object.keys(ctx)) delete ctx[key]
})

const setup = (overrides: Record<string, unknown> = {}) => Object.assign(ctx, {
  source: { id: 's', title: 'S', mediaType: 'video', originalPrompt: 'p', sourceMedia: null, poster: null, fullPrompt: 'p', shortPrompt: 'p', sourceType: 'landing-demo' },
  access: 'authenticated',
  clientForm: {},
  assets: {},
  previewSettings: { layout: 'business-introduction', layers: [], brandColors: { primary: '#222', secondary: '#888', accent: '#0ff' }, aspectRatio: '16:9', fps: 30, durationInFrames: 90, width: 1920, height: 1080 },
  previewVideo: null,
  updatePreviewComposition: vi.fn(),
  setPreviewLayout: vi.fn(),
  previewApproved: true,
  approvalStale: false,
  approvePersonalization: vi.fn(),
  createFinalVideo: vi.fn(async () => {}),
  cancelExport: vi.fn(),
  setViewMode: vi.fn(),
  setAdvancedTab: vi.fn(),
  setAdvancedSection: vi.fn(),
  apiKey: 'test-key',
  generation: { status: 'idle' },
  result: null,
  mode: null,
  ...overrides,
})
const confirmLicence = async () => { const box = screen.queryByTestId('guided-rights-confirm')?.querySelector('input') as HTMLInputElement | null; if (box) await act(async () => { box.click() }) }

describe('render failure panel', () => {
  it('shows the failure as an alert with a Try again button that renders again', async () => {
    const scroll = vi.fn()
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { configurable: true, writable: true, value: scroll })
    const message = "Your browser can't read this video. Choose a different video and try again."
    setup({ generation: { status: 'error', progress: 0, progressMessage: '', errorMessage: message, source: 'branded-render' } })
    render(<StepPreviewApprove />)
    await confirmLicence()
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toContain(message)
    expect(alert.textContent).toMatch(/couldn't be rendered/)
    expect(scroll).toHaveBeenCalled()
    const retry = screen.getByTestId('render-retry') as HTMLButtonElement
    expect(retry.disabled).toBe(false)
    await act(async () => { fireEvent.click(retry) })
    expect(ctx.createFinalVideo).toHaveBeenCalledWith({ path: 'branded-render' })
  })

  it('offers no retry for an AI generation error, and shows nothing when idle', () => {
    setup({ generation: { status: 'error', progress: 0, progressMessage: '', errorMessage: 'Generation failed' } })
    render(<StepPreviewApprove />)
    expect(screen.getByRole('alert').textContent).toContain('Generation failed')
    expect(screen.queryByTestId('render-retry')).toBeNull()
    cleanup()
    setup()
    render(<StepPreviewApprove />)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
