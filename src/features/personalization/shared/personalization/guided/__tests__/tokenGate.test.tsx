// @vitest-environment jsdom
/** A raw {{placeholder}} must never reach an approved or exported video, and the fixer only fills text the customer confirms. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

let mockCtx: Record<string, unknown>
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => mockCtx }))
vi.mock('../OverlayEditor', () => ({ OverlayEditor: () => null }))
vi.mock('../../preview/BeforeAfterPreview', () => ({ BeforeAfterPreview: () => null }))
vi.mock('../buildPreviewInput', () => ({ buildPreviewInput: () => ({ brand: { businessName: 'Acme', headline: '', offer: '', cta: '' } }) }))
vi.mock('../useLayoutQuality', () => ({ useLayoutQuality: () => ({ report: { blocksExport: false, issues: [] }, rightsNeedConfirmation: false }) }))
vi.mock('../LayoutQualityPanel', () => ({ LayoutQualityPanel: () => null }))
vi.mock('../RemoveBrandingControl', () => ({ RemoveBrandingControl: () => null }))
vi.mock('../ShapeExportPanel', () => ({ ShapeExportPanel: () => null }))
vi.mock('../ExtraFormatsExport', () => ({ ExtraFormatsExport: () => null }))
vi.mock('../AddDesignsPanel', () => ({ AddDesignsPanel: () => null }))
vi.mock('@ohb/lib/authConfig', () => ({ useAuthConfig: () => ({ apiKey: '', openaiKey: '', setApiKey: vi.fn(), setOpenAiKey: vi.fn() }) }))

const { StepPreviewApprove } = await import('../StepPreviewApprove')
const { TokenFixer } = await import('../SmartTools')

const layer = (id: string, text: string) => ({ id, kind: 'headline', visible: true, text, x: 0.1, y: 0.1, scale: 0.05, startFrame: 0, animationDelay: 0, opacity: 1 })
function makeCtx(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: null, access: 'anonymous', clientForm: {}, assets: {}, discoveredAssets: [],
    previewSettings: { layout: 'business-introduction', aspectRatio: '16:9', fps: 30, width: 1920, height: 1080, durationInFrames: 90, showEndCard: false, layers: [layer('h1', 'Hello {{firstname}}!')] },
    previewVideo: { url: '/media/demo.mp4', poster: null, title: 'Demo', kind: 'demo' },
    updatePreviewComposition: () => {}, updatePreviewLayer: vi.fn(), updateClientForm: vi.fn(), setPreviewLayout: () => {}, remotionDesignTemplates: [], activeRemotionDesignId: null,
    setRemotionDesign: () => {}, remotionDesignError: null, previewApproved: false, approvePersonalization: vi.fn(), createFinalVideo: vi.fn(async () => {}), cancelExport: () => {},
    apiKey: '', generation: null, result: null, mode: null, ...over,
  }
}
afterEach(() => cleanup())

describe('approval is blocked by a raw placeholder', () => {
  it('disables Approve and explains why', () => {
    mockCtx = makeCtx()
    render(<StepPreviewApprove />)
    const approve = screen.getByRole('button', { name: /Approve this personalization/ }) as HTMLButtonElement
    expect(approve.disabled).toBe(true)
    expect(approve.title).toMatch(/Fill or remove \{\{firstname\}\} first/)
    expect(screen.getByTestId('guided-token-blocked').textContent).toMatch(/\{\{firstname\}\} is still a raw placeholder/)
  })

  it('allows Approve once nothing is left raw', () => {
    mockCtx = makeCtx({ previewSettings: { ...(makeCtx().previewSettings as object), layers: [layer('h1', 'Hello there!')] } })
    render(<StepPreviewApprove />)
    expect((screen.getByRole('button', { name: /Approve this personalization/ }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.queryByTestId('guided-token-blocked')).toBeNull()
  })
})

describe('TokenFixer', () => {
  it('proposes a true fallback but changes nothing until Use is pressed', () => {
    mockCtx = makeCtx()
    render(<TokenFixer />)
    expect((screen.getByTestId('token-input') as HTMLInputElement).value).toBe('there')
    expect((mockCtx.updatePreviewLayer as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled()
    act(() => { fireEvent.click(screen.getByTestId('token-apply')) })
    expect(mockCtx.updatePreviewLayer).toHaveBeenCalledWith('h1', { text: 'Hello there!' })
  })

  it('never invents text for a placeholder it cannot know: the customer must type it', () => {
    mockCtx = makeCtx({ previewSettings: { ...(makeCtx().previewSettings as object), layers: [layer('h1', '{{discount}} off today')] } })
    render(<TokenFixer />)
    expect((screen.getByTestId('token-input') as HTMLInputElement).value).toBe('')
    expect((screen.getByTestId('token-apply') as HTMLButtonElement).disabled).toBe(true)
    act(() => { fireEvent.change(screen.getByTestId('token-input'), { target: { value: '20%' } }) })
    expect((screen.getByTestId('token-apply') as HTMLButtonElement).disabled).toBe(false)
  })

  it('also replaces the placeholder in the client details', () => {
    mockCtx = makeCtx({ clientForm: { businessName: 'Acme', offer: '{{firstname}}, book today' }, previewSettings: { ...(makeCtx().previewSettings as object), layers: [] } })
    render(<TokenFixer />)
    act(() => { fireEvent.click(screen.getByTestId('token-apply')) })
    expect(mockCtx.updateClientForm).toHaveBeenCalledWith({ businessName: 'Acme', offer: 'there, book today' })
  })

  it('renders nothing when there are no placeholders', () => {
    mockCtx = makeCtx({ previewSettings: { ...(makeCtx().previewSettings as object), layers: [layer('h1', 'Fine')] } })
    const { container } = render(<TokenFixer />)
    expect(container.innerHTML).toBe('')
  })
})
