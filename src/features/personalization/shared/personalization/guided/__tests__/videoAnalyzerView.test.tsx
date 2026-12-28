// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { StoredAnalysis } from '../../localAI/analysis/analysisRecord'
import type { AnalysisStore } from '../../localAI/analysis/indexCache'
import type { PipelineDeps } from '../../localAI/analysis/analysisPipeline'

const cached = vi.hoisted(() => ({ value: false }))
vi.mock('../../localAI/engine', () => ({
  isModelCached: vi.fn(async () => cached.value),
  modelInfo: vi.fn(async (k: string) => ({ sizeMB: k === 'whisper' ? 40 : k === 'clip' ? 90 : 240 })),
  recordWhisperConsent: vi.fn(), transcribeVideo: vi.fn(), describeImage: vi.fn(), labelImages: vi.fn(),
}))
vi.mock('../../localAI/analysis/sourceKey', () => ({ sourceKeyOf: vi.fn(async () => 'hash-1') }))
vi.mock('../../localAI/analysis/structureClient', () => ({ readFrame: vi.fn(async () => ({ atSec: 0, thumb: 'data:image/jpeg;base64,NEW', keyframe: new Blob(['k']) })), readStructure: vi.fn() }))
import { VideoAnalyzerView } from '../VideoAnalyzerView'

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  globalThis.fetch = vi.fn(async () => new Response(new Blob(['video']))) as never
  URL.createObjectURL = vi.fn(() => 'blob:x'); URL.revokeObjectURL = vi.fn()
})
afterEach(() => { document.body.innerHTML = ''; vi.clearAllMocks(); localStorage.clear(); cached.value = false })
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 20)) })
const mount = async (node: React.JSX.Element) => { const el = document.createElement('div'); document.body.appendChild(el); act(() => { createRoot(el).render(node) }); await flush(); return el }
const click = async (el: Element | null) => { act(() => { (el as HTMLElement).click() }); await flush() }
const q = (el: Element, id: string) => el.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
const check = async (el: Element | null) => { await click(el) }

const memStore = () => { const map = new Map<string, StoredAnalysis>(); const s: AnalysisStore = { get: async (k) => map.get(k), put: async (r) => { map.set(r.sourceKey, r) }, delete: async (k) => { map.delete(k) }, list: async () => [] }; return { map, s } }
const shots = [{ index: 0, startSec: 0, endSec: 5, keyFrameSec: 2.5, confidence: 1 }, { index: 1, startSec: 5, endSec: 10, keyFrameSec: 7.5, confidence: 0.3 }]
const mkDeps = (): PipelineDeps & { calls: Record<string, number> } => {
  const calls = { structure: 0, text: 0, speech: 0, describe: 0 }
  return {
    calls,
    structure: async () => { calls.structure++; return { durationSec: 10, width: 640, height: 360, hasAudio: true, audioReadable: true, shots, thumbs: [{ atSec: 2.5, url: 'data:image/jpeg;base64,A' }, { atSec: 7.5, url: 'data:image/jpeg;base64,B' }], keyframes: [{ atSec: 2.5, blob: new Blob(['a']) }, { atSec: 7.5, blob: new Blob(['b']) }], silences: [{ startSec: 5, endSec: 10 }], framesSampled: 20, engine: 'webcodecs-worker' as const } },
    keyframeAt: async (_f, atSec) => ({ atSec, blob: new Blob(['k']) }),
    text: async () => { calls.text++; return [{ text: 'Only $49 today', startSec: 0, endSec: 5, confidence: 0.9 }, { text: 'Family dentistry', startSec: 0, endSec: 5, confidence: 0.9 }] },
    speech: async () => { calls.speech++; return [{ word: 'welcome', startSec: 0.5, endSec: 0.9 }] },
    describe: async () => { calls.describe++; return [] },
  }
}
const facts = { businessName: 'Acme Dental', cta: 'Book your visit', website: 'acme.example' }

describe('Analyze video panel', () => {
  it('scenes only needs no download and shows every scene with a picture, length and confidence', async () => {
    const { s } = memStore(); const deps = mkDeps(); const speak = vi.fn()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={speak} store={s} deps={deps} />)
    await click(q(el, 'va-analyze'))
    expect(q(el, 'va-consent')).toBeNull()
    expect(el.querySelectorAll('[data-testid="va-scene"]')).toHaveLength(2)
    expect(q(el, 'va-summary')!.textContent).toMatch(/2 scenes/)
    expect(el.querySelectorAll('[data-testid="va-scene"] img')).toHaveLength(2)
    expect(el.querySelectorAll('[data-testid="va-confidence"]')[1].textContent).toMatch(/Low \(30%\)/)
    expect(deps.calls).toMatchObject({ structure: 1, text: 0, speech: 0 })
  })

  it('asks with the size before downloading, and "skip" runs scenes only', async () => {
    const { s } = memStore(); const deps = mkDeps()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await check(q(el, 'va-ocr')); await check(q(el, 'va-speech'))
    await click(q(el, 'va-analyze'))
    expect(deps.calls.structure).toBe(0)
    const items = [...el.querySelectorAll('[data-testid="va-consent-item"]')].map((n) => n.textContent)
    expect(items.join(' ')).toMatch(/7 MB/); expect(items.join(' ')).toMatch(/40 MB/)
    await click(q(el, 'va-consent-no'))
    expect(q(el, 'va-consent')).toBeNull()
    expect(deps.calls.structure).toBe(0)
    await click(q(el, 'va-analyze'))
    expect(deps.calls).toMatchObject({ structure: 1, text: 0, speech: 0 })
  })

  it('after consent reads text and speech; prices are held back, shown as a button, and "Send to Smart Speech" sends the edited line', async () => {
    const { s, map } = memStore(); const deps = mkDeps(); const speak = vi.fn()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={speak} store={s} deps={deps} />)
    await check(q(el, 'va-ocr')); await check(q(el, 'va-speech'))
    await click(q(el, 'va-analyze')); await click(q(el, 'va-consent-yes'))
    expect(deps.calls).toMatchObject({ structure: 1, text: 1, speech: 1 })
    expect(map.get('hash-1')?.raw.ocr).toHaveLength(2)
    const first = el.querySelectorAll('[data-testid="va-scene"]')[0]
    const script = q(first, 'va-script') as HTMLTextAreaElement
    expect(script.value).toMatch(/Family dentistry/); expect(script.value).not.toMatch(/\$49/)
    expect(q(first, 'va-add-held')!.textContent).toMatch(/\$49/)
    await click(q(first, 'va-add-held'))
    expect((q(first, 'va-script') as HTMLTextAreaElement).value).toMatch(/Only \$49 today/)
    await click(q(first, 'va-speak'))
    expect(speak).toHaveBeenCalledWith(expect.stringMatching(/Family dentistry.*Only \$49 today/))
  })

  it('a second mount of the same video reuses the stored analysis without reading anything', async () => {
    const { s } = memStore(); const deps = mkDeps()
    const a = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await click(q(a, 'va-analyze'))
    document.body.innerHTML = ''
    const b = await mount(<VideoAnalyzerView url="blob:v" facts={{ businessName: 'Other Co' }} speak={vi.fn()} store={s} deps={deps} />)
    expect(q(b, 'va-summary')!.textContent).toMatch(/reused from this browser/)
    expect(deps.calls.structure).toBe(1)
    // a different recipient gets its own opening line from the same analysis
    expect((q(b, 'va-script') as HTMLTextAreaElement).value).toBe('Welcome to Other Co.')
  })

  it('split, merge and describe change the scenes and are remembered', async () => {
    const { s, map } = memStore(); const deps = mkDeps()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await click(q(el, 'va-analyze'))
    const sc = () => [...el.querySelectorAll('[data-testid="va-scene"]')]
    const second = sc()[1]
    const at = q(second, 'va-split-at') as HTMLInputElement
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(at, '8'); at.dispatchEvent(new Event('input', { bubbles: true })) })
    await click(q(second, 'va-split'))
    expect(sc()).toHaveLength(3)
    expect(map.get('hash-1')?.raw.shots).toHaveLength(3)
    expect(sc()[1].textContent).toMatch(/edited by you/)
    await click(q(sc()[2], 'va-merge'))
    expect(sc()).toHaveLength(2)
    const d = q(sc()[0], 'va-describe-input') as HTMLInputElement
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(d, 'Front desk'); d.dispatchEvent(new Event('input', { bubbles: true })) })
    await click(q(sc()[0], 'va-describe-save'))
    expect(sc()[0].textContent).toMatch(/Your description: Front desk/)
    expect(q(sc()[0], 'va-merge')!.hasAttribute('disabled')).toBe(true)
  })

  it('Forget removes the stored analysis; Cancel stops a running analysis', async () => {
    const { s, map } = memStore(); const deps = mkDeps()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await click(q(el, 'va-analyze'))
    expect(map.size).toBe(1)
    await click(q(el, 'va-forget'))
    expect(map.size).toBe(0); expect(q(el, 'va-result')).toBeNull()
    let release: () => void = () => undefined
    deps.structure = (_f, o) => new Promise((_res, rej) => { release = () => rej(Object.assign(new Error('Cancelled'), { name: 'AbortError' })); o.signal?.addEventListener('abort', release) })
    await click(q(el, 'va-analyze'))
    expect(q(el, 'va-progress')).not.toBeNull()
    await click(q(el, 'va-cancel'))
    expect(q(el, 'va-progress')).toBeNull(); expect(q(el, 'va-error')).toBeNull()
  })

  it('the main button is disabled when nothing is left to do, and Analyze again really reads the video again', async () => {
    const { s } = memStore(); const deps = mkDeps()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await click(q(el, 'va-analyze'))
    expect(q(el, 'va-analyze')!.hasAttribute('disabled')).toBe(true)
    expect(deps.calls.structure).toBe(1)
    await click(q(el, 'va-reanalyze'))
    expect(deps.calls.structure).toBe(2)
  })

  it('a structured template uses its own scenes and offers no frame editing', async () => {
    const { s } = memStore(); const deps = mkDeps()
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} template={{ id: 't', name: 'Crash zoom', durationSec: 6, layers: [{ kind: 'headline', text: 'Spring sale', startSec: 0, endSec: 3 }, { kind: 'cta', text: 'Visit us', startSec: 3, endSec: 6 }] }} />)
    expect(q(el, 'va-ocr')).toBeNull()
    await click(q(el, 'va-analyze'))
    expect(el.querySelectorAll('[data-testid="va-scene"]')).toHaveLength(2)
    expect(q(el, 'va-split')).toBeNull()
    expect(deps.calls.structure).toBe(0)
  })

  it('shows a plain error when the video cannot be read', async () => {
    const { s } = memStore(); const deps = mkDeps()
    deps.structure = async () => { throw new Error('This browser cannot decode this video’s codec.') }
    const el = await mount(<VideoAnalyzerView url="blob:v" facts={facts} speak={vi.fn()} store={s} deps={deps} />)
    await click(q(el, 'va-analyze'))
    expect(q(el, 'va-error')!.textContent).toMatch(/cannot decode/)
  })
})
