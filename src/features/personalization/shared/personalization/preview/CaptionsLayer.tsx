import React, { useEffect, useRef, useState } from 'react'
import { AbsoluteFill, useCurrentFrame, useVideoConfig, useDelayRender } from 'remotion'
import { activeCue, captionWords, cueEntrance, type CaptionSettings } from './captions'
import { TEXT_SHADOW } from './textStyle'
import { fontStackById } from './presets'
import { hasUnspacedScript, invalidateTextLayoutCache } from './textLayout'
import { loadDesignFonts } from '../templates/typography'
import { hexWithAlpha } from './effects'
import { ACTIVE_WORD, visibleWordRange } from './capite/activeWord'
import { displayScale, scriptFor, withScriptFonts } from '../captions/scripts'
import { captionLineStarts, clampOffsetToFrame, fitCaptionLine, nominalCaptionTop } from '../captions/captionFit'
import { captionFontByName, captionFontStack } from '../captions/capiteFonts'
import { StudioCaptionLine } from './StudioCaptionLine'
import { activePageAt } from '../captions/studioLayout'
import { bilingualLine } from '../captions/captionExport'
import { CaptionFontGate } from '../captions/capiteFontLoader'
import { resolveCasing, resolveWeight, textTransformOf } from '../captions/captionCustom'
import { analyzeRuns, pieceStarts, realRuns } from './OutlineStrokeUnderlay'
import { patchCaptionStyle, patchStudioStyle, type ViewerCaptionOverride } from './viewerOverride'

/**
 * The caption line on screen at this frame, with the spoken word highlighted. Plain text, a rounded box and a text shadow, which
 * the browser exporter draws (a box radius of half the line height, not 999px, as the exporter does not clamp it). The live Player,
 * the editor and the export all draw it with this one component.
 */
type LayerProps = { captions: CaptionSettings | undefined; compH: number; fontFamily?: string; /** Viewing-only choices (see viewerOverride.ts). */ viewerCaptions?: ViewerCaptionOverride }

/** The layer, with a gate that holds the preview and the export until a chosen font (or a Capite look's own) is embedded and loaded. */
export const CaptionsLayer: React.FC<LayerProps> = (props) => {
  const st = props.captions?.style
  const gated = props.captions?.enabled && captionFontByName(st?.fontFamily)
  return (
    <>
      {gated ? <CaptionFontGate name={st?.fontFamily} weight={resolveWeight(st?.weight, st?.bold ?? true)} italic={st?.italic} /> : null}
      <CaptionsLayerLine {...props} />
    </>
  )
}

/**
 * The second language of a bilingual caption: a smaller plain line centred on `centreY` (fraction of the frame height), with the script's own fonts and
 * right-to-left direction. Drawn by the same layer in the preview and in the export.
 */
const SecondLanguageLine: React.FC<{ text: string; language: string | undefined; compH: number; sizePx: number; color: string; fontStack: string; centreY?: number; outline?: { size: number; color: string } }> = ({ text, language, compH, sizePx, color, fontStack, centreY, outline }) => {
  const script = scriptFor(language, text)
  const fontSize = Math.max(10, Math.round(sizePx * displayScale(language, text)))
  return (
    <div data-testid="caption-line-second" dir={script.rtl ? 'rtl' : 'ltr'} lang={language} style={{ ...(centreY === undefined ? { maxWidth: '100%', marginTop: '0.25em' } : { position: 'absolute' as const, left: '5%', right: '5%', top: `${(centreY * 100).toFixed(2)}%`, transform: 'translateY(-50%)' }), textAlign: 'center', fontFamily: withScriptFonts(fontStack, script), fontSize, fontWeight: 600, lineHeight: 1.2, color, textShadow: TEXT_SHADOW, ...(outline ? { WebkitTextStroke: `${(outline.size * 2).toFixed(3)}em ${outline.color}`, paintOrder: 'stroke fill' as React.CSSProperties['paintOrder'] } : {}), ...(script.rtl ? { direction: 'rtl' as const, unicodeBidi: 'plaintext' as const } : {}) }}>
      {text}
    </div>
  )
}

/**
 * A caption that must FIT (a line limit) is sized from a measurement of its font, so the render waits until the bundled font is loaded and the
 * measurement cache is cleared, then draws again with the real widths. Without it the first frame (and so an exported frame) could be sized
 * from a fallback font and wrap differently from the preview. Costs nothing when no line limit is set.
 */
function useFitFonts(active: boolean): void {
  const { delayRender, continueRender } = useDelayRender()
  const [handle] = useState(() => (active ? delayRender('Loading the caption fit font') : null))
  const [, redraw] = useState(0)
  const released = useRef(false)
  const release = () => { if (handle !== null && !released.current) { released.current = true; continueRender(handle) } }
  useEffect(() => {
    if (!active) { release(); return undefined }
    let live = true
    const finish = () => {
      if (!live) return
      invalidateTextLayoutCache()
      redraw((n) => n + 1)
      release()
    }
    const ready = typeof document !== 'undefined' && document.fonts?.ready ? document.fonts.ready : Promise.resolve()
    Promise.all([loadDesignFonts(), ready]).then(finish, finish)
    return () => { live = false; release() }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `release` only reads refs and the handle created once
  }, [active])
}

/**
 * Captions sit above every overlay layer and its scrim (final52). Text layers stack up to z 6599 (`layerZIndex`) and carry a darkening scrim at their own z, so a
 * caption at z 900 was darkened by the scrim of a headline above it in the PREVIEW (first Japanese caption line at 74 % white) while the export, which paints in
 * document order with the captions after the layers, drew it white (68 to 79 hot px). The end card (z 10000) stays on top.
 */
export const CAPTION_Z = 9000

/** A word written as its pieces, with a line break wherever the layout starts a new line inside it. */
function cutAtBreaks(text: string, offset: number, breaks: ReadonlySet<number>, draw: (piece: string, before: number) => React.ReactNode): React.ReactNode {
  const chars = [...text]
  const out: React.ReactNode[] = []
  let from = 0
  let at = offset
  chars.forEach((ch, k) => {
    if (k > 0 && breaks.has(at)) { out.push(<React.Fragment key={out.length}>{draw(chars.slice(from, k).join(''), from)}<br /></React.Fragment>); from = k }
    at += ch.length
  })
  out.push(<React.Fragment key={out.length}>{draw(chars.slice(from).join(''), from)}</React.Fragment>)
  return out.length === 1 ? out[0] : out
}

const CaptionsLayerLine: React.FC<LayerProps> = ({ captions, compH, fontFamily, viewerCaptions }) => {
  useFitFonts(Boolean(captions?.enabled && !captions.studio && typeof captions.style.maxLines === 'number'))
  const frame = useCurrentFrame()
  const { fps, width } = useVideoConfig()
  if (viewerCaptions?.hidden) return null
  // Captions designed in the Caption Studio carry their own pages and style: drawn by the same layout the Studio uses.
  if (captions?.enabled && captions.studio) {
    const viewerStudio = viewerCaptions ? { ...captions.studio, style: patchStudioStyle(captions.studio.style, viewerCaptions) } : captions.studio
    const studioLine = <StudioCaptionLine studio={viewerStudio} ms={(frame / fps) * 1000} width={width} height={compH} fallbackStack={fontStackById(fontFamily)} zIndex={CAPTION_Z} />
    // A viewer's size, colour, box and position go onto a copy of the Studio style, which the Studio then lays out as usual.
    const ms = (frame / fps) * 1000
    const page = captions.bilingual ? activePageAt(viewerStudio.pages, ms) : null
    const second = page ? bilingualLine(captions, viewerStudio.pages.indexOf(page)) : null
    const st0 = viewerStudio.style as unknown as { fontSize: number; positionY?: number; position?: string; color?: string }
    const baseY = Number.isFinite(st0.positionY) ? (st0.positionY as number) : ({ top: 0.08, middle: 0.5, bottom: 0.82 } as Record<string, number>)[st0.position ?? 'bottom'] ?? 0.82
    const mainPx = (Math.max(1, st0.fontSize) / 100) * compH
    const both = (
      <>
        {studioLine}
        {second ? <SecondLanguageLine text={second.text} language={second.language} compH={compH} sizePx={mainPx * 0.72} color={st0.color || '#ffffff'} fontStack={fontStackById(fontFamily)} centreY={Math.min(0.97, baseY + (mainPx * 1.45) / compH)} /> : null}
      </>
    )
    return typeof viewerCaptions?.opacity === 'number' && viewerCaptions.opacity < 1
      ? <AbsoluteFill style={{ opacity: Math.max(0, viewerCaptions.opacity), pointerEvents: 'none' }}>{both}</AbsoluteFill>
      : both
  }
  if (!captions?.enabled || captions.cues.length === 0) return null
  const rawCue = activeCue(captions.cues, frame, fps)
  if (!rawCue) return null
  const cue = rawCue
  const st = patchCaptionStyle(captions.style, viewerCaptions)
  // Other writing systems: its fonts after the look's own, a smaller size for wide letters, and right-to-left for Arabic and Hebrew.
  // The language is the saved one, or read from the letters when there is none.
  const script = scriptFor(captions.language, cue.text)
  // The size comes from the shared caption fit: the size asked for, or (with a line limit) the largest that wraps into that many lines.
  const fit = fitCaptionLine(cue.text, st, captions.language, width, compH, fontFamily)
  const fontSize = fit.fontPx
  const words = captionWords(cue, frame, fps, st.highlight)
  const second = captions.bilingual ? bilingualLine(captions, captions.cues.indexOf(cue)) : null
  const activeIdx = words.findIndex((w) => w.active)
  const [from, to] = st.windowed ? visibleWordRange(words.length, activeIdx) : [0, words.length]
  // What the exporter draws differently in a right-to-left line (mirrored brackets, letter-spacing on numbers, see `realRuns`), decided once for the whole cue.
  const runAnalysis = analyzeRuns(words.map((w) => w.text).join(' '), script.rtl)
  const wordStarts = pieceStarts(words.map((w) => w.text))
  // A script written without spaces (Japanese, Chinese, Thai, Korean): drawn in the shared layout's lines (explicit breaks), not wrapped by the browser, which breaks between any two
  // syllables or ideographs; the exporter then drew a word split over two lines as one block (final43).
  const lineStarts = !script.rtl && hasUnspacedScript(cue.text) && fit.layout.source === 'measured' && fit.layout.lines.length > 1 ? captionLineStarts(words.map((w) => w.text), fit.layout.lines) : null
  const wordOffsets: number[] = []
  words.reduce((n, w) => { wordOffsets.push(n); return n + w.text.length + 1 }, 0)
  const breakSet = lineStarts ? new Set(lineStarts) : null
  const shown = words.map((w, i) => ({ w, i })).slice(from, to)
  const { opacity, rise } = cueEntrance(cue, frame, fps)
  const edge = Math.round(compH * 0.07)
  // Placement and the manual offset live on two nested elements: the outer one places (and, for a dragged height, centers with
  // translateY(-50%)), the inner caption line shifts by the offset. Two transforms on ONE element used to overwrite each other.
  // An offset never pushes the line off the frame: it is limited to the safe area.
  const wantedPx = st.offsetY ? -st.offsetY * compH : 0
  const offsetPx = wantedPx ? Math.round(clampOffsetToFrame(wantedPx, nominalCaptionTop(st, fit, compH), fit.layout.heightPx + fit.padY, compH) * 100) / 100 : 0
  const place: React.CSSProperties =
    typeof st.positionY === 'number'
      ? { top: Math.round(nominalCaptionTop(st, fit, compH) * 100) / 100 } // a dragged height: the captions are centred on it, kept inside the safe margin
      : st.position === 'top' ? { top: edge } : st.position === 'middle' ? { top: '50%', marginTop: -fontSize } : { bottom: edge }
  return (
    <AbsoluteFill style={{ zIndex: CAPTION_Z, pointerEvents: 'none', opacity: typeof viewerCaptions?.opacity === 'number' ? opacity * Math.max(0, Math.min(1, viewerCaptions.opacity)) : opacity, transform: rise ? `translateY(${rise * compH}px)` : undefined }} data-testid="captions-layer">
      <div style={{ position: 'absolute', left: '5%', right: '5%', display: 'flex', flexDirection: 'column', alignItems: 'center', ...place }}>
        <div
          data-testid="caption-line"
          style={{
            maxWidth: '100%',
            textAlign: 'center',
            ...(breakSet ? { whiteSpace: 'nowrap' as const } : {}),
            ...(offsetPx ? { transform: `translateY(${offsetPx}px)` } : {}),
            fontFamily: withScriptFonts(captionFontStack(st.fontFamily, fontStackById(fontFamily)), script),
            ...(script.rtl ? { direction: 'rtl' as const } : {}),
            fontSize,
            fontWeight: resolveWeight(st.weight, st.bold),
            lineHeight: 1.2,
            letterSpacing: st.letterSpacing !== undefined ? `${st.letterSpacing}em` : st.uppercase ? '0.02em' : '-0.005em',
            wordSpacing: st.wordSpacing ? `${st.wordSpacing}em` : undefined,
            fontStyle: st.italic ? 'italic' : undefined,
            color: st.color,
            ...(st.outline ? { WebkitTextStroke: `${(st.outline.size * 2).toFixed(3)}em ${st.outline.color}`, paintOrder: 'stroke fill' as React.CSSProperties['paintOrder'] } : {}),
            textShadow: st.box ? 'none' : st.shadow ? `0 ${st.shadow.depth}em ${(st.shadow.depth * 1.6).toFixed(3)}em ${hexWithAlpha(st.shadow.color, st.shadow.alpha)}` : TEXT_SHADOW,
            ...(st.box
              ? { background: hexWithAlpha(st.boxColor, st.boxOpacity), padding: '0.25em 0.6em', borderRadius: '0.6em' }
              : {}),
          }}
        >
          {shown.map(({ w, i }, n) => {
            const look = st.animation ? ACTIVE_WORD[st.animation] : null
            const ramp = w.active && look ? Math.min(1, (w.elapsed ?? 1) / 0.12) : 0
            const scale = look && w.active ? 1 + (look.scale - 1) * ramp : 1
            const rise = look && w.active ? look.rise * ramp : 0
            const boxed = w.active && look?.box
            const glow = w.active && look?.glow
            const karaoke = w.active && st.animation === 'karaoke'
            const pct = Math.round((w.progress ?? 0) * 100)
            return (
              <React.Fragment key={i}>
                {n > 0 ? (breakSet?.has(wordOffsets[i] ?? -1) ? <br /> : ' ') : null}
                <span
                  data-testid="caption-word"
                  data-active={w.active ? '1' : '0'}
                  style={{
                    color: karaoke ? 'transparent' : boxed ? st.color : w.active ? st.highlightColor : st.color,
                    textTransform: textTransformOf(resolveCasing(st.casing, st.uppercase)),
                    ...(scale !== 1 || rise ? { display: 'inline-block', transform: `translateY(${(rise * fontSize).toFixed(2)}px) scale(${scale.toFixed(3)})` } : {}),
                    ...(glow ? { display: 'inline-block', filter: `drop-shadow(0 0 ${glow[0]}em ${st.highlightColor}) drop-shadow(0 0 ${glow[1]}em ${st.highlightColor})` } : {}),
                    ...(boxed && look?.box ? { display: 'inline-block', background: st.highlightColor, borderRadius: `${look.box.radius}em`, padding: `${look.box.padY}em ${look.box.padX}em`, WebkitTextStroke: undefined } : {}),
                    ...(karaoke ? { background: `linear-gradient(90deg, ${st.highlightColor} ${pct}%, ${st.color} ${pct}%)`, WebkitBackgroundClip: 'text', backgroundClip: 'text', WebkitTextFillColor: 'transparent' } : {}),
                  }}
                >
                  {breakSet ? cutAtBreaks(w.text, wordOffsets[i] ?? 0, breakSet, (piece, before) => realRuns(piece, (wordStarts[i] ?? 0) + before, runAnalysis)) : realRuns(w.text, wordStarts[i] ?? 0, runAnalysis)}
                </span>
              </React.Fragment>
            )
          })}
        </div>
        {second ? <SecondLanguageLine text={second.text} language={second.language} compH={compH} sizePx={fontSize * 0.72 / Math.max(0.01, displayScale(captions.language, cue.text))} color={st.color} fontStack={captionFontStack(st.fontFamily, fontStackById(fontFamily))} outline={st.outline} /> : null}
      </div>
    </AbsoluteFill>
  )
}
