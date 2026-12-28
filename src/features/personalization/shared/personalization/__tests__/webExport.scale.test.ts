// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { exportPersonalizedVideo, exportScaleForResolution, resetActiveExport } from '../webExport'
import { audioCodecPresets, makeInputProps, makeStubBlob, videoCodecPresets } from './_webRendererHarness'

const mocks = vi.hoisted(() => ({ canRenderMediaOnWeb: vi.fn(), renderMediaOnWeb: vi.fn(), getEncodableVideoCodecs: vi.fn(), getEncodableAudioCodecs: vi.fn() }))
vi.mock('@remotion/web-renderer', () => ({ canRenderMediaOnWeb: mocks.canRenderMediaOnWeb, renderMediaOnWeb: mocks.renderMediaOnWeb, getEncodableVideoCodecs: mocks.getEncodableVideoCodecs, getEncodableAudioCodecs: mocks.getEncodableAudioCodecs }))

beforeEach(() => {
  resetActiveExport(); vi.clearAllMocks()
  mocks.getEncodableVideoCodecs.mockImplementation(videoCodecPresets.full)
  mocks.getEncodableAudioCodecs.mockImplementation(audioCodecPresets.full)
  mocks.canRenderMediaOnWeb.mockResolvedValue({ canRender: true, issues: [] as unknown[] })
  mocks.renderMediaOnWeb.mockImplementation(async () => ({ getBlob: async () => makeStubBlob() }))
})

describe('exportScaleForResolution', () => {
  it('maps the shorter side to 720 / 1080 and never enlarges', () => {
    expect(exportScaleForResolution({ width: 1920, height: 1080 }, '720p') * 1920).toBeCloseTo(1280, 6)
    expect(exportScaleForResolution({ width: 1080, height: 1920 }, '720p') * 1920).toBeCloseTo(1280, 6)
    expect(exportScaleForResolution({ width: 1080, height: 1350 }, '720p') * 1350).toBeCloseTo(900, 6)
    expect(exportScaleForResolution({ width: 1920, height: 1080 }, '1080p')).toBe(1)
    expect(exportScaleForResolution({ width: 1280, height: 720 }, '1080p')).toBe(1)
  })
})

describe('exportPersonalizedVideo scale', () => {
  it('default keeps the full size and passes no scale to the renderer', async () => {
    await exportPersonalizedVideo({ inputProps: makeInputProps() })
    const call = mocks.renderMediaOnWeb.mock.calls[0][0]
    expect(call.scale).toBeUndefined()
  })
  it('passes the scale to the renderer and the capability check, and keeps the composition at its own size', async () => {
    const props = makeInputProps()
    const res = await exportPersonalizedVideo({ inputProps: props, scale: 2 / 3 })
    expect(res.ok).toBe(true)
    const call = mocks.renderMediaOnWeb.mock.calls[0][0]
    expect(call.scale).toBeCloseTo(2 / 3, 6)
    expect(call.composition.width).toBe(props.settings.width)
    expect(mocks.canRenderMediaOnWeb.mock.calls[0][0].scale).toBeCloseTo(2 / 3, 6)
  })
  it('ignores a nonsense scale (NaN, 0, negative) and caps at 1', async () => {
    for (const bad of [Number.NaN, 0, -1, 5]) {
      mocks.renderMediaOnWeb.mockClear()
      await exportPersonalizedVideo({ inputProps: makeInputProps(), scale: bad })
      expect(mocks.renderMediaOnWeb.mock.calls[0][0].scale).toBeUndefined()
    }
  })
})

describe('exportPersonalizedVideo videoBitrate (quality preset)', () => {
  it('default passes none; a preset reaches both the capability check and the renderer; garbage is dropped', async () => {
    await exportPersonalizedVideo({ inputProps: makeInputProps() })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0].videoBitrate).toBeUndefined()
    mocks.renderMediaOnWeb.mockClear(); mocks.canRenderMediaOnWeb.mockClear()
    await exportPersonalizedVideo({ inputProps: makeInputProps(), videoBitrate: 'low' })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0].videoBitrate).toBe('low')
    expect(mocks.canRenderMediaOnWeb.mock.calls[0][0].videoBitrate).toBe('low')
    mocks.renderMediaOnWeb.mockClear()
    await exportPersonalizedVideo({ inputProps: makeInputProps(), videoBitrate: 'ultra' as never })
    expect(mocks.renderMediaOnWeb.mock.calls[0][0].videoBitrate).toBeUndefined()
  })
  it('an unsupported WebM request is refused with the alternative named, before anything renders', async () => {
    mocks.getEncodableVideoCodecs.mockImplementation(videoCodecPresets.h264Only)
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), videoCodec: 'vp9' })
    expect(res).toMatchObject({ ok: false, reason: 'unsupported-codec' })
    expect((res as { error: string }).error).toMatch(/cannot encode WebM \(VP9\)\. Supported alternative: MP4 \(H\.264\)/)
    expect(mocks.renderMediaOnWeb).not.toHaveBeenCalled()
  })
})
