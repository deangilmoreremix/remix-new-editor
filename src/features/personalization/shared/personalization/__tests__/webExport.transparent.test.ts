// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { exportPersonalizedVideo, resetActiveExport } from '../webExport'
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


describe('exportPersonalizedVideo transparent (WebM with alpha)', () => {
  it('forces VP9/WebM, tells the capability check and the renderer, and marks the composition transparent', async () => {
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), transparent: true })
    expect(res.ok).toBe(true)
    const call = mocks.renderMediaOnWeb.mock.calls[0][0]
    expect(call.transparent).toBe(true)
    expect(call.container).toBe('webm')
    expect(call.videoCodec).toBe('vp9')
    expect(call.inputProps.transparent).toBe(true)
    expect(mocks.canRenderMediaOnWeb.mock.calls[0][0].transparent).toBe(true)
  })
  it('default passes nothing transparent', async () => {
    await exportPersonalizedVideo({ inputProps: makeInputProps() })
    const call = mocks.renderMediaOnWeb.mock.calls[0][0]
    expect(call.transparent).toBeUndefined()
    expect(call.inputProps.transparent).toBeUndefined()
  })
  it('refuses H.264 with a clear reason before rendering anything', async () => {
    const res = await exportPersonalizedVideo({ inputProps: makeInputProps(), transparent: true, videoCodec: 'h264' })
    expect(res.ok).toBe(false)
    if (!res.ok) { expect(res.reason).toBe('unsupported-codec'); expect(res.error).toMatch(/no alpha/i) }
    expect(mocks.renderMediaOnWeb).not.toHaveBeenCalled()
  })
})
