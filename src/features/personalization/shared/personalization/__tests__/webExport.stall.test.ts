// @vitest-environment jsdom
/**
 * A render that stops making frame progress must not leave the panel waiting forever: after RENDER_STALL_MS with no progress the
 * renderer is aborted (released) and the export fails with a plain-language message. Real progress keeps a slow render alive.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RENDER_STALL_MS, cancelActiveExport, createStallGuard, exportPersonalizedVideo, isExportActive, resetActiveExport } from '../webExport'
import { audioCodecPresets, makeInputProps, makeStubBlob, videoCodecPresets } from './_webRendererHarness'

const mocks = vi.hoisted(() => ({
  canRenderMediaOnWeb: vi.fn(),
  renderMediaOnWeb: vi.fn(),
  getEncodableVideoCodecs: vi.fn(),
  getEncodableAudioCodecs: vi.fn(),
}))
vi.mock('@remotion/web-renderer', () => ({
  canRenderMediaOnWeb: mocks.canRenderMediaOnWeb,
  renderMediaOnWeb: mocks.renderMediaOnWeb,
  getEncodableVideoCodecs: mocks.getEncodableVideoCodecs,
  getEncodableAudioCodecs: mocks.getEncodableAudioCodecs,
}))

// The export measures the mix with a lazily imported module; under fake timers that real import never settles, so it is stubbed here.
vi.mock('../localAI/audio/mixPlan', () => ({ withMixLimiter: async (settings: unknown) => ({ settings, result: null }) }))

beforeEach(() => {
  vi.useFakeTimers()
  resetActiveExport()
  vi.clearAllMocks()
  mocks.getEncodableVideoCodecs.mockImplementation(videoCodecPresets.full)
  mocks.getEncodableAudioCodecs.mockImplementation(audioCodecPresets.full)
  mocks.canRenderMediaOnWeb.mockResolvedValue({ canRender: true, issues: [] as unknown[] })
})
afterEach(() => { vi.useRealTimers() })

describe('stall guard', () => {
  it('stops a render that never reports progress, aborts the renderer and frees the slot', async () => {
    let seenSignal: AbortSignal | undefined
    // A renderer that hangs and ignores the abort: the guard must not depend on it settling.
    mocks.renderMediaOnWeb.mockImplementation(({ signal }: { signal: AbortSignal }) => { seenSignal = signal; return new Promise(() => {}) })
    const done = exportPersonalizedVideo({ inputProps: makeInputProps() })
    await vi.advanceTimersByTimeAsync(1000)
    expect(isExportActive()).toBe(true)
    await vi.advanceTimersByTimeAsync(RENDER_STALL_MS)
    const result = await done
    expect(result).toMatchObject({ ok: false, reason: 'render-failed' })
    expect((result as { error: string }).error).toMatch(/stopped making progress/i)
    expect(seenSignal?.aborted).toBe(true)
    expect(isExportActive()).toBe(false)
    // a new render may start straight away (not "busy", not "cancelled")
    mocks.renderMediaOnWeb.mockImplementation(async () => ({ getBlob: async () => makeStubBlob() }))
    expect((await exportPersonalizedVideo({ inputProps: makeInputProps() })).ok).toBe(true)
  })

  it('a render that keeps moving is not stopped, even when it takes longer than the limit in total', async () => {
    mocks.renderMediaOnWeb.mockImplementation(({ onProgress }: { onProgress: (p: { progress: number }) => void }) => new Promise((resolve) => {
      let step = 0
      const tick = setInterval(() => {
        step += 1
        onProgress({ progress: step / 10 })
        if (step === 10) { clearInterval(tick); resolve({ getBlob: async () => makeStubBlob() }) }
      }, RENDER_STALL_MS - 5_000)
    }))
    const done = exportPersonalizedVideo({ inputProps: makeInputProps() })
    await vi.advanceTimersByTimeAsync((RENDER_STALL_MS - 5_000) * 11)
    expect((await done).ok).toBe(true)
  })

  it('progress that does not advance does not keep it alive', async () => {
    mocks.renderMediaOnWeb.mockImplementation(({ onProgress }: { onProgress: (p: { progress: number }) => void }) => new Promise(() => {
      onProgress({ progress: 0.3 })
      setInterval(() => onProgress({ progress: 0.3 }), 10_000)
    }))
    const done = exportPersonalizedVideo({ inputProps: makeInputProps() })
    await vi.advanceTimersByTimeAsync(RENDER_STALL_MS + 15_000)
    expect(await done).toMatchObject({ ok: false, reason: 'render-failed' })
  })

  it('a person cancelling is still "cancelled", not a stall', async () => {
    mocks.renderMediaOnWeb.mockImplementation(({ signal }: { signal: AbortSignal }) => new Promise((_, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true })
    }))
    const done = exportPersonalizedVideo({ inputProps: makeInputProps() })
    await vi.advanceTimersByTimeAsync(1000)
    expect(cancelActiveExport()).toBe(true)
    expect(await done).toMatchObject({ ok: false, reason: 'cancelled' })
  })

  it('a renderer rejection is reported in plain language', async () => {
    mocks.renderMediaOnWeb.mockRejectedValue(new Error('Input has an unsupported or unrecognizable format.'))
    const result = await exportPersonalizedVideo({ inputProps: makeInputProps() })
    expect(result).toMatchObject({ ok: false, reason: 'render-failed' })
    expect((result as { error: string }).error).toMatch(/can't read this video/i)
  })
})

describe('createStallGuard', () => {
  it('fires once after the quiet period, and not at all once stopped', async () => {
    const onStall = vi.fn()
    const quiet = createStallGuard(1000, onStall)
    const rejected = vi.fn()
    quiet.promise.catch(rejected)
    await vi.advanceTimersByTimeAsync(999)
    expect(onStall).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2)
    expect(onStall).toHaveBeenCalledTimes(1)
    expect(rejected).toHaveBeenCalledTimes(1)
    const stopped = createStallGuard(1000, onStall)
    stopped.stop()
    await vi.advanceTimersByTimeAsync(5000)
    expect(onStall).toHaveBeenCalledTimes(1)
  })
})
