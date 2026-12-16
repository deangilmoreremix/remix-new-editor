// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  faces: [] as Array<Array<{ x: number; y: number }>>,
  record: vi.fn(async () => new Blob(['v'], { type: 'video/webm' })),
  detectorCreated: vi.fn(),
}))

vi.mock('../../localAI/face/FaceTrackingEngine', async () => {
  const real = await vi.importActual<typeof import('../../localAI/face/FaceTrackingEngine')>('../../localAI/face/FaceTrackingEngine')
  return { ...real, createMediaPipeDetector: async () => { h.detectorCreated(); return { async detect() { return h.faces }, close() {} } } }
})
vi.mock('../../localAI/face/AudioToFaceEngine', async () => {
  const real = await vi.importActual<typeof import('../../localAI/face/AudioToFaceEngine')>('../../localAI/face/AudioToFaceEngine')
  return { ...real, fetchModelBytes: async () => new ArrayBuffer(8), createOrtRunner: async () => ({ async run() { return new Float32Array(60 * 52) }, async dispose() {} }) }
})
vi.mock('../../localAI/face/talkingPhoto', async () => {
  const real = await vi.importActual<typeof import('../../localAI/face/talkingPhoto')>('../../localAI/face/talkingPhoto')
  return { ...real, drawTalkingFrame: vi.fn(), recordTalkingPhoto: (...a: unknown[]) => h.record(...a) }
})
vi.mock('../../localAI/audio/decodeToMono', () => ({ decodeToMono: async () => ({ samples: new Float32Array(16000), sampleRate: 16000, durationSec: 1 }) }))
vi.mock('../../localAI/voice/useLocalVoice', () => ({
  useLocalVoice: () => ({ engine: null, state: { consent: true }, ensure: async () => ({ modelState: () => ({ consent: true }), prepare: async () => undefined, synthesize: async () => ({ samples: new Float32Array(24000), sampleRate: 24000 }) }) }),
}))

import { TalkingPhotoPanel } from '../TalkingPhotoPanel'

const face = (x: number, y: number, w: number, h2: number) => {
  const lm = Array.from({ length: 478 }, () => ({ x: x + w / 2, y: y + h2 / 2 }))
  const set = (i: number, fx: number, fy: number) => { lm[i] = { x: x + w * fx, y: y + h2 * fy } }
  set(234, 0, 0.5); set(454, 1, 0.5); set(1, 0.5, 0.55); set(10, 0.5, 0); set(152, 0.5, 1); set(61, 0.3, 0.75); set(291, 0.7, 0.75); set(13, 0.5, 0.72)
  return lm
}
const photo = () => new File(['x'], 'p.png', { type: 'image/png' })
const openPanel = () => { render(<TalkingPhotoPanel />); fireEvent.click(screen.getByTestId('talking-toggle')) }
const choose = async () => { fireEvent.click(screen.getByTestId('talking-consent')); fireEvent.change(screen.getByTestId('talking-photo-file'), { target: { files: [photo()] } }) }

beforeEach(() => {
  h.faces = [face(0.25, 0.2, 0.5, 0.6)]; h.record.mockClear(); h.detectorCreated.mockClear()
  ;(globalThis as { createImageBitmap?: unknown }).createImageBitmap = async () => ({ width: 400, height: 400 })
  HTMLCanvasElement.prototype.getContext = (() => ({ drawImage: vi.fn(), clearRect: vi.fn() })) as never
  window.confirm = vi.fn(() => true)
  URL.createObjectURL = vi.fn(() => 'blob:video')
})
afterEach(cleanup)

describe('TalkingPhotoPanel', () => {
  it('is collapsed, loads no model, and the photo input stays disabled until the person confirms permission', () => {
    render(<TalkingPhotoPanel />)
    expect(screen.queryByTestId('talking-consent')).toBeNull()
    fireEvent.click(screen.getByTestId('talking-toggle'))
    expect((screen.getByTestId('talking-photo-file') as HTMLInputElement).disabled).toBe(true)
    expect((screen.getByTestId('talking-run') as HTMLButtonElement).disabled).toBe(true)
    expect(h.detectorCreated).not.toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('talking-consent'))
    expect((screen.getByTestId('talking-photo-file') as HTMLInputElement).disabled).toBe(false)
  })

  it('finds the face, enables the run button and produces a downloadable video with the label burned in by the renderer', async () => {
    openPanel(); await choose()
    await waitFor(() => expect((screen.getByTestId('talking-run') as HTMLButtonElement).disabled).toBe(false))
    expect(screen.queryByTestId('talking-assess')).toBeNull()
    fireEvent.click(screen.getByTestId('talking-run'))
    await waitFor(() => expect(screen.getByTestId('talking-download')).toBeTruthy())
    expect(h.record).toHaveBeenCalledTimes(1)
    expect((screen.getByTestId('talking-download') as HTMLAnchorElement).download).toBe('talking-photo.webm')
  })

  it('says plainly when no face is found and does not let it run', async () => {
    h.faces = []
    openPanel(); await choose()
    await waitFor(() => expect(screen.getByTestId('talking-error').textContent).toMatch(/No face was found/))
    expect((screen.getByTestId('talking-run') as HTMLButtonElement).disabled).toBe(true)
  })

  it('blocks a face that is too small, with the reason', async () => {
    h.faces = [face(0.45, 0.45, 0.08, 0.1)]
    openPanel(); await choose()
    await waitFor(() => expect(screen.getByTestId('talking-assess').textContent).toMatch(/too small/))
    expect((screen.getByTestId('talking-run') as HTMLButtonElement).disabled).toBe(true)
  })

  it('offers a picker when several faces are present, the largest first', async () => {
    h.faces = [face(0.05, 0.1, 0.08, 0.1), face(0.4, 0.2, 0.5, 0.6)]
    openPanel(); await choose()
    await waitFor(() => expect(screen.getByTestId('talking-face')).toBeTruthy())
    expect([...(screen.getByTestId('talking-face') as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['1 (largest)', '2'])
    fireEvent.change(screen.getByTestId('talking-face'), { target: { value: '1' } })
    await waitFor(() => expect(screen.getByTestId('talking-assess').textContent).toMatch(/too small/)) // the small face fails its checks
  })

  it('states what it is and is not', () => {
    openPanel()
    expect(screen.getByTestId('talking-panel').textContent).toMatch(/not realistic lip sync/)
    expect(screen.getByTestId('talking-panel').textContent).toMatch(/AI-generated/)
    expect(screen.getByTestId('talking-panel').textContent).toMatch(/Apache-2.0/)
  })
})
