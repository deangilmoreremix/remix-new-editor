// @vitest-environment jsdom
/**
 * The viewing-only picture/caption/cover changes reach a downloaded file ONLY when the person opted in, and then only
 * in their sanitised form. By default the file is exactly the project's design.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { exportPersonalizedVideo } from '../webExport'
import { audioCodecPresets, makeInputProps, makeStubBlob, videoCodecPresets } from './_webRendererHarness'
import { getIncludedViewerOverride, setIncludedViewerOverride, withIncludedViewerAdjustments } from '../preview/viewerAdjustStore'

const mocks = vi.hoisted(() => ({
  canRenderMediaOnWeb: vi.fn(), renderMediaOnWeb: vi.fn(), getEncodableVideoCodecs: vi.fn(), getEncodableAudioCodecs: vi.fn(),
}))
vi.mock('@remotion/web-renderer', () => ({ ...mocks }))

const withOverride = (viewerOverride: unknown) => ({ ...makeInputProps(), viewerOverride }) as never
const rendered = () => (mocks.renderMediaOnWeb.mock.calls.at(-1)?.[0] as { inputProps: Record<string, unknown>; composition: { defaultProps: Record<string, unknown> } })

beforeEach(() => {
  vi.clearAllMocks()
  setIncludedViewerOverride(null)
  mocks.getEncodableVideoCodecs.mockImplementation(videoCodecPresets.full)
  mocks.getEncodableAudioCodecs.mockImplementation(audioCodecPresets.full)
  mocks.canRenderMediaOnWeb.mockResolvedValue({ canRender: true, issues: [] })
  mocks.renderMediaOnWeb.mockImplementation(async () => ({ getBlob: async () => makeStubBlob() }))
})

describe('download with viewing changes', () => {
  const adjustments = { pictureCss: 'brightness(120%) contrast(110%)', captions: { sizeScale: 2, color: '#ff0000' }, cover: { on: true, mode: 'blur' as const, top: 0.8, height: 0.15 } }

  it('by default the file never contains them, even if they are passed in', async () => {
    await exportPersonalizedVideo({ inputProps: withOverride(adjustments) })
    expect(rendered().inputProps).not.toHaveProperty('viewerOverride')
    expect(rendered().composition.defaultProps).not.toHaveProperty('viewerOverride')
  })
  it('when opted in they are included, sanitised (cover becomes a solid bar)', async () => {
    await exportPersonalizedVideo({ inputProps: withOverride(adjustments), applyViewerAdjustments: true })
    expect(rendered().inputProps.viewerOverride).toEqual({
      pictureCss: 'brightness(120%) contrast(110%)',
      captions: { sizeScale: 2, color: '#ff0000' },
      cover: { on: true, mode: 'solid', top: 0.8, height: 0.15 },
    })
  })
  it('opted in, anything that is not a known value is dropped (no arbitrary CSS or colours)', async () => {
    await exportPersonalizedVideo({
      inputProps: withOverride({ pictureCss: 'url(https://evil.test/x)', captions: { color: 'red; background:url(x)', sizeScale: 99, evil: 1 }, extra: 'x' }),
      applyViewerAdjustments: true,
    })
    expect(rendered().inputProps.viewerOverride).toEqual({ captions: { sizeScale: 3 } })
  })
  it('opted in with nothing to include behaves exactly like a normal export', async () => {
    await exportPersonalizedVideo({ inputProps: withOverride({}), applyViewerAdjustments: true })
    expect(rendered().inputProps).not.toHaveProperty('viewerOverride')
  })
})

describe('the included-adjustments store', () => {
  it('is empty by default, so a download is the design', () => {
    expect(getIncludedViewerOverride()).toBeNull()
    expect(withIncludedViewerAdjustments({ a: 1 })).toEqual({ props: { a: 1 }, apply: false })
  })
  it('holds only the sanitised changes the player published, and clears', () => {
    setIncludedViewerOverride({ pictureCss: 'sepia(50%)', cover: { on: true } })
    const r = withIncludedViewerAdjustments({ a: 1 })
    expect(r.apply).toBe(true)
    expect(r.props).toMatchObject({ a: 1, viewerOverride: { pictureCss: 'sepia(50%)', cover: { on: true, mode: 'solid' } } })
    setIncludedViewerOverride(null)
    expect(getIncludedViewerOverride()).toBeNull()
  })
})
