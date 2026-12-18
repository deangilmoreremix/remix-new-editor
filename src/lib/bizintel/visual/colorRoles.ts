/**
 * Brand colour roles from logo / hero image palettes.
 * Built on the in-house `imageIntel` quantiser (no new dependency): this module takes its `PaletteColor[]` output,
 * assigns primary / secondary / accent / neutral roles and picks text colours that pass WCAG contrast.
 * Pure and offline. Everything it returns is an estimate read from pixels; the customer confirms it.
 */
import { suggestBrandPalette, hexDistance, type PaletteColor } from '../../../features/personalization/shared/personalization/intelligence/imageIntel'

export type { PaletteColor }

export type RoleSource = 'extracted' | 'derived' | 'default'

export interface BrandRoles {
  primary: string
  secondary: string
  accent: string
  neutralLight: string
  neutralDark: string
  /** Where each role came from: read from the images, derived from another colour, or a safe default. */
  sources: Record<'primary' | 'secondary' | 'accent' | 'neutralLight' | 'neutralDark', RoleSource>
  /** Text colour to put on each surface (always one of neutralLight, neutralDark, #ffffff, #000000). */
  text: { onPrimary: string; onSecondary: string; onAccent: string; onLight: string; onDark: string }
  /** WCAG contrast ratio of every text/surface pair above. */
  contrast: { onPrimary: number; onSecondary: number; onAccent: number; onLight: number; onDark: number }
  warnings: string[]
  /** Always true: the roles are guessed from pixels, not read from a brand guide. */
  estimated: true
}

export const DEFAULT_LIGHT = '#f8fafc'
export const DEFAULT_DARK = '#0f172a'

export function normalizeHex(h: string): string | null {
  const s = String(h ?? '').trim().toLowerCase()
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/.exec(s)
  if (!m) return null
  const v = m[1]!.length === 3 ? m[1]!.split('').map((c) => c + c).join('') : m[1]!
  return `#${v}`
}

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt((normalizeHex(hex) ?? '#000000').slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG 2.x contrast ratio, 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a), lb = relativeLuminance(b)
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

export function saturationOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex)
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b)
  return mx === 0 ? 0 : (mx - mn) / mx
}

/** The candidate with the highest contrast against `bg`. Ties keep the earlier candidate. */
export function bestTextOn(bg: string, candidates: string[]): { color: string; ratio: number } {
  let best = { color: candidates[0] ?? '#000000', ratio: 0 }
  for (const c of candidates) {
    const ratio = contrastRatio(bg, c)
    if (ratio > best.ratio + 1e-9) best = { color: c, ratio }
  }
  return best
}

const mix = (a: string, b: string, t: number) => {
  const [r1, g1, b1] = hexToRgb(a), [r2, g2, b2] = hexToRgb(b)
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t)
}

/** Merges several images' palettes into one list; `weight` lets a logo count for more than a hero photo. */
export function mergePalettes(inputs: { colors: PaletteColor[]; weight?: number }[]): PaletteColor[] {
  const total = inputs.reduce((s, i) => s + (i.weight ?? 1), 0) || 1
  const out: PaletteColor[] = []
  for (const { colors, weight = 1 } of inputs) {
    for (const c of colors) {
      const hex = normalizeHex(c.hex)
      if (!hex) continue
      const share = (c.share * weight) / total
      const near = out.find((o) => hexDistance(o.hex, hex) < 32)
      if (near) near.share += share
      else out.push({ hex, share })
    }
  }
  return out.sort((a, b) => b.share - a.share)
}

/**
 * Assigns brand roles. Returns null when there are no usable colours at all (nothing to build a kit from).
 * Primary/secondary/accent come from `suggestBrandPalette`; neutrals are the lightest and darkest low-saturation colours
 * found, otherwise safe defaults; every missing role is derived or defaulted and says so in `sources` and `warnings`.
 */
export function buildBrandRoles(colors: PaletteColor[]): BrandRoles | null {
  const clean = colors.map((c) => ({ hex: normalizeHex(c.hex), share: c.share })).filter((c): c is PaletteColor => !!c.hex)
  if (!clean.length) return null
  const warnings: string[] = []
  const sources: BrandRoles['sources'] = { primary: 'extracted', secondary: 'extracted', accent: 'extracted', neutralLight: 'default', neutralDark: 'default' }
  const s = suggestBrandPalette(clean)

  let primary = s.primary
  if (!primary) { primary = clean[0]!.hex; warnings.push('No clear brand colour found; the most common colour was used as primary.') }
  let secondary = s.secondary
  if (!secondary) { secondary = mix(primary, relativeLuminance(primary) > 0.5 ? '#000000' : '#ffffff', 0.35); sources.secondary = 'derived'; warnings.push('No second brand colour found; secondary is a shade of primary.') }
  let accent = s.accent
  if (!accent) { accent = mix(primary, relativeLuminance(primary) > 0.5 ? '#000000' : '#ffffff', 0.6); sources.accent = 'derived'; warnings.push('No distinct accent colour found; accent is a tint of primary.') }

  // Near-black and near-white count as neutral even when slightly tinted (a "black" of #0a0a14 is saturated only in ratio terms).
  const neutrals = clean.filter((c) => saturationOf(c.hex) < 0.18 || relativeLuminance(c.hex) < 0.03 || relativeLuminance(c.hex) > 0.9)
  const light = [...neutrals].sort((a, b) => relativeLuminance(b.hex) - relativeLuminance(a.hex))[0]
  const dark = [...neutrals].sort((a, b) => relativeLuminance(a.hex) - relativeLuminance(b.hex))[0]
  let neutralLight = DEFAULT_LIGHT, neutralDark = DEFAULT_DARK
  if (light && relativeLuminance(light.hex) > 0.6) { neutralLight = light.hex; sources.neutralLight = 'extracted' }
  else warnings.push('No light neutral found in the images; a default light surface was used.')
  if (dark && relativeLuminance(dark.hex) < 0.12) { neutralDark = dark.hex; sources.neutralDark = 'extracted' }
  else warnings.push('No dark neutral found in the images; a default dark surface was used.')

  const choices = [neutralLight, neutralDark, '#ffffff', '#000000']
  const pick = (bg: string) => bestTextOn(bg, choices)
  const t = { onPrimary: pick(primary), onSecondary: pick(secondary), onAccent: pick(accent), onLight: pick(neutralLight), onDark: pick(neutralDark) }
  const text = { onPrimary: t.onPrimary.color, onSecondary: t.onSecondary.color, onAccent: t.onAccent.color, onLight: t.onLight.color, onDark: t.onDark.color }
  const contrast = {
    onPrimary: round2(t.onPrimary.ratio), onSecondary: round2(t.onSecondary.ratio), onAccent: round2(t.onAccent.ratio),
    onLight: round2(t.onLight.ratio), onDark: round2(t.onDark.ratio),
  }
  for (const [k, v] of Object.entries(contrast)) {
    if (v < 3) warnings.push(`Text on ${k.slice(2).toLowerCase()} reaches only ${v}:1 contrast; do not use it for text.`)
    else if (v < 4.5) warnings.push(`Text on ${k.slice(2).toLowerCase()} reaches ${v}:1: fine for large text only (needs 4.5:1 for body text).`)
  }
  return { primary, secondary, accent, neutralLight, neutralDark, sources, text, contrast, warnings, estimated: true }
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Colour fields for the existing brand kit shapes: comma-separated strings as used by the stored brand profile
 * (`primary_colors`, `secondary_colors`), plus the explicit role map for the new template slots.
 */
export function toBrandKitColorFields(r: BrandRoles): { primary_colors: string; secondary_colors: string; roles: Pick<BrandRoles, 'primary' | 'secondary' | 'accent' | 'neutralLight' | 'neutralDark' | 'text'> } {
  return {
    primary_colors: [r.primary].join(', '),
    secondary_colors: [r.secondary, r.accent].join(', '),
    roles: { primary: r.primary, secondary: r.secondary, accent: r.accent, neutralLight: r.neutralLight, neutralDark: r.neutralDark, text: r.text },
  }
}
