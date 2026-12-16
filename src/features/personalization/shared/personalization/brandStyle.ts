/**
 * A plain-words reading of a business's look from what the website states: its page background, brand colours, tone and font names.
 * Pure and deterministic, no network and no AI credits. This is OUR reading of their colours, not something the site says, and it is
 * always labelled that way. It only describes; nothing here changes a video.
 */
import type { BeamBusinessProfile } from './beamProfileContent'

export interface BrandStyleReading {
  /** One line, e.g. "Warm and light, with a classic type feel". */
  summary: string
  /** Each observation and the facts it rests on. */
  points: Array<{ label: string; value: string; because: string }>
  /** Hints for the video that follow from the points (never applied automatically). */
  suggestions: string[]
}

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i

function rgb(hex: string): [number, number, number] | null {
  if (!HEX.test(hex.trim())) return null
  let h = hex.trim().slice(1)
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Relative luminance, 0 (black) to 1 (white). */
export function luminance(hex: string): number | null {
  const c = rgb(hex)
  if (!c) return null
  const lin = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
}

function hsl(hex: string): { h: number; s: number; l: number } | null {
  const c = rgb(hex)
  if (!c) return null
  const [r, g, b] = c.map((v) => v / 255)
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d !== 0) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return { h: ((h * 60) + 360) % 360, s, l }
}

const SERIF = /serif|georgia|times|garamond|playfair|lora|merriweather|cormorant|fraunces|newsreader|dm serif|cinzel|baskerville|bodoni|libre caslon/i
const SANS_ONLY = /sans|inter|roboto|helvetica|arial|montserrat|poppins|open sans|lato|nunito|manrope|outfit|figtree|work sans|rubik|sora|lexend|onest/i
const DISPLAY = /anton|bebas|oswald|archivo black|bangers|impact|orbitron|syne/i
const SCRIPT = /script|caveat|pacifico|dancing|permanent marker|patrick hand|brush/i

export function readBrandStyle(profile: BeamBusinessProfile | null | undefined): BrandStyleReading | null {
  const brand = profile?.brand
  if (!brand) return null
  const colours = [brand.primary_color, brand.secondary_color, brand.accent_color, ...(brand.palette ?? [])].filter((c): c is string => typeof c === 'string' && HEX.test(c.trim()))
  const bg = typeof brand.background_color === 'string' && HEX.test(brand.background_color.trim()) ? brand.background_color : null
  const fonts = [brand.heading_font, brand.body_font].filter((f): f is string => Boolean(f))
  if (!colours.length && !bg && !fonts.length) return null

  const points: BrandStyleReading['points'] = []
  const suggestions: string[] = []
  let tone = ''
  let mode = ''
  let feel = ''

  if (bg) {
    const lum = luminance(bg)
    if (lum !== null) {
      mode = lum < 0.18 ? 'dark' : lum > 0.6 ? 'light' : 'mid-tone'
      points.push({ label: 'Page', value: `${mode} background`, because: `their page background is ${bg}` })
      suggestions.push(mode === 'dark' ? 'Light text on a dark background will feel like their site.' : mode === 'light' ? 'Dark text on a light background will feel like their site.' : 'Check text contrast: their page background is mid-tone.')
    }
  }
  const lead = colours[0] ? hsl(colours[0]) : null
  if (lead) {
    const warm = (lead.h < 70 || lead.h >= 330) && lead.s > 0.15
    const cool = lead.h >= 170 && lead.h < 270 && lead.s > 0.15
    tone = lead.s < 0.15 ? 'neutral' : warm ? 'warm' : cool ? 'cool' : 'natural'
    points.push({ label: 'Colour', value: `${tone}${lead.s > 0.6 ? ', vivid' : lead.s < 0.3 ? ', muted' : ''}`, because: `their main colour is ${colours[0]}` })
    if (lead.s > 0.6) suggestions.push('Keep backgrounds simple: their main colour is strong and carries the look.')
  }
  if (fonts.length) {
    const f = fonts.join(' ')
    feel = SCRIPT.test(f) ? 'handwritten' : DISPLAY.test(f) ? 'bold display' : SERIF.test(f) && !/sans/i.test(f) ? 'classic (serif)' : SANS_ONLY.test(f) || /sans/i.test(f) ? 'clean modern (sans-serif)' : ''
    if (feel) points.push({ label: 'Type', value: feel, because: `their site uses ${fonts.join(' and ')}` })
  }
  if (brand.tone_of_voice) points.push({ label: 'Wording', value: brand.tone_of_voice, because: 'our reading of how their site is written' })

  const parts = [tone && mode ? `${tone[0].toUpperCase()}${tone.slice(1)} and ${mode}` : tone ? `${tone[0].toUpperCase()}${tone.slice(1)}` : mode ? `${mode[0].toUpperCase()}${mode.slice(1)}` : '', feel ? `${feel} type` : ''].filter(Boolean)
  if (!points.length) return null
  return { summary: parts.join(', with ') || 'Look read from their website', points, suggestions }
}
