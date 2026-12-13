// @vitest-environment jsdom
// The panel as the modal mounts it: it reads the chosen video and the profile from the personalization context, and "Send to Smart Speech"
// goes through the real useSpokenLine hook into the Smart Speech window's open call.
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { assembleIndex, makeRecord, type StoredAnalysis } from '../../localAI/analysis/analysisRecord'

const ctx: Record<string, unknown> = {}
vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: () => ctx }))
vi.mock('../buildPreviewInput', () => ({ buildPreviewInput: () => ({ videoUrl: 'blob:chosen-video', isImageSource: false }) }))
const open = vi.hoisted(() => vi.fn())
vi.mock('../../../../../../lib/editor/agent/smartSpeechModal.js', () => ({ openSmartSpeechModal: open }))
vi.mock('../../../../../../lib/editor/agent/audioGen.js', () => ({ generateAudio: vi.fn(), probeDuration: vi.fn() }))
vi.mock('../../../../../../lib/apiKeyManager.js', () => ({ apiKeyManager: {} }))
vi.mock('../../../../../../components/personalize/tokenSchema.js', () => ({ TOKEN_DEFS: [], resolveTokensInText: (t: string) => t }))
vi.mock('../../localAI/engine', () => ({ isModelCached: vi.fn(async () => true), modelInfo: vi.fn(async () => ({ sizeMB: 40 })), recordWhisperConsent: vi.fn() }))
vi.mock('../../localAI/analysis/sourceKey', () => ({ sourceKeyOf: vi.fn(async () => 'hash-1') }))
const seeded = vi.hoisted(() => ({ rec: null as StoredAnalysis | null }))
vi.mock('../../localAI/analysis/indexCache', () => ({
  analysisStore: () => ({ get: async () => seeded.rec ?? undefined, put: async () => undefined, delete: async () => undefined, list: async () => [] }),
}))
import { VideoAnalyzerPanel } from '../VideoAnalyzerPanel'

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = vi.fn(async () => new Response(new Blob(['video']))) as never
})
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks() })
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 30)) })

describe('Analyze video panel in the Personalization Modal', () => {
  it('shows a remembered analysis for the chosen video, writes the profile’s verified facts into its scenes, and sends a line to Smart Speech', async () => {
    const meta = { sourceKey: 'hash-1', durationSec: 8, width: 640, height: 360, hasAudio: true }
    seeded.rec = makeRecord(meta, { shots: [{ index: 0, startSec: 0, endSec: 4, keyFrameSec: 2, confidence: 1 }, { index: 1, startSec: 4, endSec: 8, keyFrameSec: 6, confidence: 1 }], thumbs: [], silences: [{ startSec: 0, endSec: 8 }], ocr: null, words: null, descriptions: null, framesSampled: 16, edited: false })
    expect(assembleIndex(meta, seeded.rec.raw).scenes).toHaveLength(2)
    Object.assign(ctx, {
      clientForm: { businessName: 'Sweet Wick', location: 'Dallas', callToAction: 'Order today', website: 'sweetwick.example' },
      previewVideo: null, previewSettings: { fps: 30, durationInFrames: 240, audioTracks: [], layers: [] }, motionTemplate: null, discoveredProfile: null, addAudioTrack: vi.fn(),
    })
    const el = document.createElement('div'); document.body.appendChild(el)
    act(() => { createRoot(el).render(<VideoAnalyzerPanel />) }); await flush()
    expect(el.querySelector('[data-testid="video-analyzer"]')).not.toBeNull()
    const scripts = [...el.querySelectorAll('[data-testid="va-script"]')] as HTMLTextAreaElement[]
    expect(scripts.map((s) => s.value)).toEqual(['Welcome to Sweet Wick in Dallas.', 'Order today. Visit sweetwick.example.'])
    act(() => { (el.querySelectorAll('[data-testid="va-speak"]')[1] as HTMLElement).click() })
    expect(open).toHaveBeenCalledTimes(1)
    expect(open.mock.calls[0][0]).toMatchObject({ initialProvider: 'local', initialText: 'Order today. Visit sweetwick.example.' })
  })
})
