/**
 * Layout presets, layer factories and normalization helpers for the
 * Personalization Modal's free Remotion preview.
 *
 * All coordinates are normalized (0..1 fractions of the composition size) and
 * every x/y pair describes the CENTER of a layer box.
 */

import { brandFontStack, effectiveLayerTypography, layerWidthFactor, normalizeBrandFonts, type BrandFonts } from '../templates/brandFont'
import { anchorH, anchorV, applyTextCase, effectiveLetterSpacingEm, effectiveLineHeight, layerFontPx, normalizeTypography } from './textTypography'
import { CTA_PAD_X_EM, CTA_PAD_Y_EM, ROLE_TEXT_METRICS, TEXT_CHAR_WIDTH_RATIO as ESTIMATED_CHAR_WIDTH_RATIO, blockTop, layoutText, normalizeHorizontalAlign, normalizeVerticalAlign, type TextLayoutResult, type TextRole } from './textLayout'
import { normalizeLibraryAnimations } from './libraryAnimations'
import { normalizeShapes } from './shapes'
import { normalizeLottieClips } from './lottie'
import { normalizeCaptions } from './captions'
import { normalizeTextStyles } from './textStyles'
import { normalizeAudioDuck, normalizeAudioTracks, normalizeDucking, normalizeVideoVolume } from './audioMix'
import { normalizeFocusTrack } from './focusTrack'
import { normalizeKeyframes } from './keyframes'
import { NEW_ANIMATION_IDS, normalizeMotion } from './motionFx'
import { normalizeSceneTransition } from './sceneTransition'
import { normalizeLayerEffects, normalizeLook } from './effects'
import { normalizeCutout } from './cutout/cutoutSettings'
import { contractFor, roleForLayer } from './mediaRoles'
import { IMAGE_ROLES, ORIGINAL_STYLE, normalizeImageStyle, type ImageHints, type ImageRole } from './imageStyle'
import type {
  ProtectedZone,
  PersonalizationPreviewSettings,
  PreviewAnimationId,
  PreviewAspectRatio,
  PreviewAudioSelection,
  PreviewBrandColors,
  PreviewLayer,
  PreviewLayerKind,
  PreviewLayoutId,
  PreviewPositionId,
} from './types'
import { DEFAULT_PREVIEW_BRAND_COLORS, DEFAULT_PREVIEW_FPS, DESIGN_SLOT_LAYER_IDS } from './types'
import type { DesignSlot } from './types'
import { getRemotionDesignTemplate } from '../templates/registry'
import type {
  RemotionDesignMediaRole,
  RemotionDesignTemplate,
} from '../templates/types'
// Phase 3 decision D3: the font picker resolves everything to the bundled,
// deterministic typeface. `templates/typography` imports nothing from
// `preview/`, so this import cannot form a cycle.
import { DESIGN_FONT_STACK } from '../templates/typography'
import { normalizeAngle } from './rotation'
import { normalizeVideoFreeze, normalizeVideoSegments, videoPlaybackRate } from './videoTiming'
import { normalizeVideoLayers } from './videoLayers'
import { normalizeSpokenCues } from '../localAI/speech/spokenCues'
import { restoreProvenance } from '../assetProvenance'

const LAYER_KINDS: PreviewLayerKind[] = [
  'logo',
  'businessName',
  'headline',
  'offer',
  'cta',
  'productImage',
  'serviceImage',
  'tagline',
  'endCard',
  'design',
]

const ANIMATION_IDS: PreviewAnimationId[] = [
  'none',
  'fade',
  'slide-up',
  'slide-down',
  'slide-left',
  'pop',
  'logo-reveal',
  'lower-third',
  'cta-pulse',
  ...NEW_ANIMATION_IDS,
]

const LAYOUT_IDS: PreviewLayoutId[] = [
  'business-introduction',
  'product-showcase',
  'service-promotion',
  'special-offer',
  'branded-ending',
]

const ASPECT_RATIOS: PreviewAspectRatio[] = ['16:9', '9:16', '1:1', '4:5', '4:3', '21:9']

const IMAGE_LAYER_KINDS: PreviewLayerKind[] = ['logo', 'productImage', 'serviceImage']

export type PreviewLayerBase = Omit<PreviewLayer, 'id' | 'kind'>

const LAYER_DEFAULTS: Record<PreviewLayerKind, PreviewLayerBase> = {
  logo: {
    visible: true,
    x: 0.08,
    y: 0.08,
    scale: 0.22,
    animation: 'logo-reveal',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  businessName: {
    visible: true,
    x: 0.08,
    y: 0.3,
    scale: 0.055,
    animation: 'slide-up',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  headline: {
    visible: true,
    x: 0.08,
    y: 0.4,
    scale: 0.045,
    animation: 'slide-up',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  tagline: {
    visible: true,
    x: 0.08,
    y: 0.48,
    scale: 0.032,
    animation: 'fade',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  offer: {
    visible: true,
    x: 0.5,
    y: 0.55,
    scale: 0.05,
    animation: 'pop',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  cta: {
    visible: true,
    x: 0.5,
    y: 0.78,
    scale: 0.04,
    animation: 'cta-pulse',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
    color: DEFAULT_PREVIEW_BRAND_COLORS.accent,
  },
  productImage: {
    visible: true,
    x: 0.62,
    y: 0.55,
    scale: 0.3,
    animation: 'slide-left',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  serviceImage: {
    visible: true,
    x: 0.62,
    y: 0.55,
    scale: 0.3,
    animation: 'slide-left',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  endCard: {
    visible: true,
    x: 0.5,
    y: 0.5,
    scale: 1,
    animation: 'fade',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
  design: {
    visible: true,
    x: 0.5,
    y: 0.5,
    scale: 1,
    animation: 'fade',
    animationDelay: 0,
    startFrame: 0,
    opacity: 1,
  },
}

export function getCompositionDimensions(
  aspectRatio: PreviewAspectRatio,
): { width: number; height: number } {
  switch (aspectRatio) {
    case '9:16':
      return { width: 1080, height: 1920 }
    case '1:1':
      return { width: 1080, height: 1080 }
    case '4:5':
      return { width: 1080, height: 1350 }
    case '4:3':
      return { width: 1440, height: 1080 }
    case '21:9':
      return { width: 2520, height: 1080 }
    case '16:9':
    default:
      return { width: 1920, height: 1080 }
  }
}

export const PREVIEW_LAYOUTS: {
  id: PreviewLayoutId
  name: string
  description: string
}[] = [
  {
    id: 'business-introduction',
    name: 'Business Introduction',
    description: 'Your logo and business name with an opening headline.',
  },
  {
    id: 'product-showcase',
    name: 'Product Showcase',
    description: 'Product image with a title and promotional text.',
  },
  {
    id: 'service-promotion',
    name: 'Service Promotion',
    description: 'Service image with a description and your branding.',
  },
  {
    id: 'special-offer',
    name: 'Special Offer',
    description: 'Your promotional offer with an animated call to action.',
  },
  {
    id: 'branded-ending',
    name: 'Branded Ending',
    description: 'Logo, contact details and a final call to action.',
  },
]

export const PREVIEW_ANIMATIONS: { id: PreviewAnimationId; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade In' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'slide-down', label: 'Slide Down' },
  { id: 'slide-left', label: 'Slide In' },
  { id: 'pop', label: 'Pop' },
  { id: 'logo-reveal', label: 'Logo Reveal' },
  { id: 'lower-third', label: 'Lower Third' },
  { id: 'cta-pulse', label: 'CTA Pulse' },
  { id: 'typewriter', label: 'Typewriter (text)' },
  { id: 'blur-in', label: 'Blur In (text)' },
  { id: 'mask-reveal', label: 'Mask Reveal (text)' },
  { id: 'wipe', label: 'Wipe (text)' },
  { id: 'flip', label: 'Flip' },
  { id: 'glitch', label: 'Glitch' },
  { id: 'pulse', label: 'Pulse (loop)' },
  { id: 'shake', label: 'Shake' },
  { id: 'float', label: 'Float (loop)' },
]

export const PREVIEW_POSITIONS: {
  id: PreviewPositionId
  label: string
  x: number
  y: number
}[] = [
  { id: 'top-left', label: 'Top Left', x: 0.06, y: 0.06 },
  { id: 'top-center', label: 'Top Center', x: 0.5, y: 0.06 },
  { id: 'top-right', label: 'Top Right', x: 0.94, y: 0.06 },
  { id: 'center', label: 'Center', x: 0.5, y: 0.5 },
  { id: 'lower-third', label: 'Lower Third', x: 0.5, y: 0.72 },
  { id: 'bottom-left', label: 'Bottom Left', x: 0.06, y: 0.88 },
  { id: 'bottom-center', label: 'Bottom Center', x: 0.5, y: 0.88 },
  { id: 'bottom-right', label: 'Bottom Right', x: 0.94, y: 0.88 },
]

export const LAYER_IDS_BY_LAYOUT: Record<PreviewLayoutId, PreviewLayerKind[]> = {
  'business-introduction': ['logo', 'businessName', 'headline'],
  'product-showcase': ['logo', 'productImage', 'headline', 'offer'],
  'service-promotion': ['logo', 'serviceImage', 'headline', 'tagline'],
  'special-offer': ['headline', 'offer', 'cta'],
  'branded-ending': ['logo', 'businessName', 'cta', 'endCard'],
}

/**
 * The customer-facing font picker (Phase 3 decision D3).
 *
 * WHY THE HISTORICAL ENTRIES ARE ALL UNAVAILABLE: the four per-OS entries
 * (`inter`, `georgia`, `impact`, `monospace`) made the rendered result
 * machine-dependent — the same exported video picked SF Pro on macOS, Segoe
 * UI on Windows and whatever the generic family resolved to on Linux, so a
 * preview and its export could disagree. The bundled "Personalization Sans"
 * (see `templates/typography.ts`) is the only deterministic face, so it is
 * the only AVAILABLE entry. The historical entries stay in the list (with
 * their original stacks, as documentation of what the id used to mean) so a
 * saved layer with `fontFamily: 'georgia'` still matches an entry — but a
 * DISABLED one, and `fontStackById` resolves every id to the bundled stack.
 */
export const PREVIEW_FONTS: { id: string; label: string; stack: string; available: boolean }[] = [
  {
    id: 'inter',
    label: 'Inter (unavailable)',
    stack: 'Inter, ui-sans-serif, system-ui, sans-serif',
    available: false,
  },
  {
    id: 'georgia',
    label: 'Georgia (unavailable)',
    stack: "Georgia, 'Times New Roman', serif",
    available: false,
  },
  {
    id: 'impact',
    label: 'Impact (unavailable)',
    stack: "Impact, 'Arial Black', sans-serif",
    available: false,
  },
  {
    id: 'monospace',
    label: 'Monospace (unavailable)',
    stack: "ui-monospace, 'SF Mono', Menlo, monospace",
    available: false,
  },
  {
    id: 'personalization-sans',
    label: 'Personalization Sans',
    // `DESIGN_FONT_STACK` from `templates/typography` — the import is safe:
    // `templates/typography` imports only react, remotion and the static font
    // payload module, never anything from `preview/`, so there is no cycle.
    stack: DESIGN_FONT_STACK,
    available: true,
  },
]

/** The ONE bundled, deterministic stack — every id resolves to it. */
const BUNDLED_FONT_STACK = DESIGN_FONT_STACK

/** The default stack (no explicit family chosen) is the bundled stack. */
const DEFAULT_FONT_STACK = BUNDLED_FONT_STACK

/**
 * Resolves a layer's persisted `fontFamily` to the stack that is RENDERED.
 *
 * THE INVARIANT (Phase 3 decision D3): the rendered font MUST be the bundled
 * face for every id, so a saved Georgia layer renders with the bundled face
 * and export fidelity is guaranteed. The historical ids keep resolving (they
 * never throw, never fall into a per-OS stack) — but they resolve TO the
 * bundled stack. A customer therefore cannot force a per-OS font at all.
 */
export function fontStackById(id?: string): string {
  if (!id) return DEFAULT_FONT_STACK
  // A brand font (`brand:<embedded font>`) is the one exception: it is embedded, loaded before a frame is captured, and falls back to the bundled face.
  const brand = brandFontStack(id, BUNDLED_FONT_STACK)
  if (brand) return brand
  // The lookup stays for documentation: the id still identifies an entry, but
  // the entry's own (per-OS) stack is deliberately ignored in favour of the
  // bundled one.
  const match = PREVIEW_FONTS.find((font) => font.id === id || font.stack === id)
  return match ? BUNDLED_FONT_STACK : DEFAULT_FONT_STACK
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value : undefined
}

/** Clamps a layer into safe, renderable bounds. Returns a new object. */
export function clampLayer(layer: PreviewLayer): PreviewLayer {
  const clamp01 = (value: number) => Math.min(1, Math.max(0, value))
  const clamped: PreviewLayer = {
    ...layer,
    x: clamp01(finiteNumber(layer.x, 0)),
    y: clamp01(finiteNumber(layer.y, 0)),
    scale: Math.min(1, Math.max(0.02, finiteNumber(layer.scale, 0.02))),
    opacity: clamp01(finiteNumber(layer.opacity, 1)),
    animationDelay: Math.max(0, Math.round(finiteNumber(layer.animationDelay, 0))),
    startFrame: Math.max(0, Math.round(finiteNumber(layer.startFrame, 0))),
  }
  if (typeof layer.endFrame === 'number' && Number.isFinite(layer.endFrame)) {
    clamped.endFrame = Math.max(0, Math.round(layer.endFrame))
  } else {
    delete clamped.endFrame
  }
  const rotation = normalizeAngle(layer.rotation)
  if (rotation !== 0) clamped.rotation = rotation
  else delete clamped.rotation
  return clamped
}

/** Builds a layer with per-kind defaults; overrides win over the defaults. */
export function createLayer(
  kind: PreviewLayerKind,
  overrides?: Partial<PreviewLayer>,
): PreviewLayer {
  const base = LAYER_DEFAULTS[kind] ?? LAYER_DEFAULTS.headline
  return clampLayer({
    id: kind,
    kind,
    ...base,
    ...overrides,
  })
}

export function createDefaultPreviewSettings(
  overrides?: Partial<PersonalizationPreviewSettings>,
): PersonalizationPreviewSettings {
  const { width, height } = getCompositionDimensions('16:9')
  const base: PersonalizationPreviewSettings = {
    layout: 'business-introduction',
    layers: createLayoutLayers('business-introduction', '16:9'),
    brandColors: { ...DEFAULT_PREVIEW_BRAND_COLORS },
    aspectRatio: '16:9',
    fps: DEFAULT_PREVIEW_FPS,
    durationInFrames: 150,
    showEndCard: true,
    width,
    height,
    audio: null,
    remotionDesignId: null,
  }
  if (!overrides) return base
  const merged: PersonalizationPreviewSettings = {
    ...base,
    ...overrides,
    brandColors: { ...base.brandColors, ...(overrides.brandColors ?? {}) },
    layers: Array.isArray(overrides.layers)
      ? overrides.layers.map((layer) => clampLayer(layer))
      : base.layers.map((layer) => ({ ...layer })),
  }
  if (overrides.aspectRatio && overrides.width === undefined && overrides.height === undefined) {
    const dims = getCompositionDimensions(overrides.aspectRatio)
    merged.width = dims.width
    merged.height = dims.height
  }
  return merged
}

/** Optional brand context used to seed freshly created layers. */
export interface ApplyLayoutContext {
  businessName?: string
  headline?: string
  offer?: string
  cta?: string
  tagline?: string
  phone?: string
  website?: string
  logoUrl?: string
  productUrl?: string
  serviceUrl?: string
}

type LayerGeometry = Pick<PreviewLayer, 'x' | 'y' | 'scale'>

/**
 * Per-layout, per-aspect default geometry for layers whose generic default
 * collides with a neighbour. Only the two image layouts need it: every layout
 * used to share one set of defaults, so the product/service image (a 30%-wide
 * square at x = 0.62) landed on top of the offer text (x = 0.5).
 *
 * Landscape: text column on the left, the image on the right.
 * Portrait / square / 4:5: text above, the image centred below it.
 * Coordinates are normalised centres, exactly like every other layer. Layers
 * not listed here keep `LAYER_DEFAULTS`.
 */
const IMAGE_LAYOUT_GEOMETRY: Record<
  'business-introduction' | 'product-showcase' | 'service-promotion',
  Record<PreviewAspectRatio, Partial<Record<PreviewLayerKind, LayerGeometry>>>
> = (() => {
  const landscape = (image: PreviewLayerKind) => ({
    // Logo is a 0.14-wide square in the corner (bottom edge ~0.27 of the frame height) and the text
    // column starts below it, so the headline can never overlap the logo. The column is centred at
    // x = 0.27 and the image starts at x ≈ 0.59, which leaves room for a wrapped headline.
    logo: { x: 0.08, y: 0.14, scale: 0.14 },
    headline: { x: 0.27, y: 0.46, scale: 0.036 },
    tagline: { x: 0.27, y: 0.55, scale: 0.032 },
    offer: { x: 0.27, y: 0.64, scale: 0.05 },
    [image]: { x: 0.74, y: 0.52, scale: 0.3 },
  })
  const stacked = (image: PreviewLayerKind, head: number, sub: number, imgY: number, imgScale: number) => ({
    logo: { x: 0.1, y: 0.07, scale: 0.16 },
    headline: { x: 0.5, y: head, scale: 0.045 },
    tagline: { x: 0.5, y: sub, scale: 0.032 },
    offer: { x: 0.5, y: sub, scale: 0.05 },
    [image]: { x: 0.5, y: imgY, scale: imgScale },
  })
  const build = (image: PreviewLayerKind) => ({
    '16:9': landscape(image),
    '9:16': stacked(image, 0.22, 0.4, 0.65, 0.46),
    '4:5': stacked(image, 0.2, 0.34, 0.64, 0.42),
    // Square: the logo's bottom edge is at ~0.15 of the height, so the headline's centre sits at 0.22 (a one-line headline
    // starts at ~0.20; a wrapped one grows both ways) and clears the logo; the image drops to match.
    '1:1': stacked(image, 0.22, 0.35, 0.68, 0.4),
    // 4:3 is wide enough for the side-by-side layout; 21:9 is even wider, so the picture sits a little further right.
    '4:3': landscape(image),
    '21:9': { ...landscape(image), [image]: { x: 0.76, y: 0.52, scale: 0.3 } },
  })
  // Business Introduction sits as a lower-third (name over headline, bottom-left) so the
  // subject of the footage stays clear. Only the two text layers move; the logo keeps its
  // corner. Text is left-aligned against the safe-area margin (see `textAlignFor`).
  const lowerThird = (name: number, head: number) => ({
    businessName: { x: 0.08, y: name, scale: 0.055 },
    headline: { x: 0.08, y: head, scale: 0.045 },
  })
  return {
    'business-introduction': {
      // One position for every shape: it sits in the bottom third and clear of the 9:16
      // social-UI strip, and "untouched" detection stays stable across aspect changes.
      '16:9': lowerThird(0.68, 0.76),
      '9:16': lowerThird(0.68, 0.76),
      '4:5': lowerThird(0.68, 0.76),
      '1:1': lowerThird(0.68, 0.76),
      '4:3': lowerThird(0.68, 0.76),
      '21:9': lowerThird(0.68, 0.76),
    },
    'product-showcase': build('productImage'),
    'service-promotion': build('serviceImage'),
  }
})()

/** Default geometry for a layer of `kind` in `layoutId` at `aspect`, if the layout defines one. */
export function layoutLayerGeometry(
  layoutId: PreviewLayoutId | null | undefined,
  kind: PreviewLayerKind,
  aspect: PreviewAspectRatio | undefined,
): LayerGeometry | undefined {
  if (layoutId !== 'business-introduction' && layoutId !== 'product-showcase' && layoutId !== 'service-promotion') return undefined
  return IMAGE_LAYOUT_GEOMETRY[layoutId][aspect ?? '16:9']?.[kind]
}

/**
 * The layers a layout starts with, each at the layout's own default geometry
 * (not the generic one), so a brand-new project and `applyLayoutPreset` agree on
 * what "untouched" means.
 */
export function createLayoutLayers(
  layoutId: PreviewLayoutId,
  aspect: PreviewAspectRatio | undefined,
): PreviewLayer[] {
  const kinds = LAYER_IDS_BY_LAYOUT[layoutId] ?? LAYER_IDS_BY_LAYOUT['business-introduction']
  return kinds.map((kind) => createLayer(kind, { ...layoutLayerGeometry(layoutId, kind, aspect) }))
}

/** A layer's untouched geometry: the layout's own default, else the generic one. */
export function layoutDefaultGeometry(
  layoutId: PreviewLayoutId | null | undefined,
  kind: PreviewLayerKind,
  aspect: PreviewAspectRatio | undefined,
): LayerGeometry {
  const specific = layoutLayerGeometry(layoutId, kind, aspect)
  if (specific) return specific
  const d = LAYER_DEFAULTS[kind]
  return { x: d.x, y: d.y, scale: d.scale }
}

const sameGeometry = (layer: PreviewLayer, g: LayerGeometry) =>
  Math.abs(layer.x - g.x) < 1e-6 && Math.abs(layer.y - g.y) < 1e-6 && Math.abs(layer.scale - g.scale) < 1e-6

/**
 * Moves layers that still sit exactly on the previous aspect ratio's default
 * geometry to the new aspect ratio's default. A layer the customer moved,
 * scaled or otherwise edited no longer matches that default and is left alone.
 * Design layers and layouts without per-aspect geometry are never touched.
 */
export function reflowLayersForAspect(
  settings: PersonalizationPreviewSettings,
  previousAspect: PreviewAspectRatio,
  nextAspect: PreviewAspectRatio,
): PersonalizationPreviewSettings {
  if (previousAspect === nextAspect || settings.remotionDesignId) return settings
  let changed = false
  const layers = (Array.isArray(settings.layers) ? settings.layers : []).map((layer) => {
    if (layer.kind === 'design') return layer
    const was = layoutDefaultGeometry(settings.layout, layer.kind, previousAspect)
    const now = layoutDefaultGeometry(settings.layout, layer.kind, nextAspect)
    if (sameGeometry(layer, now) || !sameGeometry(layer, was)) return layer
    changed = true
    return { ...layer, ...now }
  })
  return changed ? { ...settings, layers } : settings
}

function createSeededLayer(kind: PreviewLayerKind, ctx?: ApplyLayoutContext, layoutId?: PreviewLayoutId, aspect?: PreviewAspectRatio): PreviewLayer {
  const overrides: Partial<PreviewLayer> = {}
  if (kind === 'headline') {
    const text = nonEmptyString(ctx?.headline)
    if (text) overrides.text = text
  } else if (kind === 'businessName') {
    const text = nonEmptyString(ctx?.businessName)
    if (text) overrides.text = text
  } else if (kind === 'offer') {
    const text = nonEmptyString(ctx?.offer)
    if (text) overrides.text = text
  } else if (kind === 'cta') {
    const text = nonEmptyString(ctx?.cta)
    if (text) overrides.text = text
  } else if (kind === 'tagline') {
    // The tagline is the branding line (the business name). When the headline
    // already IS the business name, repeating it as own text would draw the
    // name twice, so the tagline is left unseeded and the composition drops
    // the duplicate fallback.
    const name = nonEmptyString(ctx?.businessName)
    const headlineIsName =
      !!name && nonEmptyString(ctx?.headline)?.toLowerCase() === name.toLowerCase()
    const text = nonEmptyString(ctx?.tagline) ?? (headlineIsName ? undefined : name)
    if (text) overrides.text = text
  } else if (kind === 'productImage') {
    const imageUrl = nonEmptyString(ctx?.productUrl)
    if (imageUrl) overrides.imageUrl = imageUrl
  } else if (kind === 'serviceImage') {
    const imageUrl = nonEmptyString(ctx?.serviceUrl)
    if (imageUrl) overrides.imageUrl = imageUrl
  } else if (kind === 'logo') {
    // The logo imageUrl is the customer's brand asset — it must survive a
    // "Restore default layout" so the user does not lose their uploaded logo
    // just because they dragged the layer and then reset geometry.
    const imageUrl = nonEmptyString(ctx?.logoUrl)
    if (imageUrl) overrides.imageUrl = imageUrl
  }
  return createLayer(kind, { ...layoutLayerGeometry(layoutId, kind, aspect), ...overrides })
}

/**
 * Rebuilds the layer list for a layout while preserving per-layer user edits
 * for layers whose id still exists in the new layout.
 */
export function applyLayoutPreset(
  settings: PersonalizationPreviewSettings,
  layoutId: PreviewLayoutId,
  ctx?: ApplyLayoutContext,
): PersonalizationPreviewSettings {
  const kinds = LAYER_IDS_BY_LAYOUT[layoutId] ?? LAYER_IDS_BY_LAYOUT['business-introduction']
  const existingById = new Map<string, PreviewLayer>()
  for (const layer of Array.isArray(settings.layers) ? settings.layers : []) {
    existingById.set(layer.id, layer)
  }
  const layers = kinds.map((kind) => {
    const kept = existingById.get(kind)
    if (kept) {
      // A kept layer the customer never moved follows the NEW layout's default
      // geometry; one they moved or resized keeps exactly where they put it.
      const next = layoutDefaultGeometry(layoutId, kind, settings.aspectRatio)
      const untouched = sameGeometry(kept, layoutDefaultGeometry(settings.layout, kind, settings.aspectRatio))
      return clampLayer({ ...kept, ...(untouched ? next : {}) })
    }
    return createSeededLayer(kind, ctx, layoutId, settings.aspectRatio)
  })
  // Applied designs and scenes stack ON TOP of the layout: switching the
  // layout keeps them (and the customer's edits to them) after the layout.
  const designLayers = findDesignLayers(settings)
  const overlay = designLayers.find((layer) => designSlotOf(layer) === 'overlay')
  return {
    ...settings,
    layout: layoutId,
    layers: [
      ...layers,
      ...findAddedImageLayers(settings).map((layer) => clampLayer({ ...layer })),
      ...designLayers.map((layer) => clampLayer({ ...layer })),
    ],
    brandColors: { ...settings.brandColors },
    remotionDesignId: overlay ? (settings.remotionDesignId ?? overlay.designId ?? null) : null,
  }
}

/** Every applied design layer (overlay and scenes), in layer order. */
function findDesignLayers(settings: PersonalizationPreviewSettings): PreviewLayer[] {
  return (Array.isArray(settings.layers) ? settings.layers : []).filter(
    (layer) => layer && layer.kind === 'design',
  )
}

/** Which slot a design layer occupies, from its id. */
export function designSlotOf(layer: Pick<PreviewLayer, 'id'>): DesignSlot {
  if (layer.id === DESIGN_SLOT_LAYER_IDS.intro) return 'intro'
  if (layer.id === DESIGN_SLOT_LAYER_IDS.outro) return 'outro'
  return 'overlay'
}

/** True for the full-frame opening and closing scene layers. */
export function isSceneLayer(layer: Pick<PreviewLayer, 'id' | 'kind'>): boolean {
  return layer.kind === 'design' && designSlotOf(layer) !== 'overlay'
}

/**
 * Rebuilds a layout's layers from scratch so "Restore default layout" restores
 * default geometry: every layer goes back to the layout's default position,
 * scale, font size and visibility, and only the brand CONTENT (headline, offer,
 * CTA, tagline, phone, logo/product/service images) is re-seeded from ctx.
 *
 * This is deliberately different from `applyLayoutPreset`, which preserves the
 * user's per-layer edits so switching layouts never throws their work away.
 * Restoring defaults must throw that work away — otherwise the control cannot
 * undo a layout the user mangled.
 *
 * Brand content the seed does not cover (e.g. a logo imageUrl when ctx.logoUrl
 * is missing because the asset has not been uploaded yet) is carried over from
 * the previous layer of the same kind, so the customer does not lose their
 * brand asset just because the seed is incomplete.
 */
export function resetLayoutToDefaults(
  settings: PersonalizationPreviewSettings,
  layoutId: PreviewLayoutId,
  ctx?: ApplyLayoutContext,
): PersonalizationPreviewSettings {
  const kinds = LAYER_IDS_BY_LAYOUT[layoutId] ?? LAYER_IDS_BY_LAYOUT['business-introduction']
  const previousByKind = new Map<string, PreviewLayer>()
  for (const layer of Array.isArray(settings.layers) ? settings.layers : []) {
    if (layer && typeof layer.kind === 'string' && !isAddedImageLayer(layer)) previousByKind.set(layer.kind, layer)
  }
  const layers = kinds.map((kind) => {
    const seeded = createSeededLayer(kind, ctx, layoutId, settings.aspectRatio)
    const previous = previousByKind.get(kind)
    if (!previous) return seeded
    // Carry over brand content the seed did not provide. The seed wins when
    // it sets a value; otherwise the previous layer's text/imageUrl survives.
    const carry: Partial<PreviewLayer> = {}
    if (typeof seeded.text !== 'string' && typeof previous.text === 'string') {
      carry.text = previous.text
    }
    if (typeof seeded.imageUrl !== 'string' && typeof previous.imageUrl === 'string') {
      carry.imageUrl = previous.imageUrl
    }
    if (Object.keys(carry).length === 0) return seeded
    return { ...seeded, ...carry }
  })
  const reset: PersonalizationPreviewSettings = {
    ...settings,
    layout: layoutId,
    // Pictures the customer added stay: restoring the layout resets the layout, not their own pictures.
    layers: [...layers, ...findAddedImageLayers(settings)],
    brandColors: { ...settings.brandColors },
    remotionDesignId: null,
  }
  // Applied designs stay applied: each goes back to its own default placement
  // and timing while keeping the text the customer typed into it.
  let restored = reset
  for (const designLayer of findDesignLayers(settings)) {
    if (!designLayer.designId || !getRemotionDesignTemplate(designLayer.designId)) continue
    restored = applyDesignTemplate(
      { ...restored, layers: [...restored.layers, designLayer] },
      designLayer.designId,
      ctx,
      designSlotOf(designLayer),
    )
  }
  return restored
}

/** The layout a fresh preview starts from. */
const DEFAULT_PREVIEW_LAYOUT_ID: PreviewLayoutId = 'business-introduction'

/** Brand context key that seeds each media role a design can consume. */
const DESIGN_MEDIA_CONTEXT_KEYS: Record<RemotionDesignMediaRole, keyof ApplyLayoutContext> = {
  logo: 'logoUrl',
  product: 'productUrl',
  service: 'serviceUrl',
}

/** The slot the customer edits directly on the layer, if the design has one. */
function pickPrimaryTextSlot(design: RemotionDesignTemplate) {
  const slots = Array.isArray(design.textSlots) ? design.textSlots : []
  return slots.find((slot) => slot && slot.primary) ?? slots[0]
}

/** The media binding the layer's own `imageUrl` overrides, if there is one. */
function pickPrimaryMediaBinding(design: RemotionDesignTemplate) {
  const media = Array.isArray(design.media) ? design.media : []
  return media.find((binding) => binding && binding.required) ?? media[0]
}

/**
 * Applies a registered Remotion design to the preview settings.
 *
 * On-screen design: the layout's layers are REPLACED by one `design` layer (`addDesignTemplate` adds without replacing).
 * An opening/closing scene (`slot`) is added on top and replaces only its own slot. The layer carries the
 * design's own placement, its primary text slot and its primary media
 * binding. Brand colours, aspect ratio, fps, duration, the selected layout and
 * the audio track are all preserved, and the applied design is remembered in
 * `remotionDesignId` so it survives a reload.
 *
 * Pure: `prev` is never mutated and a new settings object is returned.
 * Applying the same design twice yields the same result (an already applied
 * design keeps the text the customer typed), and an unknown design id is a
 * no-op.
 */
export function applyDesignTemplate(
  prev: PersonalizationPreviewSettings,
  designId: string,
  ctx?: ApplyLayoutContext,
  slot: DesignSlot = 'overlay',
): PersonalizationPreviewSettings {
  const design = getRemotionDesignTemplate(designId)
  if (!design) return prev
  const layerId = DESIGN_SLOT_LAYER_IDS[slot]

  // The on-screen design is found by its design id (any design layer showing it); a scene by its slot's layer id.
  const existing = (Array.isArray(prev.layers) ? prev.layers : []).find((layer) =>
    slot === 'overlay'
      ? layer && layer.kind === 'design' && !isSceneLayer(layer) && layer.designId === design.id
      : layer && layer.id === layerId && layer.designId === design.id,
  )

  const primarySlot = pickPrimaryTextSlot(design)
  const text = primarySlot
    ? (existing?.text ?? nonEmptyString(ctx?.[primarySlot.field]))
    : undefined

  const primaryMedia = pickPrimaryMediaBinding(design)
  const imageUrl = primaryMedia
    ? (existing?.imageUrl ??
        nonEmptyString(ctx?.[DESIGN_MEDIA_CONTEXT_KEYS[primaryMedia.role]]))
    : undefined

  // The customer's edits to the SECONDARY text slots survive a re-apply of the
  // same design: the layer is rebuilt from scratch, so the overrides have to
  // be carried over explicitly (the primary slot is carried over through
  // `existing.text` above).
  const textSlotOverrides =
    existing?.designId === design.id ? existing.textSlotOverrides : undefined

  const placement = design.placement
  const overrides: Partial<PreviewLayer> = {
    designId: design.id,
    animation: placement?.animation ?? 'fade',
    animationDelay: design.animation?.delayInFrames ?? 0,
    startFrame: 0,
  }
  if (typeof placement?.x === 'number') overrides.x = placement.x
  if (typeof placement?.y === 'number') overrides.y = placement.y
  if (typeof placement?.scale === 'number') overrides.scale = placement.scale
  if (typeof placement?.opacity === 'number') overrides.opacity = placement.opacity
  if (typeof placement?.endFrame === 'number') overrides.endFrame = placement.endFrame
  if (text !== undefined) overrides.text = text
  if (imageUrl !== undefined) overrides.imageUrl = imageUrl
  if (textSlotOverrides) overrides.textSlotOverrides = textSlotOverrides

  if (slot !== 'overlay') {
    // A scene owns the whole frame for its own time window.
    Object.assign(
      overrides,
      design.role === 'scene'
        ? { x: 0.5, y: 0.5, scale: 1, opacity: 1, animation: 'fade' }
        : // Any other design keeps its own placement on the brand backdrop.
          { opacity: 1 },
      sceneWindow(design, prev),
    )
  }

  const layer = createLayer('design', { ...overrides, id: layerId })

  // On-screen design = REPLACE: the layout's layers give way to the one design layer (the opening and closing scenes
  // are separate slots and stay). A scene stacks on top of everything else, replacing only its own slot's previous
  // scene. Scenes are drawn last, so they cover the video and any overlay while they play.
  const existingLayers = Array.isArray(prev.layers) ? prev.layers : []
  // Pictures the customer added are theirs, not the layout's: a design replaces the layout, never their pictures.
  const others = slot === 'overlay'
    ? existingLayers.filter((entry) => entry && (isSceneLayer(entry) || isAddedImageLayer(entry)))
    : existingLayers.filter((entry) => entry && entry.id !== layerId)
  const layers = [...(slot === 'overlay' ? [layer] : []), ...others, ...(slot === 'overlay' ? [] : [layer])].sort((a, b) => sceneOrder(a) - sceneOrder(b))

  const next: PersonalizationPreviewSettings = { ...prev, layers, brandColors: { ...prev.brandColors } }
  if (slot === 'overlay') {
    next.remotionDesignId = design.id
  } else {
    next.remotionSceneIds = { ...sceneIdsOf(prev), [slot]: design.id }
    // A closing scene replaces the branded end card: both own the last seconds.
    if (slot === 'outro') next.showEndCard = false
  }
  return next
}

/** Layout and overlay layers first, then the opening and closing scenes. */
function sceneOrder(layer: PreviewLayer): number {
  return isSceneLayer(layer) ? 1 : 0
}

function sceneIdsOf(settings: PersonalizationPreviewSettings): { intro: string | null; outro: string | null } {
  return { intro: settings.remotionSceneIds?.intro ?? null, outro: settings.remotionSceneIds?.outro ?? null }
}

/** Default scene length: three seconds. */
const DEFAULT_SCENE_SECONDS = 3

/**
 * How long an opening or closing scene plays. Scenes play BEFORE and AFTER the
 * video (they add to the total length), so a scene layer stores only its own
 * length: `startFrame: 0, endFrame: length - 1`. Where it sits on the timeline
 * comes from its slot (see `sceneLengths` / `totalDurationInFrames`).
 */
export function sceneWindow(
  design: RemotionDesignTemplate,
  settings: Pick<PersonalizationPreviewSettings, 'fps'>,
): { startFrame: number; endFrame: number } {
  const fps = settings.fps > 0 ? settings.fps : DEFAULT_PREVIEW_FPS
  const length = design.sceneDurationInFrames
    ? Math.round((design.sceneDurationInFrames / 30) * fps)
    : Math.round(DEFAULT_SCENE_SECONDS * fps)
  return { startFrame: 0, endFrame: Math.max(1, length) - 1 }
}

/** Frame length of a scene layer (older projects saved absolute windows). */
function sceneLayerLength(layer: PreviewLayer): number {
  const end = typeof layer.endFrame === 'number' ? layer.endFrame : layer.startFrame
  return Math.max(1, Math.round(end - layer.startFrame + 1))
}

/** Lengths of the visible opening and closing scenes, in frames (0 when none). */
export function sceneLengths(
  settings: Pick<PersonalizationPreviewSettings, 'layers'>,
): { intro: number; outro: number } {
  const out = { intro: 0, outro: 0 }
  for (const layer of Array.isArray(settings.layers) ? settings.layers : []) {
    if (!layer || !layer.visible || !isSceneLayer(layer)) continue
    out[designSlotOf(layer) as 'intro' | 'outro'] = sceneLayerLength(layer)
  }
  return out
}

/** Opening scene + the video itself + closing scene, in frames. */
export function totalDurationInFrames(
  settings: Pick<PersonalizationPreviewSettings, 'layers' | 'durationInFrames'>,
): number {
  const { intro, outro } = sceneLengths(settings)
  return intro + Math.max(1, Math.round(settings.durationInFrames || 1)) + outro
}

/**
 * Re-times the opening and closing scenes after the frame rate changes (their
 * authored length is in seconds). A new video length moves nothing: scenes
 * play before and after the video whatever its length. Pure.
 */
export function retimeScenes(settings: PersonalizationPreviewSettings): PersonalizationPreviewSettings {
  let changed = false
  const layers = settings.layers.map((layer) => {
    if (!isSceneLayer(layer) || !layer.designId) return layer
    const design = getRemotionDesignTemplate(layer.designId)
    if (!design) return layer
    const window = sceneWindow(design, settings)
    if (window.startFrame === layer.startFrame && window.endFrame === layer.endFrame) return layer
    changed = true
    return { ...layer, ...window }
  })
  return changed ? { ...settings, layers } : settings
}

/**
 * Changing the frame rate must not move anything in time: layer starts, ends, entrance delays and keyframes are
 * frames, so they are rescaled by the ratio of the rates (the voiceover and music are stored in seconds already).
 * The length stays the same number of seconds unless the caller sets a new one.
 */
export function rescaleForFps(prev: PersonalizationPreviewSettings, next: PersonalizationPreviewSettings): PersonalizationPreviewSettings {
  const from = prev.fps > 0 ? prev.fps : 0
  const to = next.fps > 0 ? next.fps : 0
  if (!from || !to || from === to) return next
  const r = to / from
  const scale = (n: number): number => Math.max(0, Math.round(n * r))
  const layers = next.layers.map((l) => ({
    ...l,
    startFrame: scale(l.startFrame),
    ...(l.endFrame !== undefined ? { endFrame: Math.max(scale(l.startFrame) + 1, scale(l.endFrame)) } : {}),
    animationDelay: scale(l.animationDelay || 0),
    ...(l.keyframes ? { keyframes: l.keyframes.map((k) => ({ ...k, frame: scale(k.frame) })) } : {}),
  }))
  const keepsOwnLength = next.durationInFrames !== prev.durationInFrames
  return { ...next, layers, durationInFrames: keepsOwnLength ? next.durationInFrames : Math.max(1, Math.round(prev.durationInFrames * r)) }
}

/** Supported aspect ratio closest to a video's own width and height. */
export function closestAspectRatio(width: number, height: number): PreviewAspectRatio | null {
  if (!(width > 0) || !(height > 0)) return null
  const ratio = width / height
  let best: PreviewAspectRatio = '16:9'
  let bestDiff = Infinity
  for (const aspect of ASPECT_RATIOS) {
    const { width: w, height: h } = getCompositionDimensions(aspect)
    const diff = Math.abs(Math.log(ratio / (w / h)))
    if (diff < bestDiff) {
      best = aspect
      bestDiff = diff
    }
  }
  return best
}

/**
 * Clears one design slot (the on-screen design, the opening scene or the closing scene), or all of them, and keeps the
 * layout layers untouched. (`removeDesignLayer` below takes ONE design layer off by id.)
 *
 * Pure: `prev` is never mutated and a new settings object is returned.
 */
export function removeDesignSlot(
  prev: PersonalizationPreviewSettings,
  slot: DesignSlot | 'all' = 'overlay',
): PersonalizationPreviewSettings {
  const drop = (layer: PreviewLayer) =>
    layer.kind === 'design' && (slot === 'all' || designSlotOf(layer) === slot)
  const next: PersonalizationPreviewSettings = {
    ...prev,
    layers: (Array.isArray(prev.layers) ? prev.layers : []).filter((layer) => layer && !drop(layer)),
    brandColors: { ...prev.brandColors },
  }
  if (slot === 'overlay' || slot === 'all') next.remotionDesignId = null
  if (slot !== 'overlay') {
    const ids = sceneIdsOf(prev)
    next.remotionSceneIds = slot === 'all' ? { intro: null, outro: null } : { ...ids, [slot]: null }
    // Removing the closing scene brings the branded end card back.
    if (slot === 'outro' && ids.outro) next.showEndCard = true
  }
  return next
}

/**
 * ADD a design on top of the current layout instead of replacing it: every existing layer (the customer's
 * text, positions, pictures, locks) is kept exactly as it is and the design joins as one more layer.
 *
 * Pure. Adding a design that is already on the video, or an unknown id, is a no-op. The design layer is built by
 * `applyDesignTemplate`, so its text/media defaults come from the same place. `remotionDesignId` records the
 * design only when none was applied before (it is the single "main design" the saved projects carry).
 */
export function addDesignTemplate(
  prev: PersonalizationPreviewSettings,
  designId: string,
  ctx?: ApplyLayoutContext,
): PersonalizationPreviewSettings {
  const design = getRemotionDesignTemplate(designId)
  if (!design) return prev
  const layers = Array.isArray(prev.layers) ? prev.layers : []
  if (layers.some((l) => l && l.kind === 'design' && l.designId === design.id)) return prev
  const first = applyDesignTemplate({ ...prev, layers: [] }, design.id, ctx).layers[0]
  if (!first) return prev
  // Every design layer is created with the id 'design'; a second one needs its own id, or removing, editing or
  // selecting one would act on both.
  const built = layers.some((l) => l && l.id === first.id) ? { ...first, id: `design-${design.id}` } : first
  return { ...prev, layers: [...layers, built], remotionDesignId: prev.remotionDesignId ?? design.id }
}

/** Takes ONE design layer off the video (other layers untouched). */
export function removeDesignLayer(prev: PersonalizationPreviewSettings, layerId: string): PersonalizationPreviewSettings {
  const layers = (prev.layers ?? []).filter((l) => !(l.id === layerId && l.kind === 'design'))
  if (layers.length === (prev.layers ?? []).length) return prev
  const remaining = layers.find((l) => l.kind === 'design' && l.designId)
  return { ...prev, layers, remotionDesignId: remaining?.designId ?? null }
}

/** Id prefix of a picture the customer added on top of the layout (e.g. a background-removed cutout). */
export const ADDED_IMAGE_ID_PREFIX = 'image-'
/** How many extra pictures one video can hold. */
export const MAX_ADDED_IMAGES = 6

/** True for a free-floating picture added on top of the layout (not one of the fixed logo/product/service slots). */
export function isAddedImageLayer(layer: Pick<PreviewLayer, 'id' | 'kind'> | null | undefined): boolean {
  return Boolean(layer) && layer!.kind === 'productImage' && layer!.id.startsWith(ADDED_IMAGE_ID_PREFIX)
}

/** Every picture added on top of the layout, in layer order. */
export function findAddedImageLayers(settings: Pick<PersonalizationPreviewSettings, 'layers'>): PreviewLayer[] {
  return (Array.isArray(settings.layers) ? settings.layers : []).filter((layer) => isAddedImageLayer(layer))
}

/**
 * Adds a picture (typically a transparent, background-removed cutout) to the video as its own layer, centred and
 * ready to drag. It is appended AFTER every other layer, so the layout's own product/service slots keep being the
 * first layers of their kind. It has no frame or backdrop, so transparent pixels stay see-through.
 *
 * Pure. Returns `{ settings, layerId }`, or `{ error }` when the video already holds the maximum.
 */
export function addImageLayer(
  prev: PersonalizationPreviewSettings,
  url: string,
): { settings: PersonalizationPreviewSettings; layerId: string; error?: undefined } | { error: string } {
  const clean = (url ?? '').trim()
  if (!clean) return { error: 'That picture has no image to add.' }
  const layers = Array.isArray(prev.layers) ? prev.layers : []
  const existing = layers.filter((l) => isAddedImageLayer(l))
  if (existing.length >= MAX_ADDED_IMAGES) {
    return { error: `A video holds up to ${MAX_ADDED_IMAGES} added pictures. Remove one first.` }
  }
  let n = existing.length + 1
  while (layers.some((l) => l.id === `${ADDED_IMAGE_ID_PREFIX}${n}`)) n += 1
  const layerId = `${ADDED_IMAGE_ID_PREFIX}${n}`
  // Staggered so a second picture never lands exactly on top of the first.
  const offset = ((existing.length % 4) * 0.05)
  const layer = createLayer('productImage', {
    id: layerId,
    visible: true,
    imageUrl: clean,
    // The picture as it is: no frame, backdrop or crop, so transparent pixels stay see-through.
    // auto: false marks it as the customer's own choice, so the automatic frame never replaces it.
    imageStyle: { ...ORIGINAL_STYLE, auto: false },
    x: 0.3 + offset,
    y: 0.2 + offset,
    scale: 0.5,
    placementSource: 'manual',
  })
  return { settings: { ...prev, layers: [...layers, layer] }, layerId }
}

/** Takes ONE added picture off the video (the layout's own layers are untouched). */
export function removeImageLayer(prev: PersonalizationPreviewSettings, layerId: string): PersonalizationPreviewSettings {
  const all = Array.isArray(prev.layers) ? prev.layers : []
  const layers = all.filter((l) => !(l.id === layerId && isAddedImageLayer(l)))
  return layers.length === all.length ? prev : { ...prev, layers }
}

/**
 * Clears the applied Remotion design and restores the default layout.
 *
 * Pure: `prev` is never mutated and a new settings object is returned.
 */
export function resetPreviewDesign(
  prev: PersonalizationPreviewSettings,
  ctx?: ApplyLayoutContext,
): PersonalizationPreviewSettings {
  return resetLayoutToDefaults(
    removeDesignSlot(prev, 'all'),
    DEFAULT_PREVIEW_LAYOUT_ID,
    ctx,
  )
}

/** Center coordinates (0..1) for a position preset; identity when unknown. */
export function positionForLayer(
  layer: PreviewLayer,
  positionId: PreviewPositionId,
): { x: number; y: number } {
  const preset = PREVIEW_POSITIONS.find((entry) => entry.id === positionId)
  if (!preset) return { x: layer.x, y: layer.y }
  return { x: preset.x, y: preset.y }
}

export function isImageLayerKind(kind: PreviewLayerKind): boolean {
  return IMAGE_LAYER_KINDS.includes(kind)
}

/** Fraction of the frame kept clear on each side (mirrors SAFE_AREA_MARGIN in guided/overlayGeometry). */
const BOX_SAFE_MARGIN = 0.02

/**
 * Keeps a box inside the frame's safe area horizontally. Boxes are centered on
 * `x`, so a layer placed near an edge (the defaults use x = 0.08) used to hang
 * half outside the frame and get clipped.
 */
function clampLeftToSafeArea(leftPx: number, widthPx: number, frameWidth: number): number {
  const margin = Math.round(frameWidth * BOX_SAFE_MARGIN)
  const max = frameWidth - margin - widthPx
  if (max < margin) return Math.round((frameWidth - widthPx) / 2)
  return Math.min(max, Math.max(margin, leftPx))
}

/** Vertical counterpart of `clampLeftToSafeArea` for boxes whose height is known. */
function clampTopToSafeArea(topPx: number, heightPx: number, frameHeight: number): number {
  const margin = Math.round(frameHeight * BOX_SAFE_MARGIN)
  const max = frameHeight - margin - heightPx
  if (max < margin) return Math.round((frameHeight - heightPx) / 2)
  return Math.min(max, Math.max(margin, topPx))
}

/**
 * Average glyph width as a fraction of the font size, used to estimate how
 * wide a text box must be. Shared with the editor's wrap estimate. Measured
 * against the bundled bold face: 0.55 was too narrow, so short two-word names
 * like "SmartVideo GO" wrapped onto a second line and ran into the next layer.
 */
export const TEXT_CHAR_WIDTH_RATIO = ESTIMATED_CHAR_WIDTH_RATIO

/**
 * Converts normalized center coordinates plus scale into pixels. `brandFonts` widens a text box for a wide brand font (see `layerWidthFactor`).
 * Image layers use scale as a width fraction and are square; text layers use
 * scale as a fraction of the composition height for the font size; design
 * layers use scale as a fraction of the composition on BOTH axes, so the
 * design keeps the video's own shape inside its box.
 */
export function toBox(
  layer: PreviewLayer,
  compW: number,
  compH: number,
  resolvedText?: string,
  brandFonts?: BrandFonts,
): { leftPx: number; topPx: number; widthPx: number; heightPx?: number; fontSizePx: number; lineCount?: number; lines?: string[]; /** Measured width of each drawn line. */ lineWidthsPx?: number[]; lineHeightPx?: number; /** Paragraph starts (line indexes) and the gap before each, px. */ paragraphStarts?: number[]; paragraphGapPx?: number; /** Width of the widest drawn line (the text's own extent, inside the layout box). Measured text only. */ inkWidthPx?: number } {
  const width = Math.max(1, finiteNumber(compW, 1920))
  const height = Math.max(1, finiteNumber(compH, 1080))
  const scale = Math.min(1, Math.max(0.02, finiteNumber(layer.scale, 0.02)))
  const x = Math.min(1, Math.max(0, finiteNumber(layer.x, 0)))
  const y = Math.min(1, Math.max(0, finiteNumber(layer.y, 0)))

  if (layer.kind === 'design') {
    const widthPx = Math.round(scale * width)
    const heightPx = Math.round(scale * height)
    const leftPx = Math.round(x * width - widthPx / 2)
    const topPx = Math.max(0, Math.round(y * height - heightPx / 2))
    return { leftPx, topPx, widthPx, heightPx, fontSizePx: 0 }
  }

  if (isImageLayerKind(layer.kind)) {
    const widthPx = Math.round(scale * width)
    const rawLeft = Math.round(x * width - widthPx / 2)
    const leftPx = contractFor(roleForLayer(layer)).clampToSafeArea
      ? clampLeftToSafeArea(rawLeft, widthPx, width)
      : rawLeft
    const rawTop = Math.round(y * height - widthPx / 2)
    const topPx = contractFor(roleForLayer(layer)).clampToSafeArea
      ? clampTopToSafeArea(rawTop, widthPx, height)
      : Math.max(0, rawTop)
    return { leftPx, topPx, widthPx, heightPx: widthPx, fontSizePx: 0 }
  }

  const fontSizePx = layerFontPx(layer, height, scale)
  // Size from the text that is actually DRAWN. A layer with no text of its own
  // shows the brand's name/headline/etc.; sizing from `layer.text` alone made
  // those boxes ~4 characters wide and wrapped long names mid-word.
  const drawn = applyTextCase(resolvedText ?? layer.text ?? '', layer.typography?.textCase)
  const layout = layerTextLayout(layer, width, height, drawn, brandFonts)
  const measured = layout.source === 'measured'
  // A wide brand font (Cinzel, Orbitron, ...) draws wider than the bundled face this ratio was measured on; its box grows by the same factor,
  // so it keeps one line where the bundled face would. Absent a brand font the factor is 1 and the box is what it always was.
  const chars = Math.max(4, (drawn.length || 8) * TEXT_CHAR_WIDTH_RATIO * layerWidthFactor(layer, brandFonts))
  // A text column beside a picture (textColumn.ts) narrows the widest the box may be; without one this is the historical 90% of the frame.
  const col = columnOf(layer, width)
  const maxBoxPx = Math.min(Math.round(width * 0.9), col ? col.widthPx : Infinity)
  const legacyWidthPx = Math.round(Math.min(maxBoxPx, fontSizePx * chars))
  // The box keeps its historical width so saved projects place and align exactly as before (a short name in a left-margin column is still
  // clamped to the margin and left-aligned). Measurement only ever WIDENS it, for text the estimate under-sized, and decides the lines.
  const isCta = layer.kind === 'cta'
  // The pill is bigger than its text (side and top/bottom padding); the box is the pill, so selection, collision checks and drawing agree.
  const pillW = measured && isCta ? Math.min(maxBoxPx, Math.ceil(layout.widthPx + layout.fontSizePx * (2 * CTA_PAD_X_EM + 0.08))) : 0
  // A nine-point anchor pins the box's left, centre or right edge to x. Left/right boxes hug their text (a wide box would be pushed in
  // from the margin and the anchor would not mean what it says). The call-to-action pill is always centred.
  const hAnchor = isCta ? 'center' : anchorH(layer.typography?.anchor)
  const widthPx = measured && isCta
    ? pillW
    : measured && hAnchor !== 'center'
    ? Math.min(maxBoxPx, Math.ceil(layout.widthPx + layout.fontSizePx * 0.08))
    : measured
    ? layout.lineCount > 1
      ? maxBoxPx
      : Math.min(maxBoxPx, Math.max(legacyWidthPx, Math.ceil(layout.widthPx + layout.fontSizePx * 0.08)))
    : legacyWidthPx
  const rawLeft = Math.round(hAnchor === 'left' ? x * width : hAnchor === 'right' ? x * width - widthPx : x * width - widthPx / 2)
  const frameLeft = contractFor(roleForLayer(layer)).clampToSafeArea
    ? clampLeftToSafeArea(rawLeft, widthPx, width)
    : rawLeft
  // Inside its column the box may slide, never leave (a box wider than the column cannot occur: it was capped above).
  const leftPx = col ? Math.min(Math.max(frameLeft, col.leftPx), Math.max(col.leftPx, col.leftPx + col.widthPx - widthPx)) : frameLeft
  const drawnSize = measured ? layout.fontSizePx : fontSizePx
  const topPx = measured
    ? blockTop(y * height, layout.heightPx, drawnSize / 2, anchorV(layer.typography?.anchor) ?? layer.verticalAlign)
    : Math.max(0, Math.round(y * height - fontSizePx / 2))
  return measured
    ? { leftPx, topPx, widthPx, heightPx: Math.round(layout.heightPx + (isCta ? 2 * CTA_PAD_Y_EM * drawnSize : 0)), fontSizePx: drawnSize, lineCount: layout.lineCount, lines: layout.lines, lineWidthsPx: layout.lineWidthsPx, lineHeightPx: layout.lineHeightPx, ...(layout.paragraphStarts.length ? { paragraphStarts: layout.paragraphStarts, paragraphGapPx: layout.paragraphGapPx } : {}), inkWidthPx: isCta ? pillW : Math.min(widthPx, Math.ceil(layout.widthPx)) }
    : { leftPx, topPx, widthPx, fontSizePx }
}

const TEXT_ROLES: ReadonlySet<string> = new Set(['headline', 'businessName', 'offer', 'tagline', 'cta'])

/**
 * The ONE text layout of a text layer: font, size, line breaks, block size. `toBox`, the composition, the editor's selection box and the
 * scrim all read this, so they cannot disagree. `resolvedText` is the text actually drawn (tokens already substituted).
 */
export function layerTextLayout(layer: PreviewLayer, compW: number, compH: number, resolvedText?: string, brandFonts?: BrandFonts, options?: { minFontSizePx?: number }): TextLayoutResult {
  const width = Math.max(1, finiteNumber(compW, 1920))
  const height = Math.max(1, finiteNumber(compH, 1080))
  const scale = Math.min(1, Math.max(0.02, finiteNumber(layer.scale, 0.02)))
  const role = (TEXT_ROLES.has(layer.kind) ? layer.kind : 'headline') as TextRole
  const metrics = ROLE_TEXT_METRICS[role]
  const typo = effectiveLayerTypography(layer, brandFonts, metrics.fontWeight)
  const tg = layer.typography
  const drawn = applyTextCase(resolvedText ?? layer.text ?? '', tg?.textCase)
  const fontPx = layerFontPx(layer, height, scale)
  // The call-to-action is a pill: its text gets what is left of the frame width after the pill's own side padding (and wraps onto a
  // second line before the pill would leave the frame).
  const isCta = layer.kind === 'cta'
  return layoutText({
    text: drawn,
    maxWidthPx: isCta ? Math.max(fontPx, layerMaxBoxPx(layer, width) - 2 * CTA_PAD_X_EM * fontPx) : layerMaxBoxPx(layer, width),
    fontSizePx: fontPx,
    font: { family: fontStackById(typo.fontFamily), weight: typo.fontWeight ?? metrics.fontWeight, style: typo.fontStyle === 'italic' ? 'italic' : 'normal', letterSpacingEm: effectiveLetterSpacingEm(metrics.letterSpacingEm, tg) },
    lineHeight: effectiveLineHeight(metrics.lineHeight, tg),
    paragraphGapEm: tg?.paragraphSpacing,
    autoFit: tg?.fitText === false ? false : undefined,
    minFontSizePx: options?.minFontSizePx,
    maxLines: layer.maxLines ?? (isCta ? 2 : undefined),
    // Room below the layer's own top: the frame minus the top inset (the safe-area margin is applied again when the box is clamped).
    maxHeightPx: Math.max(height * 0.12, Math.min(layer.column?.bottom !== undefined ? finiteNumber(layer.column.bottom, 1) * height : Infinity, height * 0.96) - Math.max(0, finiteNumber(layer.y, 0)) * height + fontPx / 2),
    widthFactor: layerWidthFactor(layer, brandFonts),
  })
}

/** The text column of a layer in pixels (left edge and width), or null when it has none or it is unusable. */
function columnOf(layer: PreviewLayer, frameWidth: number): { leftPx: number; widthPx: number } | null {
  const c = layer.column
  if (!c || !Number.isFinite(c.left) || !Number.isFinite(c.right)) return null
  const left = Math.min(1, Math.max(0, c.left))
  const right = Math.min(1, Math.max(0, c.right))
  if (right - left < 0.1) return null
  return { leftPx: Math.round(left * frameWidth), widthPx: Math.round((right - left) * frameWidth) }
}

/** The widest a text box may be: 90% of the frame, or the layer's column when it has one. */
function layerMaxBoxPx(layer: PreviewLayer, frameWidth: number): number {
  const col = columnOf(layer, frameWidth)
  return Math.min(frameWidth * 0.9, col ? col.widthPx : Infinity)
}

function normalizeLayer(raw: unknown): PreviewLayer | null {
  if (!isRecord(raw)) return null
  if (typeof raw.kind !== 'string' || !LAYER_KINDS.includes(raw.kind as PreviewLayerKind)) {
    return null
  }
  const kind = raw.kind as PreviewLayerKind
  const base = createLayer(kind)
  const normalized: PreviewLayer = {
    ...base,
    id: nonEmptyString(raw.id) ?? base.id,
    visible: typeof raw.visible === 'boolean' ? raw.visible : base.visible,
    x: finiteNumber(raw.x, base.x),
    y: finiteNumber(raw.y, base.y),
    scale: finiteNumber(raw.scale, base.scale),
    opacity: finiteNumber(raw.opacity, base.opacity),
    animation:
      typeof raw.animation === 'string' && ANIMATION_IDS.includes(raw.animation as PreviewAnimationId)
        ? (raw.animation as PreviewAnimationId)
        : base.animation,
    animationDelay: finiteNumber(raw.animationDelay, base.animationDelay),
    startFrame: finiteNumber(raw.startFrame, base.startFrame),
  }
  if (typeof raw.endFrame === 'number' && Number.isFinite(raw.endFrame)) {
    normalized.endFrame = Math.max(0, Math.round(raw.endFrame))
  }
  if (typeof raw.text === 'string') normalized.text = raw.text
  const textAlign = normalizeHorizontalAlign(raw.textAlign)
  if (textAlign) normalized.textAlign = textAlign
  if (isRecord(raw.column) && typeof raw.column.left === 'number' && typeof raw.column.right === 'number' && raw.column.right - raw.column.left >= 0.1) {
    normalized.column = { left: Math.max(0, raw.column.left), right: Math.min(1, raw.column.right), ...(typeof raw.column.bottom === 'number' && raw.column.bottom > 0 && raw.column.bottom <= 1 ? { bottom: raw.column.bottom } : {}) }
  }
  const verticalAlign = normalizeVerticalAlign(raw.verticalAlign)
  if (verticalAlign) normalized.verticalAlign = verticalAlign
  if (typeof raw.maxLines === 'number' && Number.isFinite(raw.maxLines) && raw.maxLines >= 1) normalized.maxLines = Math.min(12, Math.round(raw.maxLines))
  const typography = normalizeTypography(raw.typography)
  if (typography) normalized.typography = typography
  const color = nonEmptyString(raw.color)
  if (color) normalized.color = color
  const fontFamily = nonEmptyString(raw.fontFamily)
  if (fontFamily) normalized.fontFamily = fontFamily
  const imageUrl = nonEmptyString(raw.imageUrl)
  // Reject session-scoped blob URLs: they are dead after a page reload.
  if (imageUrl && !imageUrl.startsWith('blob:')) normalized.imageUrl = imageUrl
  // A design layer carries the id of the registered design it renders.
  const designId = nonEmptyString(raw.designId)
  if (designId) normalized.designId = designId
  // The per-slot text overrides of a design layer (the secondary slots). They
  // are dropped when they are absent, malformed or empty, so a saved project
  // keeps rendering the brand values for the slots the customer never edited.
  const textSlotOverrides = normalizeTextSlotOverrides(raw.textSlotOverrides)
  if (textSlotOverrides) normalized.textSlotOverrides = textSlotOverrides
  if (raw.locked === true) normalized.locked = true
  const rotation = normalizeAngle(raw.rotation)
  if (rotation !== 0) normalized.rotation = rotation
  const keyframes = normalizeKeyframes(raw.keyframes)
  if (keyframes) normalized.keyframes = keyframes
  const motion = normalizeMotion(raw.motion)
  if (motion) normalized.motion = motion
  const effects = normalizeLayerEffects(raw.effects)
  if (effects) normalized.effects = effects
  const imageStyle = normalizeImageStyle(raw.imageStyle)
  if (imageStyle) normalized.imageStyle = imageStyle
  if (typeof raw.imageRole === 'string' && (IMAGE_ROLES as readonly string[]).includes(raw.imageRole)) normalized.imageRole = raw.imageRole as ImageRole
  if (Array.isArray(raw.imageUrls)) {
    const urls = raw.imageUrls.filter((u): u is string => typeof u === 'string' && u.trim() !== '' && !u.startsWith('blob:')).slice(0, 4)
    if (urls.length) normalized.imageUrls = urls
  }
  if (raw.placementSource === 'manual' || raw.placementSource === 'recommended') {
    normalized.placementSource = raw.placementSource
  }
  return normalized
}

/** Keeps only well-formed image hints (booleans and a positive finite aspect). */
export function normalizeImageHints(raw: unknown): Record<string, ImageHints> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, ImageHints> = {}
  for (const [url, h] of Object.entries(raw)) {
    if (!url || url.startsWith('blob:') || !isRecord(h)) continue
    const hint: ImageHints = {}
    if (typeof h.aspect === 'number' && Number.isFinite(h.aspect) && h.aspect > 0) hint.aspect = h.aspect
    for (const k of ['transparentCorners', 'alreadyFramed', 'hasTransparency', 'isHeadshot', 'lightLogo'] as const) {
      if (h[k] === true) hint[k] = true
    }
    if (['product', 'service', 'portrait', 'property', 'portfolio', 'logo', 'general'].includes(h.role as string)) hint.role = h.role as ImageHints['role']
    // A derived, padding-trimmed logo copy: only a bounded PNG data URL is accepted (never a remote or script URL).
    if (typeof h.trimmedUrl === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(h.trimmedUrl) && h.trimmedUrl.length <= 200_000) hint.trimmedUrl = h.trimmedUrl
    if (Object.keys(hint).length) out[url] = hint
  }
  return Object.keys(out).length ? out : undefined
}

/** Keeps only well-formed zones: finite numbers, positive size, inside the frame. */
export function normalizeProtectedZones(raw: unknown): ProtectedZone[] | undefined {
  if (!Array.isArray(raw)) return undefined
  const out: ProtectedZone[] = []
  for (const z of raw) {
    if (!isRecord(z)) continue
    const x = finiteNumber(z.x, NaN)
    const y = finiteNumber(z.y, NaN)
    const w = finiteNumber(z.w, NaN)
    const h = finiteNumber(z.h, NaN)
    if (![x, y, w, h].every(Number.isFinite) || w <= 0 || h <= 0) continue
    const cx = Math.min(1, Math.max(0, x))
    const cy = Math.min(1, Math.max(0, y))
    out.push({
      id: nonEmptyString(z.id) ?? `zone-${out.length + 1}`,
      label: nonEmptyString(z.label) ?? 'Subject',
      source: z.source === 'template' ? 'template' : 'user',
      x: cx,
      y: cy,
      w: Math.min(1 - cx, w),
      h: Math.min(1 - cy, h),
    })
  }
  return out.length ? out : undefined
}

/**
 * Normalizes the per-slot text overrides of a design layer.
 *
 * Only string entries survive: a malformed value must never reach the render,
 * and a blank entry is dropped by the resolver (which falls back to the brand
 * value). An empty map is equivalent to an absent one, so `undefined` is
 * returned for it.
 */
function normalizeTextSlotOverrides(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined
  const out: Record<string, string> = {}
  for (const key of Object.keys(raw)) {
    if (typeof key !== 'string' || !key) continue
    const value = raw[key]
    if (typeof value !== 'string') continue
    out[key] = value
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/**
 * Normalize a stored audio selection back into a usable form.
 *
 * Session-scoped blob/data URLs are dead after a reload, so they are refused:
 * the caller falls back to "no audio" instead of persisting a broken link.
 * A durable URL is kept as-is; everything else yields `null`.
 */
export function normalizePreviewAudio(raw: unknown): PreviewAudioSelection | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const rec = raw as Record<string, unknown>
  const url = typeof rec.url === 'string' ? rec.url.trim() : ''
  if (!url || url.startsWith('blob:') || url.startsWith('data:')) return null
  const name = typeof rec.name === 'string' && rec.name.trim().length > 0 ? rec.name : ''
  return { url, name }
}

/**
 * Defensive normalization for missing, invalid or older persisted settings.
 * Never throws: any unusable value falls back to a safe default.
 */
/** Restores the typed asset-provenance map that the field-by-field normalizer below would otherwise drop. */
export function normalizePreviewSettings(raw: unknown): PersonalizationPreviewSettings {
  return restoreProvenance(normalizePreviewSettingsCore(raw), raw)
}

function normalizePreviewSettingsCore(raw: unknown): PersonalizationPreviewSettings {
  const base = createDefaultPreviewSettings()
  try {
    if (!isRecord(raw)) return base
    const out: PersonalizationPreviewSettings = {
      ...base,
      brandColors: { ...base.brandColors },
      layers: base.layers.map((layer) => ({ ...layer })),
    }

    if (typeof raw.layout === 'string' && LAYOUT_IDS.includes(raw.layout as PreviewLayoutId)) {
      out.layout = raw.layout as PreviewLayoutId
    }

    const colors = isRecord(raw.brandColors) ? raw.brandColors : null
    if (colors) {
      const brandColors: PreviewBrandColors = { ...out.brandColors }
      const primary = nonEmptyString(colors.primary)
      if (primary) brandColors.primary = primary
      const accent = nonEmptyString(colors.accent)
      if (accent) brandColors.accent = accent
      const text = nonEmptyString(colors.text)
      if (text) brandColors.text = text
      if (typeof colors.backgroundDim === 'number' && Number.isFinite(colors.backgroundDim)) {
        brandColors.backgroundDim = Math.min(1, Math.max(0, colors.backgroundDim))
      }
      out.brandColors = brandColors
    }

    if (
      typeof raw.aspectRatio === 'string' &&
      ASPECT_RATIOS.includes(raw.aspectRatio as PreviewAspectRatio)
    ) {
      out.aspectRatio = raw.aspectRatio as PreviewAspectRatio
      const dims = getCompositionDimensions(out.aspectRatio)
      out.width = dims.width
      out.height = dims.height
    }

    if (
      typeof raw.width === 'number' &&
      Number.isFinite(raw.width) &&
      raw.width >= 16
    ) {
      out.width = Math.round(raw.width)
    }
    if (
      typeof raw.height === 'number' &&
      Number.isFinite(raw.height) &&
      raw.height >= 16
    ) {
      out.height = Math.round(raw.height)
    }
    if (typeof raw.fps === 'number' && Number.isFinite(raw.fps) && raw.fps >= 1) {
      out.fps = Math.min(120, Math.round(raw.fps))
    }
    if (
      typeof raw.durationInFrames === 'number' &&
      Number.isFinite(raw.durationInFrames) &&
      raw.durationInFrames >= 1
    ) {
      out.durationInFrames = Math.min(36000, Math.round(raw.durationInFrames))
    }
    if (typeof raw.showEndCard === 'boolean') out.showEndCard = raw.showEndCard
    const brandFonts = normalizeBrandFonts(raw.brandFonts)
    if (brandFonts) out.brandFonts = brandFonts

    if (Array.isArray(raw.layers)) {
      const seen = new Set<string>()
      const layers: PreviewLayer[] = []
      for (const entry of raw.layers) {
        const normalized = normalizeLayer(entry)
        if (!normalized) continue
        let id = normalized.id
        let suffix = 2
        while (seen.has(id)) {
          id = `${normalized.id}-${suffix}`
          suffix += 1
        }
        seen.add(id)
        layers.push(clampLayer({ ...normalized, id }))
      }
       out.layers =
         layers.length > 0
           ? layers
           : createLayoutLayers(out.layout, out.aspectRatio)
   }

   out.audio = normalizePreviewAudio(raw.audio) ?? null
  const audioTracks = normalizeAudioTracks(raw.audioTracks)
  if (audioTracks) out.audioTracks = audioTracks
  const libraryAnimations = normalizeLibraryAnimations(raw.libraryAnimations)
  if (libraryAnimations) out.libraryAnimations = libraryAnimations
  const ducking = normalizeDucking(raw.ducking)
  if (ducking) out.ducking = ducking
  const audioDuck = normalizeAudioDuck(raw.audioDuck)
  if (audioDuck) out.audioDuck = audioDuck
  const videoVolume = normalizeVideoVolume(raw.videoVolume)
  if (videoVolume !== undefined) out.videoVolume = videoVolume
  if (raw.videoMuted === true) out.videoMuted = true
  const hold = raw.videoHold as { kind?: unknown; fromSec?: unknown } | undefined
  if (hold && (hold.kind === 'freeze' || hold.kind === 'loop') && typeof hold.fromSec === 'number' && Number.isFinite(hold.fromSec) && hold.fromSec >= 0.1) out.videoHold = { kind: hold.kind, fromSec: Number(hold.fromSec.toFixed(3)) }
  // Footage timing: trim, speed and freeze frame (all optional; absent = plays as it always did).
  if (typeof raw.videoTrimStart === 'number' && Number.isFinite(raw.videoTrimStart) && raw.videoTrimStart > 0) out.videoTrimStart = Math.min(3600, raw.videoTrimStart)
  if (typeof raw.videoRate === 'number' && Number.isFinite(raw.videoRate) && raw.videoRate !== 1) out.videoRate = videoPlaybackRate({ videoRate: raw.videoRate })
  const videoFreeze = normalizeVideoFreeze(raw.videoFreeze)
  if (videoFreeze) out.videoFreeze = videoFreeze
  const videoSegments = normalizeVideoSegments(raw.videoSegments)
  if (videoSegments) out.videoSegments = videoSegments
  const videoLayers = normalizeVideoLayers(raw.videoLayers)
  if (videoLayers) out.videoLayers = videoLayers
  const spokenCues = normalizeSpokenCues(raw.spokenCues)
  if (spokenCues) out.spokenCues = spokenCues
  for (const k of ['videoFadeIn', 'videoFadeOut'] as const) {
    const v = raw[k]
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = Math.min(10, v)
  }
  if (typeof raw.endCardLogoDelay === 'number' && Number.isFinite(raw.endCardLogoDelay) && raw.endCardLogoDelay > 0) out.endCardLogoDelay = Math.min(12, Math.round(raw.endCardLogoDelay))
  const focusTrack = normalizeFocusTrack(raw.videoFocusTrack)
  if (focusTrack) out.videoFocusTrack = focusTrack
  const fsrc = raw.videoFocusSrc as { w?: unknown; h?: unknown } | undefined
  if (focusTrack && fsrc && typeof fsrc.w === 'number' && typeof fsrc.h === 'number' && fsrc.w > 0 && fsrc.h > 0 && Number.isFinite(fsrc.w) && Number.isFinite(fsrc.h)) out.videoFocusSrc = { w: fsrc.w, h: fsrc.h }
  const focus = raw.videoFocus as { x?: unknown; y?: unknown } | undefined
  if (focus && typeof focus.x === 'number' && typeof focus.y === 'number' && Number.isFinite(focus.x) && Number.isFinite(focus.y)) {
    out.videoFocus = { x: Math.min(1, Math.max(0, focus.x)), y: Math.min(1, Math.max(0, focus.y)) }
  }
  if (typeof raw.audioSolo === 'string' && raw.audioSolo) out.audioSolo = raw.audioSolo

   // The applied Remotion design. Absent in projects saved before the design
   // registry existed, so it falls back to null instead of throwing.
   out.remotionDesignId = nonEmptyString(raw.remotionDesignId) ?? null
  const zones = normalizeProtectedZones(raw.protectedZones)
  if (zones) out.protectedZones = zones
  const look = normalizeLook(raw.look)
  if (look) out.look = look
  const shapes = normalizeShapes(raw.shapes)
  if (shapes) out.shapes = shapes
  const lotties = normalizeLottieClips(raw.lotties)
  if (lotties) out.lotties = lotties
  const captions = normalizeCaptions(raw.captions)
  if (captions) out.captions = captions
  const textStyles = normalizeTextStyles(raw.textStyles)
  if (textStyles) out.textStyles = textStyles
  const cutout = normalizeCutout(raw.cutout)
  if (cutout) out.cutout = cutout
  const sceneTransition = normalizeSceneTransition(raw.sceneTransition)
  if (sceneTransition) out.sceneTransition = sceneTransition
  const hints = normalizeImageHints(raw.imageHints)
  if (hints) out.imageHints = hints
  const rawScenes = isRecord(raw.remotionSceneIds) ? raw.remotionSceneIds : {}
  out.remotionSceneIds = {
    intro: nonEmptyString(rawScenes.intro) ?? null,
    outro: nonEmptyString(rawScenes.outro) ?? null,
  }

   return out
  } catch {
    return createDefaultPreviewSettings()
  }
}
