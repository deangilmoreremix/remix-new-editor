import { contractFor, layerZIndex, roleForLayer } from './mediaRoles'
import { CutoutBackdrop } from './cutout/CutoutBackdrop'
import { ownText, resolveLayerImageUrl, resolveLayerText } from './layerContent'
import { contactRows, endCardFade, endCardFrames } from './endCard'
import { logoPlateStyle } from './logoPlate'
import { useLogoNeedsPlate } from './useLogoPlate'
import { cleanCta, cleanFieldText, dedupeOffer, endCardContactLine, endCardContactParts, endCardLogoBox } from './businessLayout'
import { fitEndCardText } from './endCardFit'
import { hasMixedDirection, isRtlText, paragraphGapBefore, textLayoutEpoch, type TextLayoutResult } from './textLayout'
import { exitFactors, imageMotionTransform, revealFactors } from './imageStyle'
import { presetStyle, resolveImageLook } from './imagePresets'
import { ImageCollage, SplitPanel, StyledBusinessImage } from './StyledBusinessImage'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { brandRoleTypography, effectiveLayerFont, effectiveLayerTypography, useBrandFonts } from '../templates/brandFont'
import {
  AbsoluteFill,
  Freeze,
  Img,
  Internals,
  Loop,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion'
import * as RemotionNs from 'remotion'
import { Video, Audio } from '@remotion/media'
import { ExportOpacityGroups } from '../templates/designs/webExportCompat/ExportOpacityGroups'
import { ExportGroupMarker } from '../templates/designs/webExportCompat/ExportGroupMarker'
import { ExactAnimatedImage } from './ExactAnimatedImage'
import { planVideoSegments, sourceSecondsAtFrame, trimBeforeFrames, videoFreezeFrames, videoPlaybackRate } from './videoTiming'
import { VideoLayersLayer } from './VideoLayersLayer'
import { designSlotOf, fontStackById, isImageLayerKind, isSceneLayer, sceneLengths, toBox } from './presets'
import { darkenColor } from '../templates/designs/shared'
import { entranceFor, exitFor, itemEntrance, staggerModeFor, usesWordEntrance, wordEntrance } from './motion'
import { foldBlurPx, fxTransformParts, textRevealFor, unitMotion } from './motionFx'
import { staggerPlan } from './motionPlan'
import { MotionText } from './MotionText'
import { MainTransitionWrap, SceneTransitionSide } from './SceneTransition'
import { sceneTransitionFrames, sceneTransitionProgress } from './sceneTransition'
import { rotateCss, rotatedExtent } from './rotation'
import { isNeutralKeyframeState, keyframeStateFor, keyframeTransformParts } from './keyframes'
import { layerEffectsFilter, lookFilter } from './effects'
import { LookLayers } from './LookLayers'
import { ShapesLayer } from './ShapesLayer'
import { maskClipPathFor } from './shapeExtras'
import { MASK_MAIN_TARGET } from './shapes'
import { MotionBlurWrap, useShiftedFrame } from './MotionBlurWrap'
import { isMotionBlurActive } from './motionBlur'
import { LottieLayer } from './LottieLayer'
import { hasFocus } from './focusTrack'
import { FocusBackdrop } from './FocusBackdrop'
import { effectiveTracks, isAudible, trackGainAt, trackWindow, videoGainAt } from './audioMix'
import { LiveEnvelopeAudio, useEnvelopeEngineFor } from './LiveEnvelopeAudio'
import { mixPlanKey } from './audioEnvelope'
import { TextBackgroundBox } from './TextBackgroundBox'
import { applyTextCase, needsOutlineUnderlay, outlineUnderlayCss, textGroupOpacity } from './textTypography'
import { audioClockLeadFrames } from './audioClock'
import { lookStyleEffects } from './lookStyleEffects'
import { makeUnitGradient } from './unitGradient'
import { OutlineStrokeUnderlay, StrokedCtaLabel, analyzeRuns, breakParts, pieceStarts, realRuns, strokedParts, strokeUnderlayEligible, strokeUnitEligible, type BidiContext } from './OutlineStrokeUnderlay'
import { BlurGroupMark, TextOpacityGroup } from './TextOpacityGroup'
import { accentRuleStyle, ctaPillStyle, endCardBackground, isSingleLineBox, layerTextStyle, roleFontWeight, textAlignFor, TEXT_SHADOW, type TextStyleKind } from './textStyle'
import { hasTextScrim, scrimForBox, scrimPeakAt, scrimStyle, withScrimFloor } from './scrim'
import { layerBoxMetrics } from '../guided/overlayGeometry'
import { resolveDesignSlotValues } from './designSlots'
import { toPlayablePreviewMediaUrl } from './remoteMedia'
import { CaptionsLayer } from './CaptionsLayer'
import { clearCaptions } from '../captions/captionReflow'
import { composePictureFilter, coverRect } from './viewerOverride'
import {
  clearPreviewMediaFailure,
  emitPreviewMediaFailure,
  previewMediaLabel,
} from './previewMediaEvents'
import { getRemotionDesignTemplate, subscribeRemotionDesignRegistry } from '../templates'
import type {
  RemotionDesignComponentProps,
  RemotionDesignTemplate,
} from '../templates/types'
import type {
  PreviewInputProps,
  PreviewLayer,
  PersonalizationPreviewSettings,
} from './types'

const TEXT_LAYER_KINDS: PreviewLayer['kind'][] = [
  'businessName',
  'headline',
  'offer',
  'cta',
  'tagline',
]

const PILL_TEXT_COLOR = '#000000'

/** Draws a scene through the scene transition's presentation while it blends with the video; otherwise as-is. */
function SceneBlend({ transition, blend, direction, progress, width, height, children }: { transition: import('./sceneTransition').SceneTransition | undefined; blend: number; direction: 'entering' | 'exiting'; progress: number; width: number; height: number; children: React.ReactNode }): React.JSX.Element {
  if (!transition || blend <= 0) return <>{children}</>
  return <SceneTransitionSide id={transition.id} direction={direction} progress={progress} durationFrames={blend} width={width} height={height}>{children}</SceneTransitionSide>
}

/**
 * The <Player> does not provide remotion's internal SequenceManager context and
 * never consumes its sequence registry. Remotion's media components still
 * attempt to register themselves when NODE_ENV === "test" (outside the Studio),
 * which throws without a provider. A stable local no-op keeps the composition
 * renderable under jsdom/vitest without changing browser behavior.
 */
const NOOP_SEQUENCE_MANAGER = {
  registerSequence: () => {},
  unregisterSequence: () => {},
  sequences: [],
}

/**
 * Remotion 4.0.5xx removed `Internals.SequenceManager` (the registry moved to other contexts), and reading
 * `.Provider` off `undefined` crashed EVERY render of the composition: the preview, the template cards and the
 * export all showed black. The wrapper only exists for the jsdom/test case above, so it is applied only when
 * the installed Remotion still has it; a real browser renders the children directly.
 */
function MaybeSequenceManager({ children }: { children: React.ReactNode }): React.JSX.Element {
  const Provider = (Internals as unknown as {
    SequenceManager?: { Provider?: React.ComponentType<{ value: unknown; children?: React.ReactNode }> }
  }).SequenceManager?.Provider
  return Provider ? <Provider value={NOOP_SEQUENCE_MANAGER}>{children}</Provider> : <>{children}</>
}

/** Dark text on light colors, white on dark ones (hex colors; else the default). */
export function readableTextOn(background: string, dark: string): string {
  const match = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(background.trim())
  if (!match) return dark
  const hex = match[1].length === 3 ? match[1].split('').map((c) => c + c).join('') : match[1]
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const luminance = 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
  return luminance > 0.18 ? dark : '#ffffff'
}

/**
 * Design ids we already warned about.
 *
 * The composition renders once per frame, so a missing template would print
 * the same warning hundreds of times per second. Warn once per id instead.
 */
const warnedDesignIds = new Set<string>()

function warnMissingDesignOnce(designId: string | undefined): void {
  const key = designId ?? '(none)'
  if (warnedDesignIds.has(key)) return
  warnedDesignIds.add(key)
  console.warn(
    `[personalization] No Remotion design template is registered for "${key}". The design layer will not render.`,
  )
}

/**
 * Resolves every text slot of a design.
 *
 * The shared resolver in `./designSlots` owns the precedence rule, so the
 * inspector and the render can never disagree:
 *
 *  - the PRIMARY slot takes the layer's own `text` (the legacy contract);
 *  - every other slot takes its stored override when that override is a
 *    non-empty string;
 *  - otherwise the slot falls back to its brand field.
 */
function resolveDesignTextSlots(
  design: RemotionDesignTemplate,
  layer: PreviewLayer,
  brand: PreviewInputProps['brand'],
): Record<string, string> {
  return resolveDesignSlotValues(design, layer, brand)
}

/**
 * Resolves the media a design can use.
 *
 * The layer's own image replaces the design's primary (required) media
 * binding; every other role is fed by the matching brand asset.
 */
function resolveDesignMedia(
  design: RemotionDesignTemplate,
  layer: PreviewLayer,
  brand: PreviewInputProps['brand'],
): Record<string, string | null> {
  const media: Record<string, string | null> = {}
  const declared = Array.isArray(design.media) ? design.media : []
  const primary = declared.find((binding) => binding && binding.required) ?? declared[0]
  for (const binding of declared) {
    if (!binding || typeof binding.role !== 'string') continue
    if (primary && binding.role === primary.role && layer.imageUrl) {
      media[binding.role] = layer.imageUrl
      continue
    }
    if (binding.role === 'logo') media[binding.role] = brand.logoUrl ?? null
    else if (binding.role === 'product') media[binding.role] = brand.productUrl ?? null
    else if (binding.role === 'service') media[binding.role] = brand.serviceUrl ?? null
    else media[binding.role] = null
  }
  return media
}

/** A measured end-card text drawn as the layout's own lines (nowrap rows), so the browser cannot break it differently; plain text when there was nothing to measure. */
const FitLines: React.FC<{ fit: TextLayoutResult; text: string }> = ({ fit, text }) =>
  fit.source === 'measured' ? (
    <>
      {fit.lines.map((line, i) => (
        <div key={i} style={{ whiteSpace: 'nowrap' }}>
          {line || '\u00A0'}
        </div>
      ))}
    </>
  ) : (
    <>{text}</>
  )

const EndCard: React.FC<{
  settings: PersonalizationPreviewSettings
  brand: PreviewInputProps['brand']
}> = ({ settings, brand }) => {
  const frame = useCurrentFrame()
  // The same easing the checks read (endCard.ts), so a ghost can be found in the exact frame it is in.
  const fade = endCardFade(frame)
  const logoUrl = brand.logoUrl
  // Missing / junk values draw nothing; the contact line never repeats what the call to action already says (businessLayout.ts).
  const nameText = cleanFieldText(brand.businessName)
  const contactLine = endCardContactLine(brand)
  const extraText = cleanFieldText(brand.contactExtra, { maxChars: 140 })
  const ctaText = cleanCta(brand.cta)
  // A very wide or very tall logo gets a box in its own shape instead of a thin sliver inside a square.
  const logoBox = endCardLogoBox(logoUrl ? settings.imageHints?.[logoUrl]?.aspect : undefined, settings.width, settings.height)
  // A logo tile in the brand colour vanishes on the brand-coloured card: give it a light plate.
  const logoNeedsPlate = useLogoNeedsPlate(logoUrl, settings.brandColors.primary)
  // Dark text on a light brand color, white on a dark one (was always dark).
  const onPrimary = readableTextOn(settings.brandColors.primary, PILL_TEXT_COLOR)
  const rise = Math.round(settings.height * 0.03)
  // Measured fit per element (see endCardFit.ts): the design size when it fits, smaller when a long name, URL or offer would not.
  const fitName = fitEndCardText('name', nameText, settings.width, settings.height, settings.brandFonts)
  const fitContact = fitEndCardText('contact', contactLine, settings.width, settings.height, settings.brandFonts)
  // Phone and website share a row only when it fits; on a narrow card they stack without a separator (no dangling dot).
  const contactLines = contactRows(endCardContactParts(brand).parts, settings.width * 0.88, fitContact.fontSizePx)
  const fitExtra = fitEndCardText('extra', extraText, settings.width, settings.height, settings.brandFonts)
  const fitCta = fitEndCardText('cta', ctaText, settings.width, settings.height, settings.brandFonts)
  const item = (index: number): React.CSSProperties => {
    // `endCardLogoDelay` (optional, set by the layout check) holds the logo back until what lies beneath the card has faded out.
    const e = itemEntrance(index, frame - (index === 0 ? settings.endCardLogoDelay ?? 0 : 0), settings.fps, rise)
    return { opacity: e.opacity, transform: e.translateY ? `translateY(${e.translateY}px)` : undefined }
  }

  return (
    <AbsoluteFill
      data-pz-end-card=""
      style={{
        background: endCardBackground(settings.brandColors.primary),
        // Fully opaque once faded in: overlays beneath must not ghost through the card.
        opacity: fade,
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: Math.round(settings.height * 0.02),
        pointerEvents: 'none',
      }}
    >
      {logoUrl ? (
        <Img
          src={logoUrl}
          data-testid="pz-endcard-logo"
          data-plate={logoNeedsPlate ? 'true' : 'false'}
          style={{
            width: logoBox.width,
            height: logoBox.height,
            objectFit: 'contain',
            ...(logoNeedsPlate ? logoPlateStyle(Math.min(logoBox.width, logoBox.height)) : null),
            ...item(0),
          }}
        />
      ) : null}
      {nameText ? (
        <div
          style={{
            fontFamily: fontStackById(settings.brandFonts?.heading),
            color: onPrimary,
            fontSize: fitName.fontSizePx,
            fontWeight: 800,
            ...brandRoleTypography(settings.brandFonts, 'heading', 800),
            lineHeight: 1.12,
            letterSpacing: '-0.01em',
            textAlign: 'center',
            wordBreak: 'break-word',
            width: '90%',
            ...item(1),
          }}
        >
          <FitLines fit={fitName} text={nameText} />
        </div>
      ) : null}
      {contactLine ? (
        <div
          data-testid="pz-endcard-contact"
          style={{
            fontFamily: fontStackById(settings.brandFonts?.body),
            color: onPrimary,
            fontSize: fitContact.fontSizePx,
            width: '90%',
            fontWeight: 600,
            ...brandRoleTypography(settings.brandFonts, 'body', 600),
            lineHeight: 1.2,
            letterSpacing: '0.02em',
            textAlign: 'center',
            maxWidth: '92%',
            wordBreak: 'break-word',
            ...item(2),
          }}
        >
          {contactLines.map((line) => (
            <div key={line} style={{ whiteSpace: line.length * fitContact.fontSizePx * 0.6 > settings.width * 0.9 ? 'normal' : 'nowrap' }}>{line}</div>
          ))}
        </div>
      ) : null}
      {extraText ? (
        <div
          data-testid="pz-endcard-extra"
          style={{
            fontFamily: fontStackById(settings.brandFonts?.body),
            color: onPrimary,
            fontSize: fitExtra.fontSizePx,
            fontWeight: 600,
            ...brandRoleTypography(settings.brandFonts, 'body', 600),
            lineHeight: 1.2,
            letterSpacing: '0.02em',
            textAlign: 'center',
            width: '90%',
            wordBreak: 'break-word',
            ...item(2),
          }}
        >
          <FitLines fit={fitExtra} text={extraText} />
        </div>
      ) : null}
      {ctaText ? (
        <div style={{ width: '100%', textAlign: 'center', ...item(3) }}>
          <span
            style={ctaPillStyle({
              background: settings.brandColors.accent,
              color: readableTextOn(settings.brandColors.accent, PILL_TEXT_COLOR),
              fontSizePx: fitCta.fontSizePx,
              fontFamily: settings.brandFonts?.heading,
              ...brandRoleTypography(settings.brandFonts, 'heading', 800),
            })}
          >
            {ctaText}
          </span>
        </div>
      ) : null}
    </AbsoluteFill>
  )
}

/**
 * Free, browser-based personalization preview composition. Renders the selected
 * source video (or poster image) as the background layer with the customer's
 * branding overlays on top. Never calls any paid API.
 */
/** A layer drawn at the keyframe state of the moment it is asked for (a motion-blur copy reads its own moment through `useCurrentFrame`). */
/**
 * Live preview only. A track that starts mid-play makes the Player buffer (every playing track pauses and re-schedules: the music dropped out for
 * about 0.1 s when the voice-over began, measured). A muted copy mounted from the start keeps the file's parsed input alive so the real track
 * starts without a cold open. Never mounted while rendering, so it cannot reach the export.
 */
/** Frames the audio clock leads the frame clock (0 outside the real Player, while rendering, and under test mocks of `remotion`). */
function useAudioLead(fps: number): number {
  const I = (RemotionNs as unknown as { Internals?: { SharedAudioContext?: React.Context<unknown>; Timeline?: { useTimelinePosition?: () => number } } }).Internals // (Internals is always exported; its members may be absent under test mocks)
  const ctx = I?.SharedAudioContext ? React.useContext(I.SharedAudioContext) : null
  const frame = I?.Timeline?.useTimelinePosition ? I.Timeline.useTimelinePosition() : 0
  const rendering = Boolean(useIsRendering())
  return audioClockLeadFrames(ctx as never, fps, frame, rendering)
}
function useIsRendering(): boolean {
  let hook: (() => { isRendering?: boolean }) | undefined
  try { hook = (RemotionNs as unknown as { useRemotionEnvironment?: () => { isRendering?: boolean } }).useRemotionEnvironment } catch { hook = undefined } // strict test mocks throw on a missing export
  return hook ? Boolean(hook().isRendering) : false
}

const WarmAudio: React.FC<{ src: string; startFrame: number; untilFrame: number }> = ({ src, startFrame, untilFrame }) => {
  const rendering = useIsRendering()
  if (rendering || startFrame <= 0) return null
  return <Sequence from={0} durationInFrames={untilFrame} layout="none" name="Preload"><Audio src={src} muted volume={0} /></Sequence>
}

const KeyframedNode: React.FC<{ keyframes: NonNullable<PreviewLayer['keyframes']>; offset: number; compW: number; compH: number; cx: number; cy: number; children: React.ReactNode }> = ({ keyframes, offset, compW, compH, cx, cy, children }) => {
  const state = keyframeStateFor(keyframes, useShiftedFrame(offset))
  return (
    <AbsoluteFill style={{ transform: keyframeTransformParts(state, compW, compH).join(' ') || undefined, transformOrigin: `${cx}px ${cy}px`, opacity: state.opacity, pointerEvents: 'none' }}>
      {children}
    </AbsoluteFill>
  )
}

export const PersonalizationComposition: React.FC<PreviewInputProps> = ({
  videoUrl,
  posterUrl,
  isImageSource,
  audioUrl,
  settings,
  brand,
  lumaSamples,
  viewerOverride,
  transparent = false,
}) => {
  const compFrame = useCurrentFrame()
  // A brand font on any text layer is loaded before a frame is drawn or captured (preview and export alike).
  useBrandFonts([...settings.layers.map((layer) => effectiveLayerFont(layer, settings.brandFonts)), settings.brandFonts?.heading, settings.brandFonts?.body], settings.brandFonts)
  // Timeline: opening scene, then the video, then the closing scene. `frame` is the VIDEO's own clock (0 when the video
  // starts), so every overlay, keyframe, caption and entrance below runs on it; the video's content sits in one Sequence
  // shifted by the opening scene's length, which also gives child hooks (captions, cutout) the same clock.
  const { intro: introLen, outro: outroLen } = sceneLengths(settings)
  const mainLen = Math.max(1, Math.round(settings.durationInFrames))
  const frame = compFrame - introLen
  const videoConfig = useVideoConfig()
  const compW = settings.width > 0 ? settings.width : videoConfig.width
  const compH = settings.height > 0 ? settings.height : videoConfig.height
  const [mediaFailed, setMediaFailed] = useState(false)
  // Captions the customer has not placed are kept off the layers they would cover (a pure function of the settings, so preview, editor and export agree).
  const clearedCaptions = useMemo(
    () => clearCaptions(settings.captions, brand, { width: compW, height: compH, fps: settings.fps, layers: settings.layers, brandFonts: settings.brandFonts }),
    [settings.captions, brand, compW, compH, settings.fps, settings.layers, settings.brandFonts, textLayoutEpoch()],
  )

  // The design catalog registers itself on import. Re-render when the registry
  // changes so a design that lands after the first paint is picked up.
  const [, setRegistryVersion] = useState(0)
  useEffect(
    () => subscribeRemotionDesignRegistry(() => setRegistryVersion((version) => version + 1)),
    [],
  )

  // A browser media element that cannot be decoded/loaded (codec, network or
  // CORS restrictions on unusual remote URLs) would otherwise surface as an
  // unhandled error from the media component. Record it and render the same
  // static fallback used when no video is selected. `'fallback'` is the
  // component's own default action (it may retry through its HTML fallback);
  // during a web-renderer export the same failure cancels the render with an
  // actionable error instead of silently producing a broken video.
  const handleMediaError = useCallback((): 'fallback' => {
    setMediaFailed(true)
    // Report the failure on the module-level channel so the player wrapper can
    // show an actionable message instead of a silent placeholder. The local
    // `mediaFailed` state above still drives the poster fallback.
    emitPreviewMediaFailure({
      videoUrl: videoUrl ?? null,
      posterUrl: posterUrl ?? null,
      label: previewMediaLabel(videoUrl ?? null),
      reason: 'MEDIA_ELEMENT_ERROR',
    })
    return 'fallback'
  }, [videoUrl, posterUrl])

  // Switching videos in the wizard must clear a failure recorded for the
  // previously selected source, in the composition and on the shared channel.
  useEffect(() => {
    setMediaFailed(false)
    clearPreviewMediaFailure()
  }, [videoUrl])

  // Keyframes move, scale, tilt and fade a layer on top of its own animation. They are applied by wrapping whatever the
  // layer draws, about the layer's own center, and only while a keyframe is actually changing something, so a layer
  // without keyframes is drawn exactly as before.
  const withKeyframes = (layer: PreviewLayer, node: React.ReactNode): React.ReactNode => {
    if (!node || layer.kind === 'design' || !layer.keyframes?.length) return node
    const state = keyframeStateFor(layer.keyframes, frame)
    const blur = layer.effects?.motionBlur
    if (isNeutralKeyframeState(state) && !isMotionBlurActive(blur)) return node
    const m = layerBoxMetrics(layer, compW, compH, isImageLayerKind(layer.kind) ? undefined : resolveLayerText(layer, brand), settings.brandFonts)
    const cx = m.leftPx + m.widthPx / 2
    const cy = m.topPx + m.heightPx / 2
    // Motion blur / trail: the moving layer is drawn at several moments, each copy reading its own keyframe state.
    if (isMotionBlurActive(blur)) {
      return (
        <MotionBlurWrap key={layer.id} motion={blur} zIndex={layerZIndex(roleForLayer(layer), visibleLayers.indexOf(layer))}>
          <KeyframedNode keyframes={layer.keyframes} offset={compFrame - frame} compW={compW} compH={compH} cx={cx} cy={cy}>{node}</KeyframedNode>
        </MotionBlurWrap>
      )
    }
    return (
      <AbsoluteFill
        key={layer.id}
        style={{
          zIndex: layerZIndex(roleForLayer(layer), visibleLayers.indexOf(layer)),
          transform: keyframeTransformParts(state, compW, compH).join(' ') || undefined,
          transformOrigin: `${cx}px ${cy}px`,
          opacity: state.opacity,
          pointerEvents: 'none',
        }}
      >
        {node}
      </AbsoluteFill>
    )
  }
  // The footage's look: a filter on the picture itself, plus color overlays and a vignette drawn over it (LookLayers).
  // A viewer's own picture adjustment (viewing only) is added after the project's look; with none, this is just the look.
  const lookCss = composePictureFilter(lookFilter(settings.look), viewerOverride?.pictureCss)
  // Look > Stylize (RGB split, scanlines, pixelate): official @remotion/effects on the footage itself (video frames and the still picture).
  const styleFx = lookStyleEffects(settings.look, compW)
  const cutoutActive = Boolean(settings.cutout?.enabled && videoUrl && !isImageSource && !mediaFailed)

  // The audio mix: the video's own sound and any number of tracks, each with its own gain per frame (volume, fades, start,
  // mute and solo). The same numbers drive the live Player and the browser export.
  const mixTracks = effectiveTracks(settings, audioUrl)
  // Live preview: shape the gain at the frame the SOUND is at (see audioClock.ts); exports are unchanged (lead 0 while rendering).
  const audioLead = useAudioLead(settings.fps)
  const videoSoundSrc = videoUrl ? toPlayablePreviewMediaUrl(videoUrl) : null
  const videoEnvelope = useEnvelopeEngineFor(videoSoundSrc)
  // The video's own sound as an audio-thread envelope (live Player only); `fallback` is what plays when the engine is not in use.
  const videoSound = (o: { startFrame: number; endFrame: number; trimFrames?: number; mediaRate?: number }, fallback: React.ReactNode = null) => videoSoundSrc ? (
    <LiveEnvelopeAudio src={videoSoundSrc} fps={settings.fps} startFrame={o.startFrame} endFrame={o.endFrame} trimFrames={o.trimFrames} mediaRate={o.mediaRate}
      gainAt={(f: number) => videoGainAt(settings, f)} planKey={mixKey} fallback={fallback} />
  ) : null
  const mixKey = React.useMemo(() => mixPlanKey(settings), [settings.audioTracks, settings.ducking, settings.audioDuck, settings.mixLimiter, settings.videoVolume, settings.videoMuted, settings.videoFadeIn, settings.videoFadeOut, settings.audioSolo, settings.fps, settings.durationInFrames]) // eslint-disable-line react-hooks/exhaustive-deps

  // A shape whose `maskTarget` is the main picture / footage clips it to the shape's outline (same clip the video layers get).
  const maskMain = (el: React.ReactNode): React.ReactNode => {
    if (!settings.shapes?.some((x) => x.maskTarget === MASK_MAIN_TARGET)) return el
    const clip = maskClipPathFor(settings.shapes, MASK_MAIN_TARGET, frame, compW, compH)
    return <AbsoluteFill data-testid="main-mask" style={clip ? { clipPath: clip } : undefined}>{el}</AbsoluteFill>
  }

  const renderBackground = () => {
    if (cutoutActive && videoUrl && settings.cutout) {
      // The presenter is cut out of every frame and drawn over the chosen background by CutoutBackdrop.
      // It draws pixels only, so the source's own sound is kept with an audio-only element.
      return (
        <>
          <CutoutBackdrop videoUrl={videoUrl} cutout={settings.cutout} width={compW} height={compH} filter={lookCss} />
          {videoSound({ startFrame: 0, endFrame: settings.durationInFrames }, <Audio src={toPlayablePreviewMediaUrl(videoUrl)} volume={(f: number) => videoGainAt(settings, f)} />)}
        </>
      )
    }
    if (isImageSource && !videoUrl) {
      if (!posterUrl) return null
      return (
        <Img
          src={posterUrl}
          effects={styleFx}
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: lookCss }}
        />
      )
    }
    if (videoUrl && !mediaFailed && hasFocus(settings)) {
      // The crop follows the subject: the footage is drawn by FocusBackdrop (same code in preview and export); sound plays alongside.
      return (
        <>
          <FocusBackdrop videoUrl={videoUrl} width={compW} height={compH} videoFocus={settings.videoFocus} videoFocusTrack={settings.videoFocusTrack} filter={lookCss} />
          {videoSound({ startFrame: 0, endFrame: settings.durationInFrames }, <Audio src={toPlayablePreviewMediaUrl(videoUrl)} volume={(f: number) => videoGainAt(settings, f)} />)}
        </>
      )
    }
    if (videoUrl && !mediaFailed) {
      // One code path for same-origin and remote sources. `@remotion/media`'s
      // <Video> decodes the source with the browser's own media stack, so it is
      // the component the web renderer can also extract frames AND audio from
      // (OffthreadVideo is not supported there). `muted={false}` keeps the
      // source video's audio track in the composition so it survives export;
      // playback muting stays a Player-level concern.
      const holdFrames = settings.videoHold && settings.videoHold.fromSec > 0 ? Math.max(1, Math.round(settings.videoHold.fromSec * (settings.fps > 0 ? settings.fps : 30))) : 0
      const hold = holdFrames > 0 && settings.videoHold ? { kind: settings.videoHold.kind, fromFrame: holdFrames } : null
      const src = toPlayablePreviewMediaUrl(videoUrl)
      const trim = trimBeforeFrames(settings)
      const rate = videoPlaybackRate(settings)
      const freeze = videoFreezeFrames(settings)
      // Live Player: the sound comes from the envelope engine (audio-thread gain), so the picture's own element stays silent. Never while exporting.
      const envOn = videoEnvelope
      const dur = settings.durationInFrames
      // A line longer than the picture: 'freeze' holds the last picture in silence (the sound stops where the picture does); 'loop' plays the
      // picture, and so its sound, again from the start. The sound of each pass is its own envelope window, in composition frames.
      const holdSound = (o: { startFrame: number; endFrame: number; trimFrames?: number; mediaRate?: number }): React.ReactNode => {
        if (!hold) return videoSound(o)
        const H = hold.fromFrame
        if (hold.kind === 'freeze') return o.startFrame < Math.min(o.endFrame, H) ? videoSound({ ...o, endFrame: Math.min(o.endFrame, H) }) : null
        const passes: React.ReactNode[] = []
        for (let k = 0; k * H < dur; k++) {
          const s0 = o.startFrame + k * H, e0 = Math.min(o.endFrame + k * H, (k + 1) * H, dur)
          if (s0 < e0) passes.push(<React.Fragment key={`pass${k}`}>{videoSound({ ...o, startFrame: s0, endFrame: e0 })}</React.Fragment>)
        }
        return passes
      }
      const videoEl = (trimBefore: number, volume: number | ((f: number) => number)) => (
        <Video
          // Remote CDNs without CORS (e.g. the AI-viral demo library) are
          // streamed through the same-origin /api/media/remote proxy.
          src={src}
          muted={false}
          volume={envOn ? 0 : volume}
          // Trim and speed are plain settings, so the preview and the browser export play the same stretch of the source.
          trimBefore={trimBefore || undefined}
          playbackRate={rate}
          onError={handleMediaError}
          objectFit="cover"
          effects={styleFx}
          style={{ width: '100%', height: '100%', filter: lookCss }}
        />
      )
      // The footage's own sound as envelope windows, in composition frames. Kept OUTSIDE the Loop / Sequences that draw the picture, which
      // remount their children on every pass (a remount is an audible dropout); the windows already carry every pass of a 'loop' hold.
      const mainSound = (): React.ReactNode => {
        if (!envOn) return null
        const segs = planVideoSegments(settings)
        if (segs.length) return segs.map((s, i) => <React.Fragment key={`snd${i}`}>{holdSound({ startFrame: s.from, endFrame: s.from + s.length, trimFrames: s.trimBefore, mediaRate: s.rate })}</React.Fragment>)
        if (freeze) {
          const at = Math.min(freeze.start, Math.max(0, dur - 1))
          const resumeFrom = trim + Math.round(at * rate)
          const after = at + freeze.hold
          return <>{at > 0 && holdSound({ startFrame: 0, endFrame: at, trimFrames: trim, mediaRate: rate })}{holdSound({ startFrame: after, endFrame: dur, trimFrames: resumeFrom, mediaRate: rate })}</>
        }
        return holdSound({ startFrame: 0, endFrame: dur, trimFrames: trim, mediaRate: rate })
      }
      const playMain = (): React.JSX.Element => {
      const segments = planVideoSegments(settings)
      if (segments.length) {
        // Cut list: each stretch of the source plays in its own Sequence, back to back; the sound follows the same stretch.
        return (
          <>
            {segments.map((s, i) => (
              <Sequence key={i} from={s.from} durationInFrames={s.length} name={`Cut ${i + 1}`}>
                <Video
                  src={src}
                  muted={false}
                  volume={envOn ? 0 : (f: number) => videoGainAt(settings, f + s.from)}
                  trimBefore={s.trimBefore || undefined}
                  playbackRate={s.rate}
                  onError={handleMediaError}
                  objectFit="cover"
                  effects={styleFx}
                  style={{ width: '100%', height: '100%', filter: lookCss }}
                />
              </Sequence>
            ))}
          </>
        )
      }
      if (freeze) {
        // Freeze frame: play to the freeze point, hold that one picture (sound off), then play on from where it stopped.
        const at = Math.min(freeze.start, Math.max(0, settings.durationInFrames - 1))
        const resumeFrom = trim + Math.round(at * rate)
        const after = at + freeze.hold
        return (
          <>
            {at > 0 && <Sequence from={0} durationInFrames={at} name="Footage">{videoEl(trim, (f: number) => videoGainAt(settings, f))}</Sequence>}
            <Sequence from={at} durationInFrames={freeze.hold} name="Freeze frame"><Freeze frame={0}>{videoEl(resumeFrom, 0)}</Freeze></Sequence>
            <Sequence from={after} name="Footage after freeze">{videoEl(resumeFrom, (f: number) => videoGainAt(settings, f + after))}</Sequence>
          </>
        )
      }
      return videoEl(trim, (f: number) => videoGainAt(settings, f))
      }
      const mainVideo = playMain()
      // A line that is longer than the picture: the picture is held on its last frame, or played again from the start (set in the Smart Speech window).
      // The preview and the export both draw this, so the extra seconds look the same in both.
      if (hold?.kind === 'loop') return <><Loop durationInFrames={hold.fromFrame}>{mainVideo}</Loop>{mainSound()}</>
      if (hold?.kind === 'freeze') {
        return (
          <>
            <Sequence durationInFrames={hold.fromFrame} layout="none">{mainVideo}</Sequence>
            <Sequence from={hold.fromFrame} layout="none">
              <Freeze frame={hold.fromFrame - 1}>{videoEl(trim, 0)}</Freeze>
            </Sequence>
            {mainSound()}
          </>
        )
      }
      return <>{mainVideo}{mainSound()}</>
    }
    if (mediaFailed && posterUrl) {
      return (
        <Img
          src={posterUrl}
          effects={styleFx}
          style={{ width: '100%', height: '100%', objectFit: 'cover', filter: lookCss }}
        />
      )
    }
    return (
      <AbsoluteFill
        style={{
          background: '#0b1220',
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'column',
          gap: 12,
          pointerEvents: 'none',
        }}
      >
        <div
          style={{
            fontFamily: fontStackById(),
            color: '#dbeafe',
            fontSize: Math.round(compH * 0.045),
            fontWeight: 700,
            textAlign: 'center',
            width: '80%',
            wordBreak: 'break-word',
          }}
        >
          {brand.businessName || 'Your personalized video preview'}
        </div>
        <div
          style={{
            fontFamily: fontStackById(),
            color: 'rgba(219, 234, 254, 0.6)',
            fontSize: Math.round(compH * 0.024),
            textAlign: 'center',
            width: '80%',
          }}
        >
          Select a video or image to preview your branding
        </div>
      </AbsoluteFill>
    )
  }

  const visibleLayers = settings.layers.filter(
    (layer) =>
      layer.visible &&
      layer.kind !== 'endCard' &&
      !isSceneLayer(layer) &&
      frame >= layer.startFrame &&
      (layer.endFrame === undefined || frame <= layer.endFrame),
  )
  // The business name is on screen right now: its layer shows the brand
  // name itself (not custom text) and has faded in.
  const brandName = cleanFieldText(brand.businessName, { multiline: true }).toLowerCase()
  const businessNameShown = Boolean(brandName) && visibleLayers.some(
    (layer) =>
      layer.kind === 'businessName' &&
      resolveLayerText(layer, brand).trim().toLowerCase() === brandName &&
      layer.opacity * entranceFor(layer, frame, settings.fps).opacity > 0,
  )
  const sceneLayers = settings.layers.filter((layer) => layer.visible && isSceneLayer(layer))

  const drawnFallbackText = new Set<string>()
  // Text the customer (or the layout seed) set on a layer explicitly. A layer
  // that would only fall back to that same text is the duplicate, not it.
  const ownTextLayers = new Set<string>(
    visibleLayers
      .filter((l) => (l.kind === 'headline' || l.kind === 'tagline' || l.kind === 'businessName') && ownText(l) != null)
      .map((l) => (ownText(l) as string).trim().toLowerCase()),
  )
  const { start: endCardStart, length: endCardLen } = endCardFrames(settings.durationInFrames)

  // Opening scenes are drawn BEFORE the video and closing scenes after it, so while a scene transition blends them the entering side
  // (the video after an opening scene, the closing scene after the video) is always the one on top, as a presentation expects.
  const renderScenes = (which: 'intro' | 'outro') => sceneLayers
    .filter((layer) => (designSlotOf(layer) === 'intro') === (which === 'intro'))
    .map((layer) => {
          const design = layer.designId ? getRemotionDesignTemplate(layer.designId) : undefined
          if (!design) {
            warnMissingDesignOnce(layer.designId)
            return null
          }
          const isIntro = designSlotOf(layer) === 'intro'
          // With a scene transition the scene is held over the video for the transition's frames (the video keeps its own clock).
          const transitionFrames = sceneTransitionFrames(settings.sceneTransition, { intro: introLen, outro: outroLen }, mainLen)
          const blend = isIntro ? transitionFrames.intro : transitionFrames.outro
          const length = (isIntro ? introLen : outroLen) + blend
          const from = isIntro ? 0 : introLen + mainLen - blend
          if (length <= blend) return null
          const sceneProgress = blend > 0 && settings.sceneTransition
            ? sceneTransitionProgress(settings.sceneTransition, blend, compFrame - (isIntro ? introLen : from), settings.fps)
            : 0
          const DesignComponent = design.component
          const slots = resolveDesignTextSlots(design, layer, brand)
          const primarySlot =
            (Array.isArray(design.textSlots) ? design.textSlots : []).find((slot) => slot && slot.primary) ??
            (Array.isArray(design.textSlots) ? design.textSlots : [])[0]
          const designProps = (design.defaultProps ?? {}) as Partial<RemotionDesignComponentProps>
          // A full-screen scene fills the frame; any other design keeps its own
          // box and plays on a full-frame backdrop in the brand colour.
          const isFullScene = design.role === 'scene'
          const box = isFullScene
            ? { leftPx: 0, topPx: 0, widthPx: compW, heightPx: compH, fontSizePx: 0 }
            : toBox(layer, compW, compH)
          return (
            <Sequence key={layer.id} from={from} durationInFrames={length} name={isIntro ? 'Opening scene' : 'Closing scene'}>
              <SceneBlend transition={settings.sceneTransition} blend={blend} direction={isIntro ? 'exiting' : 'entering'} progress={sceneProgress} width={compW} height={compH}>
              <AbsoluteFill
                data-remotion-scene={isIntro ? 'intro' : 'outro'}
                style={{ background: isFullScene ? '#05070a' : darkenColor(settings.brandColors.primary, 0.14) }}
              >
                <AbsoluteFill
                  data-remotion-design-id={design.id}
                  style={{ left: box.leftPx, top: box.topPx, width: box.widthPx, height: box.heightPx ?? compH, pointerEvents: 'none' }}
                >
                  <DesignComponent
                    {...designProps}
                    text={primarySlot ? (slots[primarySlot.key] ?? '') : ''}
                    textSlots={slots}
                    colors={{
                      primary: settings.brandColors.primary,
                      accent: settings.brandColors.accent,
                      text: settings.brandColors.text,
                      backgroundDim: settings.brandColors.backgroundDim,
                    }}
                    media={resolveDesignMedia(design, layer, brand)}
                    box={{ leftPx: box.leftPx, topPx: box.topPx, widthPx: box.widthPx, heightPx: box.heightPx ?? compH }}
                    width={compW}
                    height={compH}
                    frame={Math.max(0, compFrame - from)}
                    fps={settings.fps}
                    opacity={1}
                    color={layer.color ?? settings.brandColors.text}
                    fontFamily={effectiveLayerFont(layer, settings.brandFonts)}
                    logoIsLight={Boolean(brand.logoUrl && settings.imageHints?.[brand.logoUrl]?.lightLogo)}
                  />
                  <ExportOpacityGroups designId={design.id} />
                </AbsoluteFill>
              </AbsoluteFill>
              </SceneBlend>
            </Sequence>
          )
        })
  return (
    <MaybeSequenceManager>
    <AbsoluteFill style={{ background: transparent ? 'transparent' : '#05070a' }}>
      {/* The opening scene plays first; the video and everything on it live on the video's own clock, which starts after it. */}
      {renderScenes('intro')}
      <Sequence from={introLen} durationInFrames={mainLen} layout="none" name="Your video">
      <MainTransitionWrap transition={settings.sceneTransition} intro={introLen} outro={outroLen} mainLen={mainLen} compFrame={compFrame} fps={settings.fps} width={compW} height={compH}>
      {!transparent && maskMain(renderBackground())}
      {(() => {
        // A viewer's own strip over captions that are part of the source footage. Sits above the video, below every overlay.
        const cover = transparent ? null : coverRect(viewerOverride?.cover)
        if (!cover) return null
        return (
          <div
            data-testid="viewer-cover"
            style={{
              position: 'absolute', left: 0, right: 0, top: `${cover.top * 100}%`, height: `${cover.height * 100}%`, pointerEvents: 'none',
              ...(cover.mode === 'solid' ? { background: '#000' } : { backdropFilter: 'blur(22px)', WebkitBackdropFilter: 'blur(22px)', background: 'rgba(0,0,0,0.25)' }),
            }}
          />
        )
      })()}
      <LookLayers look={settings.look} />
      {mixTracks.map((track) => {
        // A muted (or not soloed) track mounts nothing, so it costs nothing and cannot leak into the export.
        const w = trackWindow(track, settings.fps, settings.durationInFrames)
        if (!isAudible(track, settings.audioSolo)) return null
        return (
          <React.Fragment key={track.id}>
          {/* Live Player: the gain is an audio-thread envelope of the plan (audioEnvelope.ts), so a stalled main thread cannot collapse a duck/fade ramp into one step. Export and fallback: Remotion's <Audio> below. */}
          <LiveEnvelopeAudio
            src={toPlayablePreviewMediaUrl(track.url)}
            fps={settings.fps}
            startFrame={w.startFrame}
            endFrame={w.endFrame ?? settings.durationInFrames}
            trimFrames={w.trimFrames}
            loop={track.loop === true}
            gainAt={(f: number) => trackGainAt(track, f, settings.fps, settings.durationInFrames, settings.audioSolo, { ...settings, audioTracks: mixTracks })}
            planKey={mixKey}
            fallback={<>
          <WarmAudio src={toPlayablePreviewMediaUrl(track.url)} untilFrame={w.startFrame + settings.fps} startFrame={w.startFrame} />
          <Sequence from={w.startFrame} durationInFrames={w.endFrame !== undefined ? w.endFrame - w.startFrame : undefined} layout="none">
            <Audio
              src={toPlayablePreviewMediaUrl(track.url)}
              trimBefore={w.trimFrames || undefined}
              loop={track.loop === true}
              // Without this, Remotion hands the volume callback the frame WITHIN the loop pass, so fades, volume points and ducking restarted on every repeat.
              loopVolumeCurveBehavior="extend"
              volume={(localFrame: number) => trackGainAt(track, localFrame + w.startFrame + audioLead, settings.fps, settings.durationInFrames, settings.audioSolo, { ...settings, audioTracks: mixTracks })}
            />
          </Sequence>
            </>}
          />
          </React.Fragment>
        )
      })}
      {!transparent && <AbsoluteFill
          style={{
            background: '#000',
            opacity: settings.brandColors.backgroundDim,
            pointerEvents: 'none',
          }}
        />}
        {visibleLayers.map((layer) => withKeyframes(layer, (() => {
          const isImage = isImageLayerKind(layer.kind)
          const isText = TEXT_LAYER_KINDS.includes(layer.kind)
          const isDesign = layer.kind === 'design'
          if (!isImage && !isText && !isDesign) return null
          const text = isText ? applyTextCase(resolveLayerText(layer, brand), layer.typography?.textCase) : ''
          const imageUrl = isImage ? resolveLayerImageUrl(layer, brand) : ''
          if (isText && !text.trim()) return null
          // An offer that only falls back to a value identical to the headline or the name adds nothing (businessLayout.ts).
          if (layer.kind === 'offer' && ownText(layer) == null && !dedupeOffer(text, { headline: cleanFieldText(brand.headline), businessName: cleanFieldText(brand.businessName) })) return null
          // A headline/tagline with no text of its own that would only repeat
          // the business name already on screen isn't drawn twice.
          if (
            (layer.kind === 'headline' || layer.kind === 'tagline') &&
            ownText(layer) == null &&
            businessNameShown &&
            text.trim().toLowerCase() === brandName
          ) return null
          if (isImage && !imageUrl) return null
          // A headline/tagline that falls back to the SAME text an earlier
          // visible headline/tagline/name layer already draws (e.g. a layout
          // whose headline and tagline both default to the business name) is
          // a duplicate, not a second message. Own text always draws.
          if (
            (layer.kind === 'headline' || layer.kind === 'tagline') &&
            ownText(layer) == null &&
            (drawnFallbackText.has(text.trim().toLowerCase()) ||
              ownTextLayers.has(text.trim().toLowerCase()))
          ) return null
          if (isText && (layer.kind === 'headline' || layer.kind === 'tagline' || layer.kind === 'businessName')) {
            drawnFallbackText.add(text.trim().toLowerCase())
          }

          const box = toBox(layer, compW, compH, isText ? text : undefined, settings.brandFonts)
          const entrance = entranceFor(layer, frame, settings.fps, Math.min(compW, compH) / 1080)
          // Text and CTA fade-and-lift out before their end frame (images have their own exit).
          const exit = isText ? exitFor(layer, frame) : { opacity: 1, translateY: 0 }
          const textColor =
            layer.color ??
            (layer.kind === 'cta' ? settings.brandColors.accent : settings.brandColors.text)
          const transformParts: string[] = []
          // Effect animations (flip, glitch, pulse, shake, float) add their own transform in front of the entrance's.
          if (entrance.fx) transformParts.push(...fxTransformParts(entrance.fx))
          if (entrance.translateX) transformParts.push(`translateX(${entrance.translateX}px)`)
          if (entrance.translateY + exit.translateY) transformParts.push(`translateY(${entrance.translateY + exit.translateY}px)`)
          if (entrance.scale !== 1) transformParts.push(`scale(${entrance.scale})`)
          // Images rotate on their (explicitly sized) wrapper. Text and the CTA rotate on their own element, where the real size is
          // (their wrapper is as tall as the frame, so it would pivot about the wrong point); designs never rotate.
          const rotation = isImage ? layer.rotation : undefined
          if (rotateCss(rotation)) transformParts.push(rotateCss(rotation))

          // The layer's media role decides stacking and image fitting.
          const designForRole = isDesign && layer.designId ? getRemotionDesignTemplate(layer.designId) : undefined
          const role = roleForLayer(layer, designForRole ? { id: designForRole.id, category: designForRole.category } : null)
          const roleContract = contractFor(role)
          const layerStyle: React.CSSProperties = {
            zIndex: layerZIndex(role, visibleLayers.indexOf(layer)),
            left: box.leftPx,
            top: box.topPx,
            width: box.widthPx,
            transform: transformParts.length > 0 ? transformParts.join(' ') : undefined,
            // The wrapper runs from the layer's top to the bottom of the frame, so the default pivot (its centre) would be far below the
            // layer: a looping scale (pulse, pop) would drift it. Pivot about the layer's own centre instead.
            ...(isText && box.heightPx ? { transformOrigin: `50% ${Math.round(box.heightPx / 2)}px` } : {}),
            opacity: layer.opacity * entrance.opacity * exit.opacity,
            pointerEvents: 'none',
            filter: layerEffectsFilter(layer.effects),
          }

          if (isDesign) {
            // A design renders through its own registered component. Without a
            // registered template there is nothing to draw, so the layer is
            // skipped (and the missing template is reported once).
            const design = layer.designId ? getRemotionDesignTemplate(layer.designId) : undefined
            if (!design) {
              warnMissingDesignOnce(layer.designId)
              return null
            }
            const DesignComponent = design.component
            const slots = resolveDesignTextSlots(design, layer, brand)
            const primarySlot =
              (Array.isArray(design.textSlots) ? design.textSlots : []).find(
                (slot) => slot && slot.primary,
              ) ??
              (Array.isArray(design.textSlots) ? design.textSlots : [])[0]
            const designProps = (design.defaultProps ?? {}) as Partial<RemotionDesignComponentProps>
            // The design component lives inside a Sequence so its own
            // `useCurrentFrame()` is layer-local: the design's animation
            // starts when the layer appears, not at the composition's frame 0.
            const layerFrame = Math.max(0, frame - layer.startFrame)
            const designDuration =
              layer.endFrame === undefined
                ? undefined
                : Math.max(1, layer.endFrame - layer.startFrame)
            return (
              <AbsoluteFill
                key={layer.id}
                data-remotion-design-id={design.id}
                style={{ ...layerStyle, height: box.heightPx ?? '100%' }}
              >
                <Sequence from={layer.startFrame} durationInFrames={designDuration}>
                  <DesignComponent
                    {...designProps}
                    text={primarySlot ? (slots[primarySlot.key] ?? '') : ''}
                    textSlots={slots}
                    colors={{
                      primary: settings.brandColors.primary,
                      accent: settings.brandColors.accent,
                      text: settings.brandColors.text,
                      backgroundDim: settings.brandColors.backgroundDim,
                    }}
                    media={resolveDesignMedia(design, layer, brand)}
                    box={{
                      leftPx: box.leftPx,
                      topPx: box.topPx,
                      widthPx: box.widthPx,
                      heightPx: box.heightPx ?? compH,
                    }}
                    width={compW}
                    height={compH}
                    frame={layerFrame}
                    fps={settings.fps}
                    opacity={layer.opacity}
                    color={textColor}
                    fontFamily={effectiveLayerFont(layer, settings.brandFonts)}
                    logoIsLight={Boolean(brand.logoUrl && settings.imageHints?.[brand.logoUrl]?.lightLogo)}
                  />
                </Sequence>
                <ExportOpacityGroups designId={design.id} />
              </AbsoluteFill>
            )
          }

          if (isImage) {
            // Overlay-only styling: the file is untouched; the image's explicit role, the template
            // and the layer's own style decide how it is presented.
            const hints = settings.imageHints?.[imageUrl]
            const resolved = resolveImageLook({
              role, kind: layer.kind, layerStyle: layer.imageStyle, layerRole: layer.imageRole, hints, layout: settings.layout, aspect: settings.aspectRatio,
            })
            let style = resolved.style
            const urls = [imageUrl, ...(layer.imageUrls ?? [])].filter(Boolean)
            // A collage needs 2+ pictures; with fewer it falls back to the plain floating card.
            if (style?.presetId === 'multi-image-collage' && urls.length < 2) style = presetStyle('rounded-floating-card', settings.aspectRatio)
            const exit = style ? exitFactors(style, frame, layer.endFrame) : { opacity: 1, scale: 1 }
            const brandColors = settings.brandColors

            // Split Screen: a half-frame panel in COMPOSITION coordinates (not the layer's own box).
            if (style?.presetId === 'split-screen') {
              const side = style.splitSide ?? (compH > compW * 1.1 ? 'bottom' : 'right')
              const slide = revealFactors({ reveal: 'wipe' }, frame, layer.startFrame + (layer.animationDelay || 0))
              return (
                <AbsoluteFill key={layer.id} style={{ zIndex: layerStyle.zIndex, opacity: layer.opacity * exit.opacity * slide.progress, pointerEvents: 'none' }}>
                  <SplitPanel src={imageUrl} side={side} imageStyle={style} compWidth={compW} compHeight={compH} ImageComponent={Img as never} aspect={hints?.aspect} motion={imageMotionTransform(style, frame, layer.startFrame + (layer.animationDelay || 0), layer.endFrame ?? settings.durationInFrames)} />
                </AbsoluteFill>
              )
            }

            const reveal = style ? revealFactors(style, frame, layer.startFrame + (layer.animationDelay || 0)) : { progress: 1, scale: 1 }
            // Ken Burns and flip move the picture inside its frame; both are frame-driven, so the preview and the export agree.
            const motion = style ? imageMotionTransform(style, frame, layer.startFrame + (layer.animationDelay || 0), layer.endFrame ?? settings.durationInFrames) : undefined
            // A reveal replaces the layer's own entrance animation.
            const boxStyle = (style?.reveal === 'wipe' || style?.reveal === 'diagonal') ? { ...layerStyle, opacity: layer.opacity, transform: rotateCss(layer.rotation) || undefined } : layerStyle
            return (
              <AbsoluteFill key={layer.id} style={{ ...boxStyle, height: box.widthPx }}>
                <div style={{ position: 'absolute', inset: 0, opacity: exit.opacity, transform: exit.scale !== 1 ? `scale(${exit.scale})` : undefined }}>
                  {style?.presetId === 'multi-image-collage' ? (
                    <ImageCollage
                      urls={urls.slice(0, 4)}
                      imageStyle={style}
                      boxWidth={box.widthPx}
                      boxHeight={box.widthPx}
                      compHeight={compH}
                      compShort={Math.min(compW, compH)}
                      brand={brandColors}
                      ImageComponent={Img as never}
                      motion={motion}
                      aspects={urls.slice(0, 4).map((u) => settings.imageHints?.[u]?.aspect)}
                    />
                  ) : style ? (
                    <StyledBusinessImage
                      src={imageUrl}
                      imageStyle={style}
                      boxWidth={box.widthPx}
                      boxHeight={box.widthPx}
                      compHeight={compH}
                      compShort={Math.min(compW, compH)}
                      brand={brandColors}
                      aspect={hints?.aspect}
                      ImageComponent={Img as never}
                      revealProgress={reveal.progress}
                      revealScale={reveal.scale}
                      motion={motion}
                      AnimatedComponent={ExactAnimatedImage as never}
                    />
                  ) : (
                    <Img
                      src={imageUrl}
                      style={{ width: '100%', height: '100%', objectFit: roleContract.objectFit === 'cover' ? 'cover' : 'contain' }}
                    />
                  )}
                </div>
              </AbsoluteFill>
            )
          }

          if (layer.kind === 'cta') {
            const ctaStroke = Boolean(layer.typography?.outline && box.lines && box.lines.length > 0)
            const ctaPill = ctaPillStyle({
              background: textColor,
              color: readableTextOn(textColor, PILL_TEXT_COLOR),
              fontSizePx: box.fontSizePx,
              ...effectiveLayerTypography(layer, settings.brandFonts, roleFontWeight('cta')),
              rotation: layer.rotation,
              typography: layer.typography,
              strokeLabel: ctaStroke,
            })
            // The label's rows get the same exporter-side treatment as the headline text (mirrored brackets in right-to-left labels, see `realRuns`).
            const ctaRows = box.lines ?? []
            const ctaAnalysis = analyzeRuns(ctaRows.join(' '))
            const ctaStarts = pieceStarts(ctaRows)
            return (
              <AbsoluteFill key={layer.id} style={layerStyle}>
                {/* Flex centering keeps a pill wider than its estimated box centered on both sides. */}
                <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
                  <span
                    style={ctaPill}
                  >
                    {/* The measured rows, so the pill is exactly as wide/tall as its box and never leaves the frame. */}
                    <TextOpacityGroup inline opacity={textGroupOpacity(layer.typography)}>
                      {ctaStroke && layer.typography && box.lines ? (
                        // Outlined label: a true SVG stroke under the label rows (the pill's text-shadow ring is not used).
                        <StrokedCtaLabel typography={layer.typography} fontSizePx={box.fontSizePx} pillStyle={ctaPill} lines={box.lines} paragraphStarts={box.paragraphStarts} paragraphGapPx={box.paragraphGapPx} defaultShadow="none" rows={(decorative) => box.lines!.map((line, li) => <div key={li} data-testid={decorative ? undefined : 'text-line'} style={{ whiteSpace: 'nowrap', ...(paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) ? { marginTop: paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) } : {}) }}>{realRuns(line, ctaStarts[li] ?? 0, ctaAnalysis, true)}</div>)} />
                      ) : box.lines && box.lines.length > 0
                        ? box.lines.map((line, li) => <div key={li} data-testid="text-line" style={{ whiteSpace: 'nowrap', ...(paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) ? { marginTop: paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) } : {}) }}>{realRuns(line, ctaStarts[li] ?? 0, ctaAnalysis, true)}</div>)
                        : text}
                    </TextOpacityGroup>
                  </span>
                </div>
              </AbsoluteFill>
            )
          }

          // A soft local scrim sits just behind the text and fades in and out with it.
          const metrics = hasTextScrim(layer.kind) ? layerBoxMetrics(layer, compW, compH, text, settings.brandFonts) : null
          // A rotated row is as tall as its rotated bounding box, so the band is sized to that (same center).
          const scrimBox = metrics
            ? (() => {
                const ext = rotatedExtent(metrics.widthPx, metrics.heightPx, layer.rotation ?? 0)
                const cx = metrics.leftPx + metrics.widthPx / 2
                const cy = metrics.topPx + metrics.heightPx / 2
                return { left: cx - ext.w / 2, top: cy - ext.h / 2, width: ext.w, height: ext.h }
              })()
            : null
          // Strength adapts to the measured brightness of the footage behind this text at this moment.
          const scrimPeak = scrimBox ? withScrimFloor(scrimPeakAt(lumaSamples, scrimBox, compW, compH, (cutoutActive || (videoUrl && !mediaFailed && hasFocus(settings))) ? frame / Math.max(1, settings.fps) : sourceSecondsAtFrame(settings, frame), textColor), layer.scrimStrength) : 0
          const scrim = scrimBox && scrimPeak > 0.005 ? scrimForBox(scrimBox, compW, compH) : null
          const align = textAlignFor(layer, box, compW, text)
          // The rounded multi-line text background (and the gradient's glyph extent) come from the same measured metrics the editor uses.
          const typoMetrics = layer.typography && (layer.typography.background || layer.typography.gradient) ? layerBoxMetrics(layer, compW, compH, text, settings.brandFonts) : null
          const ruleStyle = metrics
            ? accentRuleStyle(
                layer.kind, layer.animation,
                { leftPx: metrics.leftPx, topPx: metrics.topPx, widthPx: metrics.widthPx, heightPx: metrics.heightPx },
                compW, compH, settings.brandColors.accent, align, layer.rotation,
              )
            : null
          // Headlines and names enter word by word; the layer-level entrance then only drives
          // the scrim and rule, so the text is not moved twice.
          const wordMode = usesWordEntrance(layer)
          const words = text.trim().split(/\s+/).filter(Boolean)
          // What the exporter draws differently in the real text of a right-to-left paragraph (see `realRuns`), decided once for the whole text.
          const runAnalysis = analyzeRuns(text)
          const wordStarts = pieceStarts(words)
          const entryFrame = layer.startFrame + layer.animationDelay
          const unitMode = staggerModeFor(layer)
          const textReveal = textRevealFor(layer.animation, frame < entryFrame ? -1 : frame - entryFrame, settings.fps, layer.motion, box.fontSizePx)
          const shapeOpacity = layer.opacity * entrance.opacity * exit.opacity
          // The measured layout's own lines are drawn as-is (one nowrap row each), so the browser cannot re-wrap them differently from the
          // layout that sized the box, the selection box and the scrim. Justified text keeps natural wrapping, which it needs to justify.
          const drawLines = box.lines && align !== 'justify' ? box.lines : null
          const lineStarts = drawLines ? pieceStarts(drawLines) : []
          // Justified text keeps natural wrapping inside each PARAGRAPH (a line break in the text is a block boundary, as in the layout engine), so the gap between paragraphs can be drawn.
          const jParas = align === 'justify' && !drawLines && /[\r\n]/.test(text) ? text.replace(/\r\n?/g, '\n').split('\n') : null
          const wordsOf = (segment: string) => segment.split(/\s+/).filter(Boolean)
          // A text with both directions keeps its words as plain inline spans (fade only, no lift) so the browser's bidi ordering still sees
          // one run. Decided for the whole text, not per line: a wrapped line that holds only the Latin words of an Arabic sentence would
          // otherwise be drawn as atomic inline-blocks in a right-to-left paragraph and read backwards.
          // A forced direction (LRO / RLO) also needs the plain inline spans: an atomic word box would end the override at its own edge and the row could not reorder its words.
          const mixedText = hasMixedDirection(text) || Boolean(runAnalysis.open)
          // Every break-able part of every word of the text, and where a word's parts start in that list (the bidi context of a stroked part comes from its neighbours).
          const allParts = mixedText ? words.flatMap((x) => breakParts(x)) : []
          const partStart = (wordIndex: number) => words.slice(0, wordIndex).reduce((n, x) => n + breakParts(x).length, 0)
          const renderWords = (segment: string, offset: number, decorative = false, stroke?: (t: string, c?: BidiContext) => React.ReactNode, split = false) => {
            const mixed = mixedText
            return wordsOf(segment).map((word, i) => {
              const w = wordEntrance(offset + i, words.length, frame, entryFrame, settings.fps, box.fontSizePx)
              return (
                <React.Fragment key={offset + i}>
                  {/* A wrapped row starts with the override still open from the rows before it. */}
                  {i === 0 && mixed ? runAnalysis.open?.[wordStarts[offset] ?? 0] ?? null : null}
                  {i > 0 ? ' ' : null}
                  <span
                    data-testid={decorative ? undefined : 'entrance-word'}
                    style={mixed ? { opacity: w.opacity, ...(stroke ? { position: 'relative' as const } : {}) } : { display: 'inline-block', opacity: w.opacity, transform: w.translateY ? `translateY(${w.translateY}px)` : undefined, ...(stroke ? { position: 'relative' as const } : {}) }}
                  >
                    {/* Export only: a faded word is composited as one group (the renderer draws a text-shadowed glyph once per shadow plus once, so alpha < 1 stacked up to 1 - (1 - a)^3). */}
                    {w.opacity < 1 ? <ExportGroupMarker /> : null}
                    {split && mixed ? strokedParts(word, stroke, allParts, partStart(offset + i)) : <>{stroke ? stroke(word) : null}{realRuns(word, wordStarts[offset + i] ?? 0, runAnalysis)}</>}
                  </span>
                </React.Fragment>
              )
            })
          }
          // A staggered text (by character / word / line) fades its units itself, so the box keeps its own transform (and exit) but not the fade.
          const textBoxStyle: React.CSSProperties = wordMode
            ? { ...layerStyle, opacity: layer.opacity * exit.opacity, transform: exit.translateY ? `translateY(${exit.translateY}px)` : undefined }
            : unitMode
              ? { ...layerStyle, opacity: layer.opacity * exit.opacity }
              : layerStyle
          return (
            <React.Fragment key={layer.id}>
              {scrim ? (
                <AbsoluteFill
                  data-testid="text-scrim"
                  style={{ zIndex: layerStyle.zIndex, opacity: shapeOpacity, pointerEvents: 'none' }}
                >
                  <div style={scrimStyle(scrim, scrimPeak)} />
                </AbsoluteFill>
              ) : null}
              <AbsoluteFill style={textBoxStyle}>
                {typeof textBoxStyle.opacity === 'number' && textBoxStyle.opacity < 1 ? <ExportGroupMarker /> : null}
                {/* Inside the text's own wrapper, so the box moves, fades and takes effects with the text it sits behind. */}
                {typoMetrics && layer.typography?.background ? (
                  <TextBackgroundBox background={layer.typography.background} metrics={typoMetrics} align={align} rotation={layer.rotation} origin={{ leftPx: box.leftPx, topPx: box.topPx }} />
                ) : null}
                {(() => {
                  // A true SVG stroke under the text where the lines are plain left-to-right rows (see OutlineStrokeUnderlay); the ring of hard shadows otherwise.
                  const eligible = { typography: layer.typography, lines: drawLines, align, rtl: isRtlText(text), mixed: mixedText, wordMode, unitMode: Boolean(unitMode) }
                  const strokeRows = strokeUnderlayEligible(eligible)
                  // Per-word / per-character / per-line entrance and justified text: every unit carries its own stroke (see OutlineStrokeUnderlay).
                  const strokeUnits = !strokeRows && strokeUnitEligible(eligible)
                  const strokeUnder = strokeRows || strokeUnits
                  const textStyle: React.CSSProperties = {
                    ...layerTextStyle(layer.kind as TextStyleKind, {
                      typography: layer.typography,
                      strokeUnderlay: strokeUnder,
                      ink: typoMetrics ? { offsetLeftPx: (typoMetrics.inkLeftPx ?? typoMetrics.leftPx) - typoMetrics.leftPx, widthPx: typoMetrics.inkWidthPx ?? typoMetrics.widthPx, heightPx: typoMetrics.heightPx } : undefined,
                      fontSizePx: box.fontSizePx,
                      color: textColor,
                      ...effectiveLayerTypography(layer, settings.brandFonts, roleFontWeight(layer.kind as TextStyleKind)),
                      align,
                      singleLine: isSingleLineBox(box.widthPx, compW),
                      rotation: layer.rotation,
                      rtl: isRtlText(text),
                    }),
                    // Blur / mask / wipe reveals clip or blur the text block itself (its transform is left alone: that carries its placement and rotation).
                    ...(textReveal.clipPath ? { clipPath: textReveal.clipPath } : {}),
                    // Staggered text blurs per unit (the block's blur is folded into each unit): the exporter keeps only the innermost filter, so a filter on the block would show in the preview only.
                    ...(textReveal.blurPx > 0.05 && !unitMode ? { filter: `blur(${textReveal.blurPx}px)` } : {}),
                    ...(textReveal.opacity < 1 ? { opacity: textReveal.opacity } : {}),
                  }
                  // Gradient + per-unit stagger: each unit paints its own slice of the gradient (see unitGradient.ts); the block's own clip cannot reach inline-block units.
                  const g = layer.typography?.gradient
                  const unitGradient = g && unitMode && drawLines
                    ? makeUnitGradient({
                        image: `linear-gradient(${g.angle}deg, ${g.from}, ${g.to})`,
                        host: textStyle,
                        fontSizePx: box.fontSizePx,
                        lineHeightPx: (typeof textStyle.lineHeight === 'number' ? textStyle.lineHeight : Number(textStyle.lineHeight) || 1.2) * box.fontSizePx,
                        blockWidthPx: box.widthPx,
                        rowCount: drawLines.length,
                        align: align === 'center' ? 'center' : align === 'right' ? 'right' : 'left',
                        rtl: isRtlText(text),
                        ink: typoMetrics ? { offsetLeftPx: (typoMetrics.inkLeftPx ?? typoMetrics.leftPx) - typoMetrics.leftPx, widthPx: typoMetrics.inkWidthPx ?? typoMetrics.widthPx, heightPx: typoMetrics.heightPx } : undefined,
                      })
                    : undefined
                  // The block itself then carries no gradient: the exporter ignores the opacity of every unit inside a block clipped to a gradient.
                  const ownGradient: React.CSSProperties = unitGradient ? { backgroundImage: 'none', WebkitBackgroundClip: 'border-box', backgroundClip: 'border-box' } : {}
                  // One run of justified text (a paragraph, or all of it): its words, their stroke copies and bidi pieces start at the given offsets into the whole text.
                  // Justified GRADIENT text: each word is its own box (as in the outlined and per-word cases). The exporter measures a word by wrapping it in a span,
                  // and a comma that ends a justified row then moved about 5 px against the row (slice final50); inside a word box the measure is the browser's own.
                  const justifiedGradientWords = Boolean(g) && align === 'justify' && !mixedText
                  const justifiedBody = (seg: string, wordBase: number, pieceBase: number, decorative: boolean, stroke?: (t: string, c?: BidiContext) => React.ReactNode) =>
                    wordMode
                      ? renderWords(seg, wordBase, decorative, stroke, strokeUnits)
                      : strokeUnits || justifiedGradientWords
                        // Justified outlined text: the same word boxes in the text and its stroke copy, so the browser justifies both identically.
                        ? (() => {
                            // Text with both directions: a word is split where the browser may break it (after a hyphen or slash), and each part is stroked with the bidi context of its neighbours.
                            const flat = mixedText ? allParts : []
                            let at = mixedText ? partStart(wordBase) : 0
                            return wordsOf(seg).map((word, i) => {
                              const start = at
                              if (mixedText) at += breakParts(word).length
                              return (
                                <React.Fragment key={i}>
                                  {i > 0 ? ' ' : null}
                                  {mixedText && strokeUnits ? <span>{strokedParts(word, stroke, flat, start)}</span> : <span style={mixedText ? { position: 'relative' } : { display: 'inline-block', position: 'relative' }}>{stroke ? stroke(word) : null}{realRuns(word, wordStarts[wordBase + i] ?? 0, runAnalysis)}</span>}
                                </React.Fragment>
                              )
                            })
                          })()
                        : realRuns(seg, pieceBase, runAnalysis)
                  const body = (decorative: boolean, stroke?: (t: string, c?: BidiContext) => React.ReactNode) =>
                    unitMode
                      ? <MotionText lines={drawLines ?? jParas ?? [text]} rows={Boolean(drawLines)} blocks={Boolean(jParas)} paragraphStarts={drawLines ? box.paragraphStarts : undefined} paragraphGapPx={box.paragraphGapPx} mode={unitMode} frame={frame} startFrame={entryFrame} fps={settings.fps} motion={layer.motion} animation={layer.animation} fontSizePx={box.fontSizePx} revealBlurPx={textReveal.blurPx} decorative={decorative} stroke={stroke} unitGradient={unitGradient} plain={mixedText} splitParts={strokeUnits} host={textStyle} />
                      : drawLines
                      ? drawLines.map((line, li) => (
                          <div key={li} data-testid={decorative ? undefined : 'text-line'} style={{ whiteSpace: 'nowrap', ...(paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) ? { marginTop: paragraphGapBefore(box.paragraphStarts, box.paragraphGapPx, li) } : {}) }}>
                            {wordMode ? renderWords(line, drawLines.slice(0, li).reduce((n, l) => n + wordsOf(l).length, 0), decorative, stroke, strokeUnits) : line ? realRuns(line, lineStarts[li] ?? 0, runAnalysis, true) : '\u00A0'}
                          </div>
                        ))
                      : jParas
                        ? (() => {
                            const pieceAt = pieceStarts(jParas)
                            let wordBase = 0
                            return jParas.map((para, pi) => {
                              const base = wordBase
                              wordBase += wordsOf(para).length
                              return (
                                <div key={pi} data-testid={decorative ? undefined : 'text-paragraph'} style={pi > 0 && box.paragraphGapPx ? { marginTop: box.paragraphGapPx } : undefined}>
                                  {para.trim() ? justifiedBody(para, base, pieceAt[pi] ?? 0, decorative, stroke) : '\u00A0'}
                                </div>
                              )
                            })
                          })()
                        : justifiedBody(text, 0, 0, decorative, stroke)
                  return (
                    <TextOpacityGroup opacity={textGroupOpacity(layer.typography)}>
                      {/* Gradient text with an outline: the ring comes from a copy of the text UNDER the (opaque) gradient copy, because the exporter paints a shadow ring over a gradient fill. */}
                      {strokeRows && layer.typography && drawLines ? (
                        <OutlineStrokeUnderlay typography={layer.typography} fontSizePx={box.fontSizePx} widthPx={box.widthPx} hostStyle={textStyle} lines={drawLines} paragraphStarts={box.paragraphStarts} paragraphGapPx={box.paragraphGapPx} rtl={isRtlText(text)} rowUnits={unitMode && mixedText && drawLines ? (line, li) => { const plan = staggerPlan(drawLines, unitMode); return plan.lines[li].units.map((u) => ({ text: u.text, ...(u.space ? { opacity: 1 } : (() => { const m = unitMotion(u.index, plan.count, frame, entryFrame, settings.fps, layer.motion, layer.animation, box.fontSizePx, unitMode); return { opacity: m.opacity, lift: m.translateY, shiftX: m.translateX, blur: foldBlurPx(m.blurPx, textReveal.blurPx) } })()) })) } : undefined} rowWords={wordMode && mixedText ? (line, li) => { const off = drawLines.slice(0, li).reduce((n, l) => n + wordsOf(l).length, 0); return wordsOf(line).map((word, i) => ({ text: word, opacity: wordEntrance(off + i, words.length, frame, entryFrame, settings.fps, box.fontSizePx).opacity })) } : undefined} defaultShadow={TEXT_SHADOW}>{body(true)}</OutlineStrokeUnderlay>
                      ) : strokeUnits && layer.typography ? (
                        <OutlineStrokeUnderlay units mixed={mixedText} typography={layer.typography} fontSizePx={box.fontSizePx} widthPx={box.widthPx} hostStyle={textStyle} rtl={isRtlText(text)} defaultShadow={TEXT_SHADOW}>{(stroke) => body(true, stroke)}</OutlineStrokeUnderlay>
                      ) : layer.typography && needsOutlineUnderlay(layer.typography) ? (
                        <div aria-hidden="true" data-testid="text-outline-underlay" style={{ position: 'absolute', left: 0, top: 0, width: '100%', pointerEvents: 'none' }}>
                          <div style={{ ...textStyle, ...(outlineUnderlayCss(layer.typography, box.fontSizePx) as React.CSSProperties), ...(textReveal.blurPx > 0.05 && !unitMode ? { filter: `blur(${textReveal.blurPx}px)` } : {}) }}>{unitMode ? null : <BlurGroupMark blurPx={textReveal.blurPx} />}{body(true)}</div>
                        </div>
                      ) : null}
                      {/* Above its outline underlay (an absolutely positioned sibling paints over an unpositioned one, which hid multi-line text in the live view). */}
                      <div style={strokeUnder || (layer.typography && needsOutlineUnderlay(layer.typography)) || layer.typography?.background ? { ...textStyle, ...ownGradient, position: textStyle.position ?? 'relative', zIndex: 1 } : { ...textStyle, ...ownGradient }}>{unitMode ? null : <BlurGroupMark blurPx={textReveal.blurPx} />}{body(false)}</div>
                    </TextOpacityGroup>
                  )
                })()}
              </AbsoluteFill>
              {ruleStyle ? (
                <AbsoluteFill
                  data-testid="headline-rule"
                  style={{ zIndex: layerStyle.zIndex, opacity: shapeOpacity, pointerEvents: 'none' }}
                >
                  <div style={ruleStyle} />
                </AbsoluteFill>
              ) : null}
            </React.Fragment>
          )
        })()))}
        <ShapesLayer shapes={settings.shapes} frame={frame} fps={settings.fps} compW={compW} compH={compH} fallbackFont={settings.brandFonts?.heading} />
        <LottieLayer clips={settings.lotties} frame={frame} fps={settings.fps} compW={compW} compH={compH} mainLen={mainLen} masks={settings.shapes} />
        <VideoLayersLayer layers={settings.videoLayers} frame={frame} fps={settings.fps} compW={compW} compH={compH} mainLen={mainLen} resolveSrc={toPlayablePreviewMediaUrl} masks={settings.shapes} />
        <CaptionsLayer captions={clearedCaptions} compH={compH} viewerCaptions={viewerOverride?.captions} />
        {settings.showEndCard ? (
          // zIndex: layers are stacked up to stackOrder 65 * 100 + 99 (see layerZIndex), so
          // the end card needs a higher level to stay on top of layers that run to the end.
          <Sequence from={endCardStart} durationInFrames={endCardLen} style={{ zIndex: 10000 }}>
            <EndCard settings={settings} brand={brand} />
          </Sequence>
        ) : null}
      </MainTransitionWrap>
      </Sequence>
        {renderScenes('outro')}
      </AbsoluteFill>
    </MaybeSequenceManager>
  )
}
