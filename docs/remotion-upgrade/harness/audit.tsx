/**
 * Template audit hooks (Phase 16). For one registered design x aspect x data size: mounts the production composition in the production
 * Player, measures every visible text line (DOM Range rects) against the frame, scans the text for unresolved tokens and duplicated
 * business names, and takes the real export still (captureCompositionFrame) to prove it is not empty.
 */
import { setCardEdgeProbeEnabled, setCardProbePictureEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/cardEdgeProbe'
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Player } from '@remotion/player'
import type { PlayerRef } from '@remotion/player'
import { PersonalizationComposition } from '../../../src/features/personalization/shared/personalization/preview/PersonalizationComposition'
import { createDefaultPreviewSettings, applyDesignTemplate, totalDurationInFrames, sceneWindow } from '../../../src/features/personalization/shared/personalization/preview/presets'
import { exportPersonalizedVideo } from '../../../src/features/personalization/shared/personalization/webExport'
import { captureCompositionFrame } from '../../../src/features/personalization/shared/personalization/preview/webStill'
import { listRemotionDesignTemplates, getRemotionDesignTemplate, isRemotionDesignTemplateSupported } from '../../../src/features/personalization/shared/personalization/templates'
import { DesignGallery } from '../../../src/features/personalization/shared/personalization/guided/DesignGallery'
import { DESIGN_CATEGORY_LABELS } from '../../../src/features/personalization/shared/personalization/guided/layerChanges'
import { ALL_CAPTION_PRESETS } from '../../../src/features/personalization/shared/personalization/preview/captions'
import { PREVIEW_ASPECT_RATIOS } from '../../../src/features/personalization/shared/personalization/preview/types'
import { setMasonryCardsCanvasEnabled, setMasonryRichCardsEnabled, setMasonryTextSnapMode, setMasonryBgTileMode, setMasonryLocalBoxMode, setMasonryImgStageSnap, setMasonryImgSnapMode, setMasonryImgCoverMode, setMasonryTileTextureMode, setMasonryCardPaddingClip, setMasonryCardShadowAaCut, setMasonryCardTileMode, setMasonryChildProbeEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/MasonryCardsCanvasExport'
import { setStageTextSnapMode } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/useExportLocalSnap'
import { setExportLocalSnapEnabled, setExportLocalBoxSnapEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/localSnap'
import { setPixelAlignEnabled, setRotatedStageSnapMode, setSpaceSnapEnabled, spaceSnapMoveCount } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/pixelAlign'
import { setLayoutUnitSnapEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/roundedCardCanvas'
import { setPremultipliedGradientEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/compat'
import { registerQ33Designs } from './q33-designs'
import { registerQ35Designs } from './q35-designs'
import { setMasonryFinal35Enabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/MasonryCardsCanvasExport'
import { batchFileNames } from '../../../src/features/personalization/shared/personalization/localAI/batch/overlayBatchNaming'
import { underscoreFileStem, uniqueStems } from '../../../src/features/personalization/shared/personalization/downloadFileName'
import { downloadWebExportBlob } from '../../../src/features/personalization/shared/personalization/webExport'
import type { PreviewInputProps } from '../../../src/features/personalization/shared/personalization/preview/types'

const LONG = 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Metropolitan Springfield'
export const AUDIT_DATA: Record<string, Record<string, string>> = {
  short: { businessName: 'Acme', headline: 'Fast roofing', offer: '10% off', cta: 'Call now', phone: '555-0100', website: 'acme.com', tagline: 'Since 1985' },
  medium: { businessName: 'Smith & Sons Plumbing and Heating', headline: 'Same-day repairs you can trust', offer: '20% off this week', cta: 'Book online today', phone: '+1 (555) 010-9999', website: 'www.smithandsons.com', tagline: 'Family owned since 1985' },
  long: { businessName: LONG, headline: 'Reliable comfort for every home and every season of the year', offer: 'Save $250 on any new system installed before the end of the month', cta: 'Request your free in-home estimate today', phone: '+1 (555) 010-9999 ext. 1234', website: 'www.averyveryverylongcompanynamedotcomforroofingandsiding.com', tagline: 'Proudly serving Greater Metropolitan Springfield since 1985' },
}
const svg = (w: number, h: number, fill: string, label: string) => `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" rx="24" fill="${fill}"/><text x="50%" y="55%" font-size="${Math.round(h / 4)}" font-family="sans-serif" font-weight="700" fill="#fff" text-anchor="middle">${label}</text></svg>`)}`
const POSTER = `data:image/svg+xml;utf8,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1600"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#2b3140"/><stop offset="1" stop-color="#4a4f5c"/></linearGradient></defs><rect width="1600" height="1600" fill="url(#g)"/></svg>')}`
const IMG: Record<'logo' | 'product' | 'service', string> = { logo: svg(600, 200, '#e11d48', 'LOGO'), product: svg(600, 600, '#2563eb', 'PRODUCT'), service: svg(600, 400, '#059669', 'SERVICE') }

const w = window as unknown as Record<string, unknown>
w.__noFixtures = () => { IMG.logo = ''; IMG.product = ''; IMG.service = ''; return true } // slice final25: designs without brand pictures (placeholder + label paths)
w.__localSnap = setExportLocalSnapEnabled; w.__boxSnap = setExportLocalBoxSnapEnabled; w.__premul = setPremultipliedGradientEnabled; w.__pixAlign = setPixelAlignEnabled // slice final25
w.__masonryUnsupported = (reason: string) => { ((w.__mu as string[] | undefined) ?? (w.__mu = [])).push(reason) } // slice final28: why a masonry card fell back to the DOM path
w.__q33Names = (labels: string[], ext: string) => batchFileNames('{{business_name}}', labels.map((l, i) => ({ id: `r${i}`, label: l, profile: { variables: { businessName: l } } as never })), labels.map(() => ext)) // slice final33
w.__q33Underscore = (labels: string[]) => uniqueStems(labels.map(underscoreFileStem), '_')
w.__q33Download = (name: string) => downloadWebExportBlob(new Blob([`video bytes for ${name}`], { type: 'video/mp4' }), name)
registerQ33Designs() // slice final33: harness-only masonry card variants
registerQ35Designs() // slice final35
import { setBlindsBandsEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/BlindsTransitionExport'
w.__blindsBands = setBlindsBandsEnabled // slice final37
import { setTextShadowAlphaFixEnabled } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/textShadowAlpha'
w.__tsFix = setTextShadowAlphaFixEnabled
import { setMasonryCardRelativeSnap } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/MasonryCardsCanvasExport'
import { setMasonryTextCardMode } from '../../../src/features/personalization/shared/personalization/templates/designs/webExportCompat/MasonryCardsCanvasExport'
w.__masonryCardRel = setMasonryCardRelativeSnap; w.__textCard = setMasonryTextCardMode
w.__masonryFinal35 = setMasonryFinal35Enabled; w.__rotSnap = setRotatedStageSnapMode; w.__spaceSnap = setSpaceSnapEnabled; w.__lu = setLayoutUnitSnapEnabled; w.__spaceMoves = spaceSnapMoveCount; w.__stageText = setStageTextSnapMode
w.__masonryRich = setMasonryRichCardsEnabled; w.__masonryTextSnap = setMasonryTextSnapMode ; w.__masonryBgTile = setMasonryBgTileMode; w.__masonryLocalBox = setMasonryLocalBoxMode; w.__masonryImgStage = setMasonryImgStageSnap; w.__masonryImgMode = setMasonryImgSnapMode; w.__masonryCover = setMasonryImgCoverMode; w.__masonryTileTex = setMasonryTileTextureMode; w.__masonryPadClip = setMasonryCardPaddingClip; w.__masonryShAa = setMasonryCardShadowAaCut; w.__masonryEdgeProbe = setCardEdgeProbeEnabled; w.__masonryProbePic = setCardProbePictureEnabled; w.__masonryCardTile = setMasonryCardTileMode; w.__masonryChildProbe = setMasonryChildProbeEnabled // slices final33, final38, final39
w.__masonryCanvas = setMasonryCardsCanvasEnabled // slice final25: false = the DOM cards (before), true = the canvas cards
// Slice designs4: swaps the SVG fixture pictures for PNG rasters of the same drawings (vector pictures are re-rasterised by the browser at the
// displayed scale in the preview, a bitmap is scaled in the export; real customer pictures are rasters).
w.__useRasterFixtures = async (on: boolean) => {
  if (!on) { IMG.logo = svg(600, 200, '#e11d48', 'LOGO'); IMG.product = svg(600, 600, '#2563eb', 'PRODUCT'); IMG.service = svg(600, 400, '#059669', 'SERVICE'); return true }
  for (const k of ['logo', 'product', 'service'] as const) {
    const img = new Image(); img.src = IMG[k]; await img.decode()
    const cv = document.createElement('canvas'); cv.width = img.naturalWidth * 2; cv.height = img.naturalHeight * 2
    cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
    IMG[k] = cv.toDataURL('image/png')
  }
  return true
}
w.__auditCatalog = () => ({
  designs: listRemotionDesignTemplates().map((t) => ({ id: t.id, category: t.category, role: t.role ?? 'overlay', aspects: t.aspectRatios ?? PREVIEW_ASPECT_RATIOS })),
  captionLooks: ALL_CAPTION_PRESETS.length,
  aspects: PREVIEW_ASPECT_RATIOS,
})

// Designs whose idle frame is not the interesting one: the audit samples the settled frame (shatter) or before the slats rotate away (blinds).
const FRAME_HINT: Record<string, (rest: number, d: unknown, settings: { fps: number }) => number> = {
  'shatter-reveal': () => 60,
  'scene-shatter-reveal': () => 60,
  'rve-blinds-transition': () => 8,
  'rve-countdown-timer': () => 1e6, // the supplied closing word appears after the count reaches zero
  'rve-countdown-intro': (rest) => Math.round(rest * 1.45),
}
// Declared exceptions: the rule would flag something the design does on purpose. They are reported as passes with the reason, never silently.
const DECLARED: Record<string, { rule: 'duplicate-business-name'; reason: string }> = {
  'community-chat': { rule: 'duplicate-business-name', reason: 'a chat room: the room name and the author of the messages are both the business, by design' },
}

function buildDesign(id: string, aspect: string, dataKey: string, overlay?: { scale: number; x?: number; y?: number }): { props: PreviewInputProps; frame: number } | null {
  const d = getRemotionDesignTemplate(id)
  if (!d) return null
  const data = AUDIT_DATA[dataKey]
  const brand = { ...data, logoUrl: IMG.logo, productUrl: IMG.product, serviceUrl: IMG.service } as unknown as PreviewInputProps['brand']
  const base = createDefaultPreviewSettings({ aspectRatio: aspect as never, showEndCard: false })
  const ctx = { ...data, logoUrl: IMG.logo, productUrl: IMG.product, serviceUrl: IMG.service }
  const isScene = d.role === 'scene' && !overlay
  let settings = applyDesignTemplate(base, id, ctx as never, isScene ? 'intro' : 'overlay')
  // slice final33: the design as an on-screen layer resized the way the editor's size control does (layer.scale): its stage is then scaled
  if (overlay) settings = { ...settings, layers: settings.layers.map((l) => (l.designId === id ? { ...l, scale: overlay.scale, x: overlay.x ?? 0.5, y: overlay.y ?? 0.5, endFrame: 400 } : l)) }
  settings = { ...settings, showEndCard: false }
  const dur = Math.max(1, Math.round(settings.durationInFrames))
  let rest = Math.round(settings.fps * 1.5)
  if (isScene) rest = Math.round(sceneWindow(d, settings).endFrame * 0.6)
  else if (typeof d.placement?.endFrame === 'number' && d.placement.endFrame > 0) rest = Math.round(d.placement.endFrame * (d.category === 'transition' ? 0.3 : 0.55)) // a transition is sampled early (30%), while its cover is still drawn
  else if (d.animation) rest = Math.round((d.animation.delayInFrames + d.animation.durationInFrames) * 0.7)
  if (typeof d.posterFrame === 'number') rest = d.posterFrame
  rest = Math.max(0, Math.min(Math.round(dur * 0.6), rest))
  if (FRAME_HINT[id]) rest = Math.max(0, Math.min(dur - 1, FRAME_HINT[id](rest, d, settings)))
  return { props: { videoUrl: null, posterUrl: POSTER, isImageSource: true, audioUrl: null, settings, brand }, frame: rest }
}

let baseline: Record<string, Uint8ClampedArray> = {}
async function pixels(blob: Blob): Promise<{ w: number; h: number; data: Uint8ClampedArray; canvas: HTMLCanvasElement }> {
  const bmp = await createImageBitmap(blob)
  const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height
  const cx = cv.getContext('2d', { willReadFrequently: true })!; cx.drawImage(bmp, 0, 0)
  return { w: bmp.width, h: bmp.height, data: cx.getImageData(0, 0, bmp.width, bmp.height).data, canvas: cv }
}
async function emptyBaseline(aspect: string): Promise<Uint8ClampedArray> {
  if (baseline[aspect]) return baseline[aspect]
  const s = createDefaultPreviewSettings({ aspectRatio: aspect as never, showEndCard: false })
  const props: PreviewInputProps = { videoUrl: null, posterUrl: POSTER, isImageSource: true, audioUrl: null, settings: { ...s, layers: [] }, brand: { businessName: '', headline: '', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null, tagline: '' } as never }
  const r = await captureCompositionFrame({ inputProps: props, frame: 30 })
  if (!r.ok) throw new Error('baseline capture failed: ' + r.error)
  baseline[aspect] = (await pixels(r.blob)).data
  return baseline[aspect]
}

const TOKEN_RE = /\{\{|\}\}|\[\[|\]\]|\{[A-Za-z_][A-Za-z0-9_.]*\}|%[a-z_]+%|\bundefined\b|\bnull\b|\bNaN\b|\[object /

w.__auditDesign = async (c: { id: string; aspect: string; data: string; wantPng?: boolean }) => {
  const built = buildDesign(c.id, c.aspect, c.data)
  if (!built) return { status: 'blocked', failures: ['unknown design'] }
  const { props } = built
  const frame = typeof (c as { frame?: number }).frame === 'number' ? (c as { frame: number }).frame : built.frame
  const s = props.settings
  const failures: string[] = []
  const warnings: string[] = []
  // 1. Preview DOM measurement (first at the rest frame; text that is outside is re-measured at two neighbouring frames).
  const root = document.getElementById('root')!
  root.innerHTML = ''
  const host = document.createElement('div'); root.appendChild(host)
  const reactRoot = createRoot(host)
  const pageErrors: string[] = []
  const onErr = (e: ErrorEvent) => pageErrors.push(e.message)
  window.addEventListener('error', onErr)
  const playerRef = React.createRef<PlayerRef>()
  reactRoot.render(
    <Player ref={playerRef} component={PersonalizationComposition as never} inputProps={props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={frame} style={{ width: 960, aspectRatio: `${s.width}/${s.height}` }} controls={false} acknowledgeRemotionLicense />,
  )
  try { await (document as unknown as { fonts: { ready: Promise<unknown> } }).fonts.ready } catch { /* ignore */ }
  await new Promise((r) => setTimeout(r, 450))
  const W = s.width, H = s.height, tol = 2
  type TB = { vis: number; full: number; clippedPct: number; src: string; text: string; left: number; right: number; top: number; bottom: number }
  const measure = (): TB[] | null => {
    const player = [...root.querySelectorAll('div')].find((d) => d.getBoundingClientRect().width >= 900 && (d as HTMLElement).style.aspectRatio) as HTMLElement | undefined
    if (!player) return null
    const out: TB[] = []
    const fr = player.getBoundingClientRect()
    const k = s.width / fr.width
    const walker = document.createTreeWalker(player, NodeFilter.SHOW_TEXT)
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').trim(); if (!t) continue
      const el = n.parentElement!
      let hidden = false
      for (let e: HTMLElement | null = el; e && e !== player; e = e.parentElement) {
        const cs = getComputedStyle(e)
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) { hidden = true; break }
      }
      if (hidden) continue
      if (/^Select a video or image to preview/.test(t)) continue
      if (el.tagName === 'STYLE' || el.tagName === 'SCRIPT' || el.tagName === 'TITLE') continue
      const range = document.createRange(); range.selectNodeContents(n)
      const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
      if (!rects.length) continue
      // Clip the line by every overflow-clipping ancestor: text shown only through a clipped window (blinds, wipes, marquees) is judged by what is visible.
      let cl = Math.min(...rects.map((r) => r.left)), cr = Math.max(...rects.map((r) => r.right)), ct = Math.min(...rects.map((r) => r.top)), cb = Math.max(...rects.map((r) => r.bottom))
      const fullArea = Math.max(1, (cr - cl) * (cb - ct))
      for (let e: HTMLElement | null = el; e; e = e.parentElement) {
        const cs = getComputedStyle(e)
        if (cs.overflow !== 'visible' || cs.overflowX !== 'visible' || cs.overflowY !== 'visible' || cs.clipPath !== 'none') {
          const b = e.getBoundingClientRect()
          cl = Math.max(cl, b.left); cr = Math.min(cr, b.right); ct = Math.max(ct, b.top); cb = Math.min(cb, b.bottom)
        }
        if (e === player) break
      }
      if (cr <= cl || cb <= ct) continue // clipped away completely: not visible
      const visArea = (cr - cl) * (cb - ct)
      out.push({ vis: visArea, full: fullArea, clippedPct: Math.round(100 * (1 - visArea / fullArea)), src: el.tagName.toLowerCase() + (el.getAttribute('data-testid') ? '[' + el.getAttribute('data-testid') + ']' : ''), text: t, left: (cl - fr.left) * k, right: (cr - fr.left) * k, top: (ct - fr.top) * k, bottom: (cb - fr.top) * k })
    }
    return out
  }
  const isOut = (t: TB) => t.left < -tol || t.right > W + tol || t.top < -tol || t.bottom > H + tol
  const m0 = measure()
  if (!m0) failures.push('player did not mount')
  let texts: TB[] = m0 ?? []
  // Identical text drawn at the identical rectangle is a glow / shadow stack (e.g. neon signs), one visible line.
  const seenRect = new Set<string>()
  texts = texts.filter((t) => { const key = `${t.text}|${Math.round(t.left)}|${Math.round(t.top)}`; if (seenRect.has(key)) return false; seenRect.add(key); return true })
  // The same line drawn many times, each through its own clipping window (shatter fragments, blind slats), is ONE logical line: it is judged by
  // the area the windows reveal together and counted once.
  {
    const by = new Map<string, TB[]>()
    for (const t of texts) { const a = by.get(t.text) ?? []; a.push(t); by.set(t.text, a) }
    const merged: TB[] = []
    for (const [, list] of by) {
      if (list.length >= 2 && list.every((t) => t.clippedPct >= 35)) {
        const full = Math.max(...list.map((t) => t.full)), vis = Math.min(full, list.reduce((a, t) => a + t.vis, 0))
        merged.push({ ...list[0], vis, full, clippedPct: Math.round(100 * (1 - vis / full)), left: Math.min(...list.map((t) => t.left)), right: Math.max(...list.map((t) => t.right)), top: Math.min(...list.map((t) => t.top)), bottom: Math.max(...list.map((t) => t.bottom)) })
        warnings.push(`"${list[0].text.slice(0, 30)}" is drawn ${list.length}x through clipping windows (fragments/slats): judged as one line`)
      } else merged.push(...list)
    }
    texts = merged
  }
  const outside = texts.filter(isOut)
  if (outside.length) {
    // Persistent = still outside at neighbouring frames. Text that only passes through the edge while it animates is reported as a warning.
    const dur = totalDurationInFrames(s)
    const others: Set<string>[] = []
    for (const df of [-10, 10]) {
      try { playerRef.current?.seekTo(Math.max(0, Math.min(dur - 1, frame + df))) } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, 250))
      others.push(new Set((measure() ?? []).filter(isOut).map((t) => t.text)))
    }
    for (const t of outside) {
      const msg = `"${t.text.slice(0, 40)}" box [${Math.round(t.left)},${Math.round(t.top)},${Math.round(t.right)},${Math.round(t.bottom)}] frame ${W}x${H}`
      if (others.every((o) => o.has(t.text))) failures.push('text outside frame: ' + msg)
      else warnings.push('text crosses the frame edge only while animating (not at neighbouring frames): ' + msg)
    }
  }
  window.removeEventListener('error', onErr)
  const all = texts.map((t) => t.text).join(' ')
  const tok = all.match(TOKEN_RE)
  if (tok) failures.push(`unresolved token/placeholder text: "${tok[0]}"`)
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, ' ').trim()
  const bn = norm(AUDIT_DATA[c.data].businessName).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  // Whole-name matches only: not inside a handle (@acme), a domain (acme.com) or a longer word.
  const dupRe = new RegExp(`(?<![\\p{L}\\p{N}@./])${bn}(?![\\p{L}\\p{N}]|\\.[\\p{L}])`, 'gu')
  const dup = (norm(all).match(dupRe) ?? []).length
  const declared: string[] = []
  if (dup > 1) {
    const dc = DECLARED[c.id]
    if (dc && dc.rule === 'duplicate-business-name') declared.push(`business name appears ${dup} times: ${dc.reason}`)
    else failures.push(`business name appears ${dup} times in the drawn text`)
  }
  // Token substitution: the supplied values must reach the drawn text (whole, truncated or upper-cased); text with no supplied value at all is a defect.
  {
    const vals = Object.values(AUDIT_DATA[c.data]).map((v) => norm(v).split(' ')[0].slice(0, 4)).filter((x) => x.length >= 3)
    const na = norm(all).replace(/\s/g, '')
    // Per-letter designs (popping text) draw one node per letter in several layers: compare the letter set instead of a contiguous run.
    const perLetter = texts.length >= 4 && texts.filter((t) => t.text.length <= 1).length >= texts.length * 0.6
    const has = (v: string) => (perLetter ? [...v].every((ch) => na.includes(ch)) : na.includes(v))
    const slots = getRemotionDesignTemplate(c.id)?.textSlots
    const noSlots = Array.isArray(slots) && slots.length === 0 // numbers/graphics only: nothing is supposed to carry a supplied value
    if (texts.length > 0 && !noSlots && !vals.some(has)) failures.push('token substitution: none of the supplied values appears in the drawn text')
  }
  const clipped = texts.filter((x) => x.clippedPct >= 35)
  if (clipped.length) {
    // Text that is cut off by its own container at the rest frame AND the neighbouring frames is a layout defect; clipping that changes frame to frame is the animation (wipes, blinds).
    const dur = totalDurationInFrames(s)
    const stillClipped = clipped.map((t) => ({ t, n: 0 }))
    for (const df of [-10, 10]) {
      try { playerRef.current?.seekTo(Math.max(0, Math.min(dur - 1, frame + df))) } catch { /* ignore */ }
      await new Promise((r) => setTimeout(r, 250))
      const m = measure() ?? []
      for (const e of stillClipped) if (m.some((x) => x.text === e.t.text && x.clippedPct >= 35 && Math.abs(x.clippedPct - e.t.clippedPct) <= 10)) e.n++
    }
    for (const e of stillClipped.slice(0, 6)) {
      const msg = `text clipped ${e.t.clippedPct}% by a container: "${e.t.text.slice(0, 40)}"`
      if (e.n === 2) failures.push(msg + ' (same at neighbouring frames)')
      else warnings.push(msg + ' (changes with the animation)')
    }
  }
  if (texts.length === 0) warnings.push('no text drawn at the measured frame (graphic-only design or hidden)')
  if (pageErrors.length) failures.push('page error: ' + pageErrors[0])
  if (!(c as { keep?: boolean }).keep) reactRoot.unmount()
  // 2. Real export still.
  let nonEmpty = -1, inkBox: number[] | null = null, png: string | undefined, exportMs = 0
  const t0 = performance.now()
  const cap = await captureCompositionFrame({ inputProps: props, frame })
  exportMs = Math.round(performance.now() - t0)
  if (!cap.ok) failures.push('export still failed: ' + cap.error)
  else {
    const px = await pixels(cap.blob)
    const base = await emptyBaseline(c.aspect)
    let diff = 0, x0 = px.w, y0 = px.h, x1 = -1, y1 = -1
    for (let i = 0; i < px.data.length; i += 4) {
      if (Math.abs(px.data[i] - base[i]) + Math.abs(px.data[i + 1] - base[i + 1]) + Math.abs(px.data[i + 2] - base[i + 2]) > 24) {
        diff++
        const p = i / 4, x = p % px.w, y = (p / px.w) | 0
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
      }
    }
    nonEmpty = diff / (px.w * px.h)
    if (diff > 0) inkBox = [x0, y0, x1, y1]
    if (nonEmpty < 0.0005) failures.push(`export still is empty (${(nonEmpty * 100).toFixed(3)}% of pixels differ from the empty frame)`)
    if (px.w !== W || px.h !== H) failures.push(`export size ${px.w}x${px.h} != ${W}x${H}`)
    if (c.wantPng || failures.length) {
      const blob: Blob = await new Promise((res) => px.canvas.toBlob((b) => res(b!), 'image/png'))
      const buf = new Uint8Array(await blob.arrayBuffer()); let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000)); png = btoa(bin)
    }
  }
  return { status: failures.length ? 'fail' : 'pass', failures, warnings, declared: declared.length ? declared : undefined, frame, texts: texts.length, textDump: failures.length ? texts.map((t) => t.src + ': ' + t.text.slice(0, 50)) : undefined, nonEmptyFraction: +nonEmpty.toFixed(4), inkBox, exportMs, png }
}
w.__auditSupported = (id: string, aspect: string) => isRemotionDesignTemplateSupported(id, aspect as never)

// ---- Preview-vs-export comparison hooks (slice tplfix): one design, native size, any frame, any export-fallback setting ----
let cmpRoot: ReturnType<typeof createRoot> | null = null
w.__cmpInfo = (c: { id: string; aspect: string; data?: string; overlay?: { scale: number; x?: number; y?: number } }) => {
  const b = buildDesign(c.id, c.aspect, c.data ?? 'medium', c.overlay)
  if (!b) return null
  const s = b.props.settings
  return { width: s.width, height: s.height, frames: totalDurationInFrames(s), restFrame: b.frame, fps: s.fps }
}
w.__cmpMount = (c: { id: string; aspect: string; data?: string; frame: number; overlay?: { scale: number; x?: number; y?: number } }) => new Promise<boolean>((resolve) => {
  const b = buildDesign(c.id, c.aspect, c.data ?? 'medium', c.overlay)
  if (!b) return resolve(false)
  const s = b.props.settings
  cmpRoot?.unmount()
  const root = document.getElementById('root')!
  root.innerHTML = ''
  const el = document.createElement('div'); el.id = 'stage'; root.appendChild(el)
  cmpRoot = createRoot(el)
  cmpRoot.render(<Player component={PersonalizationComposition as never} inputProps={b.props as never} compositionWidth={s.width} compositionHeight={s.height} fps={s.fps} durationInFrames={totalDurationInFrames(s)} initialFrame={c.frame} style={{ width: s.width, height: s.height }} controls={false} acknowledgeRemotionLicense />)
  setTimeout(() => resolve(true), 900)
})
// Slice final19: the real MP4 through the production exportPersonalizedVideo (optional export scale), returned as base64.
w.__cmpExportMp4 = async (c: { id: string; aspect: string; data?: string; scale?: number; quality?: string }) => {
  const b = buildDesign(c.id, c.aspect, c.data ?? 'medium')
  if (!b) return { ok: false, error: 'unknown design' }
  const r = await exportPersonalizedVideo({ inputProps: b.props, ...(c.scale ? { scale: c.scale } : {}), ...(c.quality ? { videoBitrate: c.quality as never } : {}) })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, ext: r.extension, b64: btoa(bin) }
}
w.__cmpCapture = async (c: { id: string; aspect: string; data?: string; frame: number; scale?: number; overlay?: { scale: number; x?: number; y?: number } }) => {
  const b = buildDesign(c.id, c.aspect, c.data ?? 'medium', c.overlay)
  if (!b) return { ok: false, error: 'unknown design' }
  const r = await captureCompositionFrame({ inputProps: b.props, frame: c.frame, ...(c.scale && c.scale !== 1 ? { scale: c.scale } : {}) })
  if (!r.ok) return { ok: false, error: r.error }
  const buf = new Uint8Array(await r.blob.arrayBuffer())
  let bin = ''; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000))
  return { ok: true, png: btoa(bin) }
}

// ---- Gallery audit (slice tplfix): the real DesignGallery per slot. For every design: it is listed in the right selector (overlay excludes scenes;
// intro/outro list scenes under "Full-screen scenes" and the rest under "On your brand color · <category>"), and its thumbnail renders. ----
let galRoot: ReturnType<typeof createRoot> | null = null
w.__auditGallery = async (slot: 'overlay' | 'intro' | 'outro') => {
  const all = listRemotionDesignTemplates()
  const data = AUDIT_DATA.medium
  const brand = { ...data, logoUrl: IMG.logo, productUrl: IMG.product, serviceUrl: IMG.service } as unknown as PreviewInputProps['brand']
  const settings = createDefaultPreviewSettings({ aspectRatio: '16:9' as never, showEndCard: false })
  const inputProps: PreviewInputProps = { videoUrl: null, posterUrl: POSTER, isImageSource: true, audioUrl: null, settings, brand }
  galRoot?.unmount()
  const root = document.getElementById('root')!
  root.innerHTML = ''
  const host = document.createElement('div'); host.style.width = '900px'; root.appendChild(host)
  galRoot = createRoot(host)
  galRoot.render(<DesignGallery designs={all} activeDesignId={null} onSelect={() => {}} inputProps={inputProps} slot={slot} />)
  await new Promise((r) => setTimeout(r, 800))
  const out: { id: string; selector: string[]; thumb: string[] }[] = []
  // Group label -> the cards listed under it (names collide between a scene and its non-scene twin, so match inside the expected group).
  const groups = new Map<string, HTMLElement[]>()
  for (const grid of [...host.querySelectorAll('div')].filter((d) => d.style.display === 'grid')) {
    const label = (grid.previousElementSibling as HTMLElement | null)?.textContent
    if (label == null) continue
    groups.set(label, [...grid.querySelectorAll(':scope > button[aria-label]')] as HTMLElement[])
  }
  const used = new Set<HTMLElement>()
  const sceneGroupInOverlay = groups.has('Full-screen scenes')
  for (const d of all) {
    const selector: string[] = [], thumb: string[] = []
    const isScene = d.role === 'scene'
    const expectedGroup = slot === 'overlay' ? DESIGN_CATEGORY_LABELS[d.category] : isScene ? 'Full-screen scenes' : 'On your brand color · ' + DESIGN_CATEGORY_LABELS[d.category]
    if (slot === 'overlay' && isScene) {
      if (sceneGroupInOverlay) selector.push('a scene design is listed in the overlay selector')
      out.push({ id: d.id, selector, thumb }); continue
    }
    const card = (groups.get(expectedGroup) ?? []).find((b) => b.getAttribute('aria-label') === d.name && !used.has(b))
    if (!card) {
      const elsewhere = [...groups.entries()].find(([, l]) => l.some((b) => b.getAttribute('aria-label') === d.name && !used.has(b)))
      selector.push(elsewhere ? `listed under "${elsewhere[0]}", expected "${expectedGroup}"` : 'missing from the ' + slot + ' selector')
      out.push({ id: d.id, selector, thumb }); continue
    }
    used.add(card)
    card.scrollIntoView({ block: 'center' })
    await new Promise((r) => setTimeout(r, 120))
    const box = card.querySelector('span[style*="aspect-ratio"]') as HTMLElement | null
    const deadline = Date.now() + 2500
    let ok = false
    while (Date.now() < deadline) {
      const inner = box?.querySelectorAll('*').length ?? 0
      const hasContent = !!box && (box.querySelector('img,svg,canvas,video') || /\S/.test(box.textContent ?? '') || inner > 30)
      if (hasContent) { ok = true; break }
      await new Promise((r) => setTimeout(r, 100))
    }
    if (!ok) thumb.push('thumbnail did not render any content')
    else if (TOKEN_RE.test(box?.textContent ?? '')) thumb.push('thumbnail shows an unresolved token')
    const cr = box?.getBoundingClientRect()
    if (cr && (cr.width < 40 || cr.height < 20)) thumb.push('thumbnail has no size')
    out.push({ id: d.id, selector, thumb })
  }
  return { slot, total: all.length, shown: host.querySelectorAll('button[aria-label]').length - 1, results: out }
}
