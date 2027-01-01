/**
 * Shared types for the Personalization Modal's free Remotion preview.
 * Normalized coordinates (0..1 fractions of composition width/height) are used
 * so saved placements correspond to the actual video resolution.
 */

import type { ImageHints, ImageRole, ImageStyle } from './imageStyle'

export type PreviewLayoutId =
  | 'business-introduction'
  | 'product-showcase'
  | 'service-promotion'
  | 'special-offer'
  | 'branded-ending'

export type PreviewLayerKind =
  | 'logo' | 'businessName' | 'headline' | 'offer' | 'cta'
  | 'productImage' | 'serviceImage' | 'tagline' | 'endCard'
  /** A registered Remotion design rendered by its own component. */
  | 'design'

export type PreviewAnimationId =
  | 'none' | 'fade' | 'slide-up' | 'slide-down' | 'slide-left'
  | 'pop' | 'logo-reveal' | 'lower-third' | 'cta-pulse'
  /** Motion library additions (text reveals and effect loops); see `motionFx.ts`. */
  | 'typewriter' | 'blur-in' | 'mask-reveal' | 'wipe' | 'flip' | 'glitch' | 'pulse' | 'shake' | 'float'

export type PreviewPositionId =
  | 'top-left' | 'top-center' | 'top-right' | 'center'
  | 'lower-third' | 'bottom-left' | 'bottom-center' | 'bottom-right'

/** The four standard shapes, plus 4:3 (classic/tablet) and 21:9 (ultra-wide / cinematic). The extra two are additive: saved projects keep their own value. */
export type PreviewAspectRatio = '16:9' | '9:16' | '1:1' | '4:5' | '4:3' | '21:9'

export interface PreviewLayer {
  /** Stable id: the layer kind, optionally suffixed (e.g. 'headline-2'). */
  id: string
  kind: PreviewLayerKind
  visible: boolean
  /** Left edge of the layer box as a 0..1 fraction of composition width. */
  x: number
  /** Top edge of the layer box as a 0..1 fraction of composition height. */
  y: number
  /** Multiplier on the kind's default size (1 = default at composition height). */
  scale: number
  animation: PreviewAnimationId
  /** Animation delay in frames. */
  animationDelay: number
  /** Optional motion controls (spring, easing, direction, distance, intensity, stagger, loop). Absent = the animation's defaults. */
  motion?: import('./motionFx').LayerMotion
  /** First frame the layer is visible at (0 = from start). */
  startFrame: number
  /** Last frame the layer is visible at; undefined = composition end. */
  endFrame?: number
  /** 0..1 layer opacity. */
  opacity: number
  /**
   * Rotation in degrees, clockwise, about the center of the drawn box, normalized to (-180, 180]. Absent = not rotated.
   * Only text, CTA and image layers rotate (see `userRotatable` in mediaRoles).
   */
  rotation?: number
  /**
   * Values the layer takes at chosen moments (move, size, fade, tilt). Changes to the layer's own values, not
   * absolutes, so a layout change still applies. Optional so saved projects restore unchanged.
   */
  keyframes?: import('./keyframes').LayerKeyframe[]
  /** Brightness, contrast, saturation, blur, glow and shadow for this layer. Optional so saved projects restore unchanged. */
  effects?: import('./effects').LayerEffects
  /** Text content for text-bearing layers. */
  text?: string
  /** Accent/text color (hex). Falls back to brandColors.text. */
  color?: string
  /** Optional font family stack for text layers. */
  fontFamily?: string
  /** Horizontal text alignment inside the layer's box. Absent = automatic (centered, or left in a left-margin column), as before. */
  textAlign?: import('./textLayout').HorizontalAlign
  /** Where the layer's y anchors its text block: top (default, as before), middle or bottom. */
  verticalAlign?: import('./textLayout').VerticalAlign
  /**
   * Text only: the part of the frame this text must stay inside (0..1 fractions of the width, and optionally the lowest y the block may
   * reach). Set by `withTextColumns` (textColumn.ts) when a product / service picture sits beside the text, so a long headline or a
   * two-line call to action wraps and shrinks inside its own column instead of running over the picture. Absent = the full width as before.
   */
  column?: { left: number; right: number; bottom?: number }
  /** Most lines the text may wrap to; the font is reduced to honor it. Absent = unlimited. */
  maxLines?: number
  /**
   * Optional text typography (tracking, line spacing, case, opacity, outline, shadow, gradient, background box, manual size, fit, anchor).
   * Absent = the layer is drawn exactly as before. See `textTypography.ts`.
   */
  typography?: import('./textTypography').LayerTypography
  /** Anchor image URL for image layers (resolved by the caller). */
  imageUrl?: string
  /**
   * Id of the registered Remotion design this layer renders.
   *
   * Only set on `design` layers. Optional so projects saved before the design
   * registry existed still restore.
   */
  designId?: string
  /**
   * Per-slot text overrides for a `design` layer, keyed by
   * `RemotionDesignTextSlot.key`.
   *
   * The PRIMARY slot is NOT stored here: it keeps using `layer.text`.
   * Only the secondary slots appear in this map, so a design that declares
   * no primary slot stores every slot here.
   *
   * Absent => the slot falls back to its brand field.
   */
  textSlotOverrides?: Record<string, string>
  /**
   * The customer locked this layer: placement and reflow never move it, and
   * the editor will not drag it until it is unlocked.
   */
  locked?: boolean
  /**
   * How an image layer is drawn (shape, corner radius, border, shadow, fit, crop,
   * exit). Absent or `auto` = the system chooses from the role and what is known
   * about the image; a customer edit makes it theirs. Overlay-only: the original
   * file is never modified.
   */
  imageStyle?: ImageStyle
  /** Extra pictures for the multi-image presets (collage), customer-picked from the library (≤ 4 with the main one). */
  imageUrls?: string[]
  /** The customer's explicit role for this picture (food, real estate, portrait…); wins over the discovery category. */
  imageRole?: ImageRole
  /**
   * Who decided the layer's current position: `manual` = the customer (drag,
   * resize or a position preset) — the placement engine never moves it on its
   * own; `recommended` = the placement engine. Absent = the template default.
   */
  placementSource?: 'manual' | 'recommended'
  /** Optional floor (0..0.85) for the soft dark band behind this text: a readability correction that never changes the text colour. Absent = adaptive scrim only. */
  scrimStrength?: number
}

/** A rectangle in normalized frame coordinates; (x, y) is the TOP-LEFT corner. */
export interface NormRect {
  x: number
  y: number
  w: number
  h: number
}

/** A region overlays must not cover (the footage's subject, a baked-in graphic…). */
export interface ProtectedZone extends NormRect {
  id: string
  label: string
  /** `template` = declared by the template/source, `user` = marked by the customer. */
  source: 'template' | 'user'
}

export interface PreviewBrandColors {
  primary: string
  accent: string
  text: string
  /** Dim overlay opacity 0..1 behind overlays for legibility. */
  backgroundDim: number
}

export interface PreviewVideoRef {
  url: string
  poster: string | null
  title: string
  kind: 'demo' | 'uploaded' | 'saved' | 'source' | 'motion-template' | 'recast'
  demoId?: string
  /** For `kind: 'motion-template'`: the canonical component name of the selected
   *  Motion Studio shot, used to resolve the recipe in `/studio/motion-studio`
   *  (e.g. "CrashImpactReal"). */
  templateId?: string
  /** For `kind: 'motion-template'`: the card slug (e.g. "crash-zoom-punch")
   *  distinguishing a multi-style card from its sibling style. */
  templateSlug?: string
  /** For `kind: 'motion-template'`: source repository tag — always
   *  `"motion-studio"` for catalog-derived templates; the studio handoff uses
   *  this to locate the matching recipe. */
  sourceRepo?: string
  /** For `kind: 'recast'`: the video shown before the recast, so "Use
   *  original video" goes back to this project's own footage. Saved and
   *  restored with the preview, so it never comes from another project. */
  beforeRecast?: PreviewVideoRef | null
  /** Sound played under this video when it has none of its own: a Full Body
   *  Recast comes back silent, so "Keep the original video's sound" plays
   *  the performance clip's sound with it. A chosen audio track wins. */
  audioUrl?: string | null
}

/** Optional customer audio track applied to the personalized preview. */
export interface PreviewAudioSelection {
  url: string
  name: string
}

export interface PersonalizationPreviewSettings {
  layout: PreviewLayoutId
  layers: PreviewLayer[]
  brandColors: PreviewBrandColors
  aspectRatio: PreviewAspectRatio
  fps: number
  durationInFrames: number
  /** Where in the source video playback starts, in seconds (a trim of the beginning). Absent = 0. Preview and export both honour it. */
  videoTrimStart?: number
  /** Source playback speed: 0.25 (slow motion) to 4 (fast). Absent = 1. Preview and export both honour it. */
  videoRate?: number
  /** When the video is made longer than its picture: from which second the picture is held on its last frame ('freeze') or played again from the start ('loop'). Preview and export both honour it. */
  videoHold?: { kind: 'freeze' | 'loop'; fromSec: number }
  /** A freeze frame on the source video: from `at` seconds into the OUTPUT the picture holds for `hold` seconds (sound muted), then plays on from where it stopped. Absent = no freeze. */
  videoFreeze?: { at: number; hold: number }
  /** A cut list for the source video: stretches of the clip (source seconds, optional speed) played back to back in this order. When present it replaces trim, speed and freeze. Absent = the clip plays as one piece. */
  videoSegments?: { start: number; end: number; rate?: number }[]
  /** Extra video clips placed on the frame (picture-in-picture). Optional so saved projects restore unchanged. */
  videoLayers?: import('./videoLayers').VideoLayer[]
  /** "Show when spoken" cues: price, testimonial, lower third, motion graphic, transition and clip items tied to the words that introduce them. */
  spokenCues?: import('../localAI/speech/spokenCues').SpokenCue[]
  showEndCard: boolean
  /** Frames the end card's logo is held back before it fades in (0 to 12). Set by the layout check when the logo would ghost over a design's text or a layer; absent = 0. */
  endCardLogoDelay?: number
  /** The brand's heading and body fonts (embedded fonts only). A layer with its own font keeps it. */
  brandFonts?: {
    heading?: string
    body?: string
    /** The weight (100-800) and style the website draws each in; snapped to a face the font ships when drawn. */
    headingWeight?: number
    bodyWeight?: number
    headingStyle?: 'normal' | 'italic'
    bodyStyle?: 'normal' | 'italic'
  }
  /** Composition width in px. */
  width: number
  /** Composition height in px. */
  height: number
  /** Customer-selected audio track, or null when none is chosen. */
  audio: PreviewAudioSelection | null
  /**
   * The audio mix: tracks (music, voiceover) with volume, fades, start and trim, plus the video's own sound.
   * Optional so projects saved before the mix existed restore unchanged; `audio` above keeps working as one track.
   */
  audioTracks?: import('./audioMix').AudioTrack[]
  /** Animations from the Timeline Editor's library, drawn over the video by the timeline's engine (see libraryAnimations.ts). */
  libraryAnimations?: import('./libraryAnimations').LibraryAnimation[]
  /** Lowers music while narration plays (see audioMix.duckGainAt). */
  ducking?: import('./audioMix').DuckingSettings
  /** Runtime only (never saved): the final-mix safety limiter's gain per frame. */
  mixLimiter?: import('./audioMix').MixLimiterPlan
  videoVolume?: number
  /** Music ducks under voiceover tracks (see audioMix.ts). Absent = no ducking. */
  audioDuck?: import('./audioMix').AudioDuck
  /**
   * Where the footage is anchored when the frame is narrower than the video (0..1 from the left/top; default centre).
   * Moves the crop toward the subject for 9:16, 1:1 and 4:5 versions; preview and export use the same value.
   */
  videoFocus?: { x: number; y: number }
  /** A moving anchor that overrides `videoFocus`: the crop follows the subject over time (see focusTrack.ts). */
  videoFocusTrack?: import('./focusTrack').FocusPoint[]
  /** Size of the footage the focus track was planned from, so the track can be re-planned for another video shape. */
  videoFocusSrc?: { w: number; h: number }
  /** Fade of the footage's own sound in/out, seconds (0 or absent = none). */
  videoFadeIn?: number
  videoFadeOut?: number
  videoMuted?: boolean
  audioSolo?: string
  /**
   * Id of the Remotion design currently applied to the preview, or null.
   *
   * Optional so projects saved before the design registry existed still
   * restore; the normalizer falls back to `null`.
   */
  remotionDesignId?: string | null
  /**
   * Regions of the footage the overlays must not cover. Optional so projects
   * saved before placement checks existed still restore.
   */
  protectedZones?: ProtectedZone[]
  /**
   * What is known about each assigned image, keyed by URL (measured aspect ratio,
   * transparent corners, an existing frame). Lets every surface — gallery card,
   * editor, preview and export — style the same image the same way.
   */
  imageHints?: Record<string, ImageHints>
  /**
   * Where each stock asset came from and its licence, keyed by asset URL (images and audio tracks). Optional so projects
   * saved before it existed restore unchanged. Used to build credits for exports (see assetProvenance.ts).
   */
  assetProvenance?: Record<string, import('../assetProvenance').AssetProvenance>
  /** A color and film look for the footage (not the brand overlays). Optional so saved projects restore unchanged. */
  look?: import('./effects').LookSettings
  /** Shape layers (rectangles, stars, arrows, lines, progress bar, counter) drawn over the video. Optional so saved projects restore unchanged. */
  shapes?: import('./shapes').ShapeLayer[]
  /** Lottie animations placed on the video. Optional so saved projects restore unchanged. */
  lotties?: import('./lottie').LottieClip[]
  /** Timed captions over the video, with the spoken word highlighted. Optional so saved projects restore unchanged. */
  captions?: import('./captions').CaptionSettings
  /** Named looks for text layers and captions, saved with the project. Optional so saved projects restore unchanged. */
  textStyles?: import('./textStyles').SavedTextStyle[]
  /**
   * Presenter background removal. Optional so projects saved before it existed restore unchanged.
   * Settings only: the measured masks live in memory (preview/cutout/maskStore.ts), never in the project.
   */
  cutout?: import('./cutout/cutoutSettings').CutoutSettings
  /** Transition between the opening / closing scene and the video (`@remotion/transitions`). Absent = a hard cut, as before. */
  sceneTransition?: import('./sceneTransition').SceneTransition
  /**
   * Ids of the full-frame scenes that open and close the video, or null.
   * Optional so older projects restore; the normalizer falls back to nulls.
   */
  remotionSceneIds?: { intro: string | null; outro: string | null }
}

/** Where a design sits: on top of the video, or as an opening/closing scene. */
export type DesignSlot = 'overlay' | 'intro' | 'outro'

/** Layer id each design slot uses. */
export const DESIGN_SLOT_LAYER_IDS: Record<DesignSlot, string> = {
  overlay: 'design',
  intro: 'design-intro',
  outro: 'design-outro',
}

/** Everything the composition needs to render one frame-accurate scene. */
export interface PreviewInputProps {
  /** Background source media (video URL, or image URL for image sources). */
  videoUrl: string | null
  posterUrl: string | null
  isImageSource: boolean
  settings: PersonalizationPreviewSettings
  brand: {
    businessName: string
    headline: string
    offer: string
    cta: string
    phone: string
    website: string
    /** Optional extra end-card line (email / @handle) built from found contact details. */
    contactExtra?: string
    logoUrl: string | null
    productUrl: string | null
    serviceUrl: string | null
  }
  /** Durable audio track to mix into the composition, or null. */
  audioUrl: string | null
  /**
   * Measured luminance grids of the source footage (from the Layout Quality sampler), when known.
   * Lets text scrims scale with how bright the footage is behind the text. Absent = default strength.
   */
  lumaSamples?: import('./placement/types').LumaSample[]
  /**
   * Viewing-only adjustments (Improve Picture, caption controls) set by the viewer of a Player. Never saved and never
   * exported: see viewerOverride.ts. Absent = the composition renders exactly as it always has.
   */
  viewerOverride?: import('./viewerOverride').ViewerOverride
  /**
   * Export only (WebM with alpha): leave the picture transparent behind your layers: no footage, no backdrop colour, no dim. Absent = false,
   * the composition renders exactly as it always has.
   */
  transparent?: boolean
}

export const DEFAULT_PREVIEW_FPS = 30

export const DEFAULT_PREVIEW_BRAND_COLORS: PreviewBrandColors = {
  primary: '#d9ff00',
  accent: '#22c55e',
  text: '#ffffff',
  backgroundDim: 0.18,
}

export const PREVIEW_ASPECT_RATIOS: PreviewAspectRatio[] = ['16:9', '9:16', '1:1', '4:5']
/** Every shape the composition can be set to (the standard four plus 4:3 and 21:9). */
export const ALL_PREVIEW_ASPECT_RATIOS: PreviewAspectRatio[] = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']
