import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { buildPreviewInput } from './buildPreviewInput'
import { runProjectQa, type AssetProbe } from '../localAI/qa/projectQa'
import type { QaCheck } from '../localAI/qa/speechQa'
import { probeAudio, probeImage, probeVideo } from '../localAI/qa/assetProbe'
import { paidReport, startPaidWatch } from '../localAI/qa/paidWatch'
import { expectedFromFields } from '../localAI/qa/listenCheck'
import type { ExpectedSpoken } from '../localAI/qa/transcriptDiff'
// @ts-ignore -- untyped JS module
import { TIMING_MODEL_MB, timingModelCached } from '../../../../../lib/editor/agent/speechTiming.js'

const IMAGE_KINDS = new Set(['logo', 'productImage', 'serviceImage'])
const RECHECK_CAP_MS = 6000
const DEBOUNCE_MS = 350
/** Files already read this session, by address. A blob or same-site file is checked again (cheaply) on every recompute in case it was removed. */
const cache = new Map<string, AssetProbe>()

/**
 * What the recogniser heard, by voiceover, shared by every list in the window (the panel, the render gate). An entry only counts while the
 * track still has the same audio file and the same script: after the person changes either, the line is "not listened to" again.
 */
interface HeardEntry { url: string; script: string; text: string }
let heardStore: Readonly<Record<string, HeardEntry>> = {}
const heardListeners = new Set<() => void>()
export function recordHeard(trackId: string, e: HeardEntry): void { heardStore = { ...heardStore, [trackId]: e }; heardListeners.forEach((l) => l()) }
export function clearHeard(): void { heardStore = {}; heardListeners.forEach((l) => l()) }
const subscribeHeard = (l: () => void) => { heardListeners.add(l); return () => { heardListeners.delete(l) } }
const heardSnapshot = () => heardStore

const local = (u: string) => /^blob:/i.test(u) || (() => { try { return new URL(u, location.href).origin === location.origin } catch { return false } })()

/** Whether a file can still be read, without downloading it all: reads the headers and stops. */
async function stillThere(url: string): Promise<boolean> {
  const ctl = new AbortController()
  try { const r = await fetch(url, { signal: ctl.signal }); ctl.abort(); return r.ok } catch { return false }
}

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

export interface ProjectQa {
  checks: QaCheck[]
  /** True while the pictures and audio files are being read or the inputs have changed and the list is about to be recomputed. */
  computing: boolean
  /** Reads every file again and recomputes now (used right before a render). Resolves with the fresh list. */
  recheck: () => Promise<QaCheck[]>
  /** Measured file facts by URL (length, level), for the actions that need them. */
  probes: Readonly<Record<string, AssetProbe>>
  /** Re-reads whether the timing recogniser is in this browser (after a verification). */
  refreshTiming: () => void
  /** Keeps what the recogniser heard in a voiceover (set by the "Listen and check" action), so the list recomputes with it. */
  setHeard: (trackId: string, text: string) => void
  /** What each voiceover's recogniser heard, by track id. */
  heard: Readonly<Record<string, string>>
  /** What a spoken line must say for this recipient (name, business, price, address, call to action). */
  expectedSpoken: ExpectedSpoken
}

/**
 * The quality check over the project as it is now. It recomputes shortly after any change (voiceovers, captions, layers, the text of
 * the form), reads every picture and audio file the video uses, and can be forced fresh with `recheck()` right before a render.
 */
/** What a spoken line must say for this recipient: name, business, price, web address and call to action from the form and brand. */
export function useExpectedSpoken(): ExpectedSpoken {
  const { source, previewSettings, previewVideo, clientForm = {}, assets, discoveredProfile } = useDemoPersonalize()
  return useMemo(() => {
    const f = clientForm as { name?: string; businessName?: string; offer?: string; callToAction?: string; website?: string; productService?: string }
    const serviceNames = ((discoveredProfile?.services ?? []) as Array<{ name?: string | null } | null>).map((x) => x?.name ?? '').filter(Boolean) as string[]
    let brand: { offer?: string; cta?: string; website?: string } | undefined
    try { brand = buildPreviewInput({ source, previewSettings, previewVideo, clientForm, assets }).brand } catch { brand = undefined }
    return expectedFromFields({ name: f.name, business: f.businessName?.trim() || (brand as { businessName?: string } | undefined)?.businessName, offer: brand?.offer || f.offer, cta: brand?.cta || f.callToAction, website: brand?.website || f.website, productService: f.productService, serviceNames })
  }, [source, previewSettings, previewVideo, clientForm, assets, discoveredProfile])
}

export function useProjectQa(): ProjectQa {
  const { source, previewSettings, previewVideo, clientForm = {}, assets } = useDemoPersonalize()
  const [probes, setProbes] = useState<Record<string, AssetProbe>>({})
  const [timingCached, setTimingCached] = useState(false)
  const [busy, setBusy] = useState(false)
  const store = useSyncExternalStore(subscribeHeard, heardSnapshot)
  const heard = useMemo(() => {
    const out: Record<string, string> = {}
    for (const t of previewSettings.audioTracks ?? []) { const e = store[t.id]; if (e && t.speech && e.url === t.url && e.script === t.speech.script) out[t.id] = e.text }
    return out
  }, [store, previewSettings.audioTracks])
  const setHeard = useCallback((id: string, text: string) => {
    const t = (latest.current.tracks ?? []).find((x) => x.id === id)
    if (t?.speech) recordHeard(id, { url: t.url, script: t.speech.script, text })
  }, [])
  const alive = useRef(true)
  useEffect(() => { alive.current = true; startPaidWatch(); return () => { alive.current = false } }, [])
  const refreshTiming = useCallback(() => { void Promise.resolve(timingModelCached()).then((v: boolean) => { if (alive.current) setTimingCached(!!v) }).catch(() => undefined) }, [])
  useEffect(() => { refreshTiming() }, [refreshTiming])

  const brand = useMemo(() => { try { return buildPreviewInput({ source, previewSettings, previewVideo, clientForm, assets }).brand } catch { return undefined } }, [source, previewSettings, previewVideo, clientForm, assets])
  const input = useMemo(() => {
    const tracks = previewSettings.audioTracks ?? []
    const layers = previewSettings.layers ?? []
    const imageUrls = layers.filter((l) => l.visible && IMAGE_KINDS.has(l.kind)).map((l) => l.imageUrl || (l.kind === 'logo' ? brand?.logoUrl : l.kind === 'productImage' ? brand?.productUrl : brand?.serviceUrl) || '').filter(Boolean)
    const audioUrls = tracks.map((t) => t.url).filter(Boolean)
    const sourceUrl = previewVideo?.url || source?.sourceMedia || ''
    const texts: Record<string, string> = {}
    for (const [k, v] of Object.entries(brand ?? {})) if (typeof v === 'string' && !/Url$/.test(k) && v) texts[k] = v
    for (const [k, v] of Object.entries(clientForm as Record<string, unknown>)) if (typeof v === 'string' && v && !/url|link|facebook|instagram|linkedin|youtube|tiktok/i.test(k)) texts[`form.${k}`] = v
    return {
      fps: previewSettings.fps, durationInFrames: previewSettings.durationInFrames, layers, texts, tracks,
      brandImages: { logoUrl: brand?.logoUrl, productUrl: brand?.productUrl, serviceUrl: brand?.serviceUrl },
      captions: previewSettings.captions ? { enabled: previewSettings.captions.enabled, cues: previewSettings.captions.cues, language: previewSettings.captions.language } : undefined,
      // the same fallback the spoken line uses (useSpokenLine: the form's business name, else the business-name layer's text)
      recipient: { name: (clientForm as { name?: string }).name, business: (clientForm as { businessName?: string }).businessName?.trim() || (brand as { businessName?: string } | undefined)?.businessName },
      media: sourceUrl ? [{ id: 'source', label: 'The source video', url: sourceUrl }] : [],
      imageUrls: [...new Set([...imageUrls, ...(sourceUrl && source?.mediaType === 'image' ? [sourceUrl] : [])])], audioUrls: [...new Set(audioUrls)], videoUrls: sourceUrl && source?.mediaType !== 'image' ? [sourceUrl] : [],
    }
  }, [previewSettings, brand, clientForm, previewVideo, source])
  const expectedSpoken = useExpectedSpoken()
  const debounced = useDebounced(input, DEBOUNCE_MS)
  const latest = useRef(input)
  latest.current = input

  const readFiles = useCallback(async (images: string[], audio: string[], videos: string[], force: boolean) => {
    const next: Record<string, AssetProbe> = {}
    await Promise.all([
      ...images.map(async (u) => { if (!force && cache.get(u)?.state === 'ok') { if (!local(u) || await stillThere(u)) { next[u] = cache.get(u)!; return } } const r = await probeImage(u); cache.set(u, r); next[u] = r }),
      ...videos.map(async (u) => { const hit = cache.get(u); if (!force && hit?.state === 'ok' && (!local(u) || await stillThere(u))) { next[u] = hit; return } const r = await probeVideo(u); cache.set(u, r); next[u] = r }),
      ...audio.map(async (u) => { const hit = cache.get(u); if (!force && hit && hit.state !== 'missing') { if (hit.state === 'unknown' || !local(u) || await stillThere(u)) { next[u] = hit; return } } const r = await probeAudio(u); cache.set(u, r); next[u] = r }),
    ])
    return next
  }, [])

  const key = `${debounced.imageUrls.join('|')}#${debounced.audioUrls.join('|')}#${debounced.videoUrls.join('|')}`
  useEffect(() => {
    let cancelled = false
    setBusy(true)
    void readFiles(debounced.imageUrls, debounced.audioUrls, debounced.videoUrls, false).then((next) => { if (!cancelled && alive.current) { setProbes(next); setBusy(false) } })
    return () => { cancelled = true }
  }, [key, readFiles, debounced.layers, debounced.tracks])

  // A file can disappear without the project changing (a removed upload, a revoked link): look again every 20 s and when the tab is shown.
  useEffect(() => {
    const again = () => { if (document.visibilityState === 'hidden') return; const i = latest.current; void readFiles(i.imageUrls, i.audioUrls, i.videoUrls, false).then((n) => { if (alive.current) setProbes((p) => (JSON.stringify(p) === JSON.stringify(n) ? p : n)) }) }
    const id = setInterval(again, 20000)
    document.addEventListener('visibilitychange', again)
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', again) }
  }, [readFiles])

  const compute = useCallback((i: typeof debounced, a: Record<string, AssetProbe>) => runProjectQa({
    fps: i.fps, durationInFrames: i.durationInFrames, layers: i.layers, texts: i.texts, brandImages: i.brandImages, tracks: i.tracks, media: i.media,
    captions: i.captions, assets: a, recipient: i.recipient, paid: paidReport(), timingCached, timingMB: TIMING_MODEL_MB,
    heard, expectedSpoken, listenCached: timingCached,
  }), [timingCached, heard, expectedSpoken])
  const checks = useMemo(() => compute(debounced, probes), [compute, debounced, probes])

  const recheck = useCallback(async () => {
    const i = latest.current
    // A slow or unreachable file must not hold the render button: after a few seconds what could not be read stays "not checked".
    const known = (): Record<string, AssetProbe> => { const r: Record<string, AssetProbe> = {}; for (const u of [...i.imageUrls, ...i.audioUrls, ...i.videoUrls]) { const c = cache.get(u); if (c) r[u] = c } return r }
    const next = await Promise.race([readFiles(i.imageUrls, i.audioUrls, i.videoUrls, true), new Promise<Record<string, AssetProbe>>((r) => setTimeout(() => r(known()), RECHECK_CAP_MS))])
    if (alive.current) setProbes(next)
    return compute(i, next)
  }, [compute, readFiles])

  return { checks, computing: busy || debounced !== input, recheck, probes, refreshTiming, setHeard, heard, expectedSpoken }
}
