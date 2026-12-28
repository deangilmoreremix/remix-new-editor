/**
 * The thumbnail compositions. Each template has a "look": a function that places pictures, shapes and text on the
 * stage using the helpers in LookCtx. They are built from the same few layer types the designer edits (pictures,
 * text, shapes), so every thumbnail stays fully editable, and each draws exactly the pictures the contact has:
 * nothing is invented, and a missing picture simply leaves its place out.
 */
import type { DesignBackground, ImageLayer, ShapeLayer, TextLayer } from '../model'
import type { Slot, ThumbTemplate } from './templates'
import type { ThumbData } from './data'

export interface R { x: number; y: number; w: number; h: number }
export interface Zone { head: R; sub: R; headExtra?: Partial<TextLayer>; subExtra?: Partial<TextLayer> }
type Rot = R & { rotation?: number }
type FontKey = 'display' | 'serif' | 'sans' | 'hand' | 'marker'

export interface LookCtx {
  tpl: ThumbTemplate
  d: ThumbData
  W: number
  H: number
  tall: boolean
  /** The area the picture composition fills: the whole canvas on landscape, the upper part on tall and square shapes. */
  S: R
  m: number
  from: string
  to: string
  accent: string
  ink: string
  light: boolean
  hasBrand: boolean
  brand: string
  fonts: Record<FontKey, string>
  headline: string
  subtitle: string
  badge: string
  placeholders: boolean
  /** True when a card built around a missing picture (QR code, before and after) uses its bare wording and layout. */
  bare: boolean
  has(slot: Slot): boolean
  /** Marks a slot as needed, so a missing one is reported (and a placeholder drawn in previews). */
  want(slot: Slot): boolean
  /** Width / height of a picture (its own shape when known). */
  aspect(slot: Slot): number
  bg(b: Partial<DesignBackground>): void
  rect(r: Rot, o?: Partial<ShapeLayer>): ShapeLayer
  disc(cx: number, cy: number, dia: number, o?: Partial<ShapeLayer>): ShapeLayer
  burst(cx: number, cy: number, dia: number, o?: Partial<ShapeLayer>): ShapeLayer
  pic(slot: Slot, r: Rot, o?: Partial<ImageLayer>): ImageLayer | null
  picUrl(url: string, r: Rot, o?: Partial<ImageLayer>, name?: string): ImageLayer | null
  /** Text with a chosen style, fitted to its box. */
  label(value: string, r: Rot, o?: Partial<TextLayer> & { size?: number; font?: FontKey; min?: number }): TextLayer | null
  head(r: R, o?: Partial<TextLayer> & { size?: number; font?: FontKey }): TextLayer | null
  sub(r: R, o?: Partial<TextLayer> & { size?: number; font?: FontKey }): TextLayer | null
  pill(label: string, r: Rot, fill?: string, labelColor?: string): void
  play(cx: number, cy: number, dia: number, style?: 'dark' | 'accent' | 'glass'): void
  logo(r: R, o?: { plate?: boolean }): void
  grp(cx: number, cy: number, deg: number): (r: R) => Rot
  mix(a: string, b: string, t: number): string
  shade(hex: string, amt: number): string
  rgba(hex: string, a: number): string
  browser(box: R, deg: number, o?: { dark?: boolean; focusTop?: boolean }): { screen: R; outer: R }
  laptop(box: R, deg: number): { screen: R }
  phone(box: R, deg: number): { screen: R }
  stripes(r: R, angle: number, color: string, count: number, gapColor?: string): void
  confetti(r: R, n: number, colors: string[]): void
  /** The text zone used on tall and square shapes: the headline and subtitle under the stage. */
  stack(): Zone
}

const R_ = (x: number, y: number, w: number, h: number): R => ({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) })
export const LOOKS: Record<string, (c: LookCtx) => Zone | void> = {}

/** A fraction of the stage as a rectangle. */
const sr = (c: LookCtx, fx: number, fy: number, fw: number, fh: number): R => R_(c.S.x + c.S.w * fx, c.S.y + c.S.h * fy, c.S.w * fw, c.S.h * fh)
const zone = (c: LookCtx, left: Zone): Zone => (c.tall ? c.stack() : left)
const shadow = (c: LookCtx, k = 1) => ({ color: 'rgba(0,0,0,0.45)', blur: Math.round(c.S.h * 0.05 * k), offsetX: 0, offsetY: Math.round(c.S.h * 0.025 * k) })

/** A large presenter portrait, cropped to keep the face in view. */
function portrait(c: LookCtx, r: Rot, o: Partial<ImageLayer> = {}) {
  return c.pic('presenter', r, { focus: { x: 0.5, y: 0.22 }, shadow: shadow(c), ...o })
}
/** A round portrait with a ring. */
function bubble(c: LookCtx, slot: 'presenter' | 'contact', cx: number, cy: number, dia: number, ring = '#ffffff') {
  // A large upright portrait (as in the reference designs) rather than a small circle: the same centre, inside the box the old circle used, so it never covers anything new.
  const w = Math.round(dia * 0.84), h = Math.round(dia)
  const r = R_(cx - w / 2, Math.max(0, cy - h / 2), w, h)
  const l = c.pic(slot, r, { mask: 'rounded', fit: 'cover', focus: { x: 0.5, y: 0.22 }, shadow: shadow(c, 0.8) })
  if (l) c.rect(r, { stroke: ring, strokeWidth: Math.max(4, Math.round(dia * 0.03)), radius: 0.12, name: 'Photo ring' })
  return l
}
/** Initials from a real name, drawn in a circle when there is no photo (never an invented person). */
function initials(c: LookCtx, cx: number, cy: number, dia: number, fill: string, ink: string) {
  const name = (c.d.fullName || c.d.firstName).trim()
  const text = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]?.toUpperCase() ?? '').join('')
  if (!text) return
  c.disc(cx, cy, dia, { fill, name: 'Initials circle' })
  c.label(text, R_(cx - dia / 2, cy - dia * 0.3, dia, dia * 0.6), { align: 'center', color: ink, size: Math.round(dia * 0.42), font: 'sans', fontWeight: 800 })
}
/** Headline and subtitle in the standard left column (landscape) or under the stage (tall). */
const leftZone = (c: LookCtx, y = 0.3, w = 0.44, h = 0.4): Zone => zone(c, { head: R_(c.m, c.H * y, c.W * w, c.H * h * 0.68), sub: R_(c.m, c.H * y + c.H * h * 0.72, c.W * w, c.H * h * 0.28) })

// ===================================================================== website family
LOOKS['website-spotlight'] = (c) => {
  c.bg({ angle: 35 })
  const { S } = c
  c.rect({ ...R_(S.x + S.w * 0.36, S.y + S.h * 0.02, S.w * 0.7, S.h * 0.5), rotation: -14 }, { fill: c.rgba(c.accent, 0.16), name: 'Accent band' })
  const win = c.browser(sr(c, 0.4, 0.1, 0.57, 0.7), -3)
  void win
  c.play(win.screen.x + win.screen.w / 2, win.screen.y + win.screen.h / 2, Math.round(S.h * 0.17), 'glass')
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.47, S.y + S.h * 0.74, Math.round(S.h * 0.42))
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.14), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.13, c.H * 0.06))
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.34, c.H * 0.34), sub: R_(c.m, c.H * 0.68, c.W * 0.28, c.H * 0.1) })
}
LOOKS['website-audit'] = (c) => {
  c.bg({ angle: 60 })
  const { S } = c
  const win = c.browser(sr(c, 0.42, 0.12, 0.54, 0.7), 0)
  const sc = win.screen
  const ringW = Math.max(4, Math.round(S.h * 0.011))
  const spots: [number, number, number][] = [[0.22, 0.3, 0.2], [0.72, 0.5, 0.17], [0.38, 0.78, 0.15]]
  ;(c.has('screenshot') || c.placeholders ? spots : []).forEach(([fx, fy, fd], i) => {
    const cx = sc.x + sc.w * fx, cy = sc.y + sc.h * fy, dia = sc.h * fd
    c.disc(cx, cy, dia, { stroke: c.accent, strokeWidth: ringW, name: `Audit marker ${i + 1}` })
    const nb = Math.round(S.h * 0.075)
    c.disc(cx + dia * 0.42, cy - dia * 0.45, nb, { fill: c.accent, name: `Audit number ${i + 1}` })
    c.label(String(i + 1), R_(cx + dia * 0.42 - nb / 2, cy - dia * 0.45 - nb * 0.28, nb, nb * 0.6), { align: 'center', color: '#111827', size: Math.round(nb * 0.62), font: 'sans', fontWeight: 900 })
  })
  c.play(sc.x + sc.w * 0.52, sc.y + sc.h * 0.52, Math.round(S.h * 0.13), 'accent')
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.46, S.y + S.h * 0.76, Math.round(S.h * 0.4))
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.18, S.h * 0.12), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.13, c.H * 0.065), c.accent, '#111827')
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.34, c.H * 0.36), sub: R_(c.m, c.H * 0.7, c.W * 0.27, c.H * 0.1) })
}
LOOKS['agency-pitch'] = (c) => {
  c.bg({ angle: 20 })
  const { S } = c
  c.disc(S.x + S.w * 0.72, S.y + S.h * 0.5, S.h * 1.05, { gradient: { from: c.rgba(c.accent, 0.28), to: c.rgba(c.accent, 0), angle: 0, radial: true }, fill: c.rgba(c.accent, 0.1), name: 'Glow' })
  const lap = c.laptop(sr(c, 0.4, 0.14, 0.52, 0.62), 0)
  void lap
  c.phone(sr(c, 0.83, 0.42, 0.14, 0.44), 6)
  c.play(lap.screen.x + lap.screen.w / 2, lap.screen.y + lap.screen.h / 2, Math.round(S.h * 0.15), 'glass')
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.46, S.y + S.h * 0.8, Math.round(S.h * 0.34))
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.13), { plate: true })
  if (!c.tall) ['Audit', 'Plan', 'Grow'].forEach((w, i) => c.pill(w, R_(c.m + i * c.W * 0.115, c.H * 0.76, c.W * 0.1, c.H * 0.06), i === 2 ? c.accent : c.rgba('#ffffff', 0.18), i === 2 ? '#052e2b' : '#ffffff'))
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.12, c.H * 0.06))
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.34, c.H * 0.36), sub: R_(c.m, c.H * 0.67, c.W * 0.27, c.H * 0.08) })
}
LOOKS['business-opportunity'] = (c) => {
  c.bg({ angle: 50 })
  const { S } = c
  const win = c.browser(sr(c, 0.42, 0.12, 0.54, 0.7), 2)
  const sc = win.screen
  const page = c.has('screenshot') || c.placeholders
  if (page) c.rect({ ...R_(sc.x + sc.w * 0.1, sc.y + sc.h * 0.2, sc.w * 0.55, sc.h * 0.16), rotation: -2 }, { fill: c.rgba(c.accent, 0.45), name: 'Highlight' })
  // a magnifying glass over the page
  const mx = sc.x + sc.w * 0.66, my = sc.y + sc.h * 0.62, md = sc.h * 0.5
  if (page) {
    c.disc(mx, my, md, { fill: c.rgba('#ffffff', 0.12), stroke: '#ffffff', strokeWidth: Math.max(6, Math.round(S.h * 0.018)), name: 'Magnifier' })
    c.rect({ ...R_(mx + md * 0.28, my + md * 0.42, md * 0.55, S.h * 0.03), rotation: 45 }, { fill: '#ffffff', radius: 0.5, name: 'Magnifier handle' })
  }
  c.play(sc.x + sc.w * 0.2, sc.y + sc.h * 0.7, Math.round(S.h * 0.13), 'accent')
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.46, S.y + S.h * 0.78, Math.round(S.h * 0.36))
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.18, S.h * 0.12), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.1, c.H * 0.065), c.accent, '#111827')
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.34, c.H * 0.36), sub: R_(c.m, c.H * 0.7, c.W * 0.27, c.H * 0.08) })
}
LOOKS['tutorial'] = (c) => {
  c.bg({ angle: 40 })
  const { S } = c
  const win = c.browser(sr(c, 0.46, 0.1, 0.5, 0.64), 0, { dark: true })
  c.play(win.screen.x + win.screen.w / 2, win.screen.y + win.screen.h / 2, Math.round(S.h * 0.14), 'accent')
  // numbered steps and a progress bar
  const sd = Math.round(S.h * 0.085)
  ;[1, 2, 3].forEach((n, i) => {
    const cx = S.x + S.w * 0.46 + i * S.w * 0.17 + sd / 2, cy = S.y + S.h * 0.84
    c.disc(cx, cy, sd, { fill: i === 0 ? c.accent : c.rgba('#ffffff', 0.22), name: `Step ${n}` })
    c.label(String(n), R_(cx - sd / 2, cy - sd * 0.3, sd, sd * 0.6), { align: 'center', color: i === 0 ? '#111827' : '#ffffff', size: Math.round(sd * 0.58), font: 'sans', fontWeight: 900 })
  })
  c.rect(R_(S.x + S.w * 0.46, S.y + S.h * 0.92, S.w * 0.5, S.h * 0.018), { fill: c.rgba('#ffffff', 0.25), radius: 0.5, name: 'Progress track' })
  c.rect(R_(S.x + S.w * 0.46, S.y + S.h * 0.92, S.w * 0.17, S.h * 0.018), { fill: c.accent, radius: 0.5, name: 'Progress' })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.46, S.y + S.h * 0.74, Math.round(S.h * 0.34))
  c.logo(R_(c.m, S.y + S.h * 0.05, S.w * 0.18, S.h * 0.1), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.13, c.H * 0.065), c.accent, '#111827')
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.36, c.H * 0.34), sub: R_(c.m, c.H * 0.68, c.W * 0.27, c.H * 0.08) })
}
LOOKS['animated-website'] = (c) => {
  c.bg({ angle: 30 })
  const { S } = c
  c.disc(S.x + S.w * 0.7, S.y + S.h * 0.5, S.h * 1.1, { gradient: { from: c.rgba(c.accent, 0.3), to: c.rgba(c.accent, 0), angle: 0, radial: true }, fill: c.rgba(c.accent, 0.08), name: 'Glow' })
  const win = c.browser(sr(c, 0.4, 0.12, 0.5, 0.64), 0)
  c.phone(sr(c, 0.78, 0.3, 0.17, 0.58), 0)
  c.play(win.screen.x + win.screen.w / 2, win.screen.y + win.screen.h / 2, Math.round(S.h * 0.16), 'glass')
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.46, S.y + S.h * 0.78, Math.round(S.h * 0.36))
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.14), { plate: true })
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.32, c.H * 0.34), sub: R_(c.m, c.H * 0.68, c.W * 0.27, c.H * 0.1) })
}

// ===================================================================== greeting family
LOOKS['personal-greeting'] = (c) => {
  c.bg({ angle: 35 })
  const { S } = c
  const board = sr(c, 0.05, 0.1, 0.64, 0.74)
  c.rect(R_(board.x, board.y + board.h * 0.96, board.w, board.h * 0.07), { fill: '#9ca3af', radius: 0.4, name: 'Marker tray' })
  c.rect({ ...board, rotation: -2 }, { fill: '#ffffff', stroke: '#cbd5e1', strokeWidth: Math.max(6, Math.round(S.h * 0.014)), radius: 0.04, shadow: shadow(c), name: 'Whiteboard' })
  // on square and tall canvases the presenter circle sits closer to the board, so the writing gets a narrower column
  const tw = c.W / c.H > 1.2 ? 0.86 : c.tall ? 0.58 : 0.68
  const hs = Math.round(S.h * (c.tall ? 0.2 : 0.21))
  c.label(c.headline, R_(board.x + board.w * 0.07, board.y + board.h * 0.12, board.w * tw, board.h * 0.5), { name: 'Headline', rotation: -3, color: '#1e3a8a', font: 'marker', size: hs, align: 'left', strokeWidth: 0, shadow: null, lineHeight: 1.1 })
  c.rect({ ...R_(board.x + board.w * 0.08, board.y + board.h * 0.66, board.w * 0.5, Math.max(6, S.h * 0.014)), rotation: -3 }, { fill: c.accent, radius: 0.5, name: 'Marker underline' })
  c.label(c.subtitle, R_(board.x + board.w * 0.07, board.y + board.h * 0.72, board.w * tw, board.h * 0.16), { rotation: -3, color: '#be185d', font: 'hand', size: Math.round(S.h * 0.085), align: 'left', fontWeight: 700, strokeWidth: 0, shadow: null })
  c.burst(board.x + board.w * 0.9, board.y + board.h * 0.12, S.h * 0.1, { fill: c.accent, name: 'Doodle star' })
  c.burst(board.x + board.w * 0.78, board.y + board.h * 0.8, S.h * 0.06, { fill: '#f472b6', name: 'Doodle star' })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.8, S.y + S.h * 0.5, Math.round(S.h * 0.66))
  c.play(S.x + S.w * 0.66, S.y + S.h * 0.88, Math.round(S.h * 0.13), 'accent')
  c.logo(R_(S.x + S.w * 0.74, S.y + S.h * 0.04, S.w * 0.2, S.h * 0.1), { plate: true })
}
LOOKS['thank-you'] = (c) => {
  c.bg({ angle: 50 })
  const { S } = c
  c.confetti(S, 26, [c.accent, '#ffffff', '#fbbf24', '#f472b6'])
  const card = sr(c, 0.06, 0.13, 0.62, 0.72)
  c.rect({ ...card, rotation: -4 }, { fill: '#fffdf7', radius: 0.04, shadow: shadow(c), name: 'Card' })
  c.rect({ ...R_(card.x + card.w * 0.12, card.y - S.h * 0.02, S.w * 0.09, S.h * 0.05), rotation: -35 }, { fill: c.rgba('#fde68a', 0.85), radius: 0.1, name: 'Tape' })
  c.rect({ ...R_(card.x + card.w * 0.8, card.y + S.h * 0.01, S.w * 0.09, S.h * 0.05), rotation: 30 }, { fill: c.rgba('#fde68a', 0.85), radius: 0.1, name: 'Tape' })
  c.label(c.headline, R_(card.x + card.w * 0.08, card.y + card.h * 0.12, card.w * 0.84, card.h * 0.52), { rotation: -4, color: '#065f46', font: 'hand', size: Math.round(S.h * 0.2), align: 'left', fontWeight: 700, strokeWidth: 0, shadow: null, lineHeight: 1.0 })
  c.label(c.subtitle, R_(card.x + card.w * 0.08, card.y + card.h * 0.7, card.w * 0.84, card.h * 0.18), { rotation: -4, color: '#0f766e', font: 'sans', size: Math.round(S.h * 0.05), align: 'left', fontWeight: 600, strokeWidth: 0, shadow: null })
  c.label('♥', R_(card.x + card.w * 0.8, card.y + card.h * 0.66, S.w * 0.1, S.h * 0.16), { rotation: -4, color: '#e11d48', font: 'sans', size: Math.round(S.h * 0.14), align: 'center', strokeWidth: 0, shadow: null })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * (c.tall ? 0.85 : 0.8), S.y + S.h * 0.52, Math.round(S.h * (c.tall ? 0.52 : 0.6)))
  c.play(S.x + S.w * 0.67, S.y + S.h * 0.86, Math.round(S.h * 0.12), 'dark')
  c.logo(R_(S.x + S.w * 0.74, S.y + S.h * 0.04, S.w * 0.2, S.h * 0.1), { plate: true })
}
LOOKS['follow-up'] = (c) => {
  c.bg({ angle: 60 })
  const { S } = c
  c.disc(S.x + S.w * 0.15, S.y + S.h * 0.95, S.h * 0.9, { fill: c.rgba('#ffffff', 0.06), name: 'Backdrop circle' })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.2, S.y + S.h * 0.34, Math.round(S.h * 0.5))
  const b1 = sr(c, 0.38, 0.1, 0.57, 0.4)
  c.rect(b1, { fill: '#ffffff', radius: 0.22, shadow: shadow(c), name: 'Message bubble' })
  c.rect({ ...R_(b1.x - S.h * 0.02, b1.y + b1.h * 0.5, S.h * 0.07, S.h * 0.07), rotation: 45 }, { fill: '#ffffff', radius: 0.1, name: 'Bubble tail' })
  c.label(c.headline, R_(b1.x + b1.w * 0.06, b1.y + b1.h * 0.12, b1.w * 0.88, b1.h * 0.76), { color: '#1e3a8a', font: 'sans', size: Math.round(S.h * 0.11), align: 'left', fontWeight: 800, strokeWidth: 0, shadow: null })
  const b2 = sr(c, 0.52, 0.56, 0.43, 0.2)
  c.rect(b2, { fill: c.accent, radius: 0.3, shadow: shadow(c, 0.7), name: 'Reply bubble' })
  c.label(c.subtitle, R_(b2.x + b2.w * 0.06, b2.y + b2.h * 0.18, b2.w * 0.88, b2.h * 0.64), { color: '#1e293b', font: 'sans', size: Math.round(S.h * 0.06), align: 'left', fontWeight: 700, strokeWidth: 0, shadow: null })
  ;[0, 1, 2].forEach((i) => c.disc(S.x + S.w * 0.43 + i * S.h * 0.045, S.y + S.h * 0.88, S.h * 0.028, { fill: c.rgba('#ffffff', 0.55 - i * 0.12), name: 'Typing dot' }))
  c.play(S.x + S.w * 0.2, S.y + S.h * 0.8, Math.round(S.h * 0.16), 'accent')
  c.logo(R_(S.x + S.w * 0.76, S.y + S.h * 0.84, S.w * 0.18, S.h * 0.1), { plate: true })
}

// ===================================================================== spotlight family
LOOKS['cinematic-spotlight'] = (c) => {
  c.bg({ angle: 90 })
  const { S } = c
  c.disc(S.x + S.w * 0.72, S.y + S.h * 0.4, S.h * 1.2, { gradient: { from: c.rgba(c.accent, 0.4), to: c.rgba(c.accent, 0), angle: 0, radial: true }, fill: c.rgba(c.accent, 0.1), name: 'Spotlight glow' })
  if (c.want('presenter') || c.placeholders) portrait(c, sr(c, 0.4, 0, 0.6, 1))
  c.rect(sr(c, 0.34, 0, 0.34, 1), { fill: c.rgba(c.from, 1), gradient: { from: c.rgba(c.from, 1), to: c.rgba(c.from, 0), angle: 0 }, name: 'Fade' })
  c.rect(R_(S.x, S.y, S.w, S.h * 0.07), { fill: '#000000', name: 'Letterbox top' })
  c.rect(R_(S.x, S.y + S.h * 0.93, S.w, S.h * 0.07), { fill: '#000000', name: 'Letterbox bottom' })
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.12, S.w * 0.18, S.h * 0.1), { plate: true })
  c.play(S.x + S.w * 0.1, S.y + S.h * 0.8, Math.round(S.h * 0.11), 'glass')
  return zone(c, { head: R_(c.m, c.H * 0.26, c.W * 0.44, c.H * 0.4), sub: R_(c.m, c.H * 0.68, c.W * 0.4, c.H * 0.08) })
}
LOOKS['important-announcement'] = (c) => {
  c.bg({ angle: 60 })
  const { S } = c
  c.stripes(R_(S.x, S.y, S.w, S.h * 0.07), 45, c.accent, Math.round(S.w / (S.h * 0.07) * 1.1), '#111111')
  c.stripes(R_(S.x, S.y + S.h * 0.93, S.w, S.h * 0.07), 45, c.accent, Math.round(S.w / (S.h * 0.07) * 1.1), '#111111')
  const pr = sr(c, 0.55, 0.14, 0.38, 0.72)
  if (c.want('presenter') || c.placeholders) {
    c.rect({ ...R_(pr.x - 12, pr.y - 12, pr.w + 24, pr.h + 24), rotation: 3 }, { fill: '#ffffff', radius: 0.04, shadow: shadow(c), name: 'Photo frame' })
    portrait(c, { ...pr, rotation: 3 }, { mask: 'rounded' })
  }
  c.burst(S.x + S.w * 0.55, S.y + S.h * 0.24, S.h * 0.3, { fill: c.accent, name: 'Alert burst' })
  c.label('!', R_(S.x + S.w * 0.55 - S.h * 0.15, S.y + S.h * 0.24 - S.h * 0.17, S.h * 0.3, S.h * 0.3), { align: 'center', color: '#7f1d1d', font: 'display', size: Math.round(S.h * 0.26), strokeWidth: 0, shadow: null })
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.11, S.w * 0.16, S.h * 0.09), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.23, c.W * 0.2, c.H * 0.07), c.accent, '#7f1d1d')
  c.play(S.x + S.w * 0.08, S.y + S.h * 0.82, Math.round(S.h * 0.1), 'dark')
  return zone(c, { head: R_(c.m, c.H * 0.32, c.W * 0.44, c.H * 0.36), sub: R_(c.m, c.H * 0.7, c.W * 0.4, c.H * 0.08) })
}
LOOKS['meeting-invite'] = (c) => {
  c.bg({ angle: 45 })
  const { S } = c
  const card = sr(c, 0.05, 0.14, 0.46, 0.68)
  c.rect(card, { fill: '#ffffff', radius: 0.05, shadow: shadow(c), name: 'Invitation card' })
  c.rect(R_(card.x, card.y, card.w, card.h * 0.17), { fill: c.accent, radius: 0.25, name: 'Card header' })
  c.rect(R_(card.x, card.y + card.h * 0.09, card.w, card.h * 0.08), { fill: c.accent, name: 'Card header' })
  c.label('VIDEO CALL', R_(card.x + card.w * 0.06, card.y + card.h * 0.035, card.w * 0.88, card.h * 0.11), { color: '#064e4a', size: Math.round(S.h * 0.05), font: 'sans', fontWeight: 900, letterSpacing: 2, strokeWidth: 0, shadow: null })
  c.label(c.headline, R_(card.x + card.w * 0.07, card.y + card.h * 0.22, card.w * 0.86, card.h * 0.42), { color: '#0f172a', size: Math.round(S.h * 0.14), font: 'display', align: 'left', strokeWidth: 0, shadow: null })
  const cta = c.subtitle
  if (cta) {
    c.rect(R_(card.x + card.w * 0.07, card.y + card.h * 0.72, card.w * 0.7, card.h * 0.16), { fill: '#0f766e', radius: 0.5, name: 'Button' })
    c.label(cta, R_(card.x + card.w * 0.1, card.y + card.h * 0.745, card.w * 0.64, card.h * 0.11), { color: '#ffffff', size: Math.round(S.h * 0.05), font: 'sans', fontWeight: 800, align: 'center', strokeWidth: 0, shadow: null })
  }
  ;[1.0, 1.28, 1.56].forEach((k, i) => c.disc(S.x + S.w * 0.76, S.y + S.h * 0.46, S.h * 0.5 * k, { stroke: c.rgba('#ffffff', 0.35 - i * 0.1), strokeWidth: Math.max(3, Math.round(S.h * 0.008)), name: 'Call ring' }))
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.76, S.y + S.h * 0.46, Math.round(S.h * 0.5))
  c.pill(c.badge || 'MEETING', R_(S.x + S.w * 0.65, S.y + S.h * 0.8, S.w * 0.22, S.h * 0.08), c.accent, '#064e4a')
  c.want('logo'); c.logo(R_(S.x + S.w * 0.78, S.y + S.h * 0.04, S.w * 0.17, S.h * 0.09), { plate: true })
  c.play(card.x + card.w * 0.86, card.y + card.h * 0.82, Math.round(S.h * 0.11), 'dark')
}
LOOKS['animated-presenter'] = (c) => {
  c.bg({ angle: 35 })
  const { S } = c
  const cx = S.x + S.w * 0.72, cy = S.y + S.h * 0.5
  ;[1.12, 1.3, 1.5].forEach((k, i) => c.disc(cx, cy, S.h * 0.62 * k, { stroke: c.rgba(c.accent, 0.5 - i * 0.15), strokeWidth: Math.max(3, Math.round(S.h * 0.01)), name: 'Pulse ring' }))
  if (c.want('presenter') || c.placeholders) {
    const l = c.pic('presenter', R_(cx - S.h * 0.31, cy - S.h * 0.31, S.h * 0.62, S.h * 0.62), { mask: 'circle', fit: 'cover', focus: { x: 0.5, y: 0.22 }, shadow: shadow(c) })
    if (l) c.disc(cx, cy, S.h * 0.62, { stroke: c.accent, strokeWidth: Math.max(8, Math.round(S.h * 0.025)), name: 'Photo ring' })
  }
  // sound bars: a voice message look
  ;[0.5, 0.9, 0.6, 1, 0.7, 0.45, 0.8].forEach((v, i) => c.rect(R_(S.x + S.w * 0.06 + i * c.W * 0.028, S.y + S.h * 0.92 - S.h * 0.2 * v, c.W * 0.014, S.h * 0.2 * v), { fill: c.accent, radius: 0.5, name: 'Sound bar' }))
  c.play(S.x + S.w * 0.6, S.y + S.h * 0.78, Math.round(S.h * 0.2), 'accent')
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.1), { plate: true })
  return zone(c, { head: R_(c.m, c.H * 0.24, c.W * 0.44, c.H * 0.36), sub: R_(c.m, c.H * 0.62, c.W * 0.4, c.H * 0.08) })
}

// ===================================================================== before / after family
/** No before or after picture to show: a bold headline layout with a big play button, never two empty frames. */
function bareCompare(c: LookCtx, tilted: boolean): Zone {
  const { S } = c
  const cx = S.x + S.w * (c.tall ? 0.5 : 0.78), cy = S.y + S.h * (c.tall ? 0.5 : 0.5)
  const big = Math.round(S.h * (c.tall ? 0.34 : 0.34))
  if (tilted) [1.5, 1.95, 2.4].forEach((k, i) => c.disc(cx, cy, big * k, { stroke: c.rgba(c.accent, 0.5 - i * 0.15), strokeWidth: Math.max(3, Math.round(S.h * 0.008)), name: 'Pulse ring' }))
  else c.stripes(R_(S.x, S.y + S.h * 0.9, S.w, S.h * 0.1), 45, c.accent, Math.round(S.w / (S.h * 0.1) * 1.1), c.rgba('#000000', 0.35))
  if (c.has('screenshot')) { const win = c.browser(sr(c, 0.5, 0.14, 0.46, 0.62), tilted ? 2 : -2); c.play(win.screen.x + win.screen.w / 2, win.screen.y + win.screen.h / 2, Math.round(S.h * 0.15), 'glass') }
  else c.play(cx, cy, big, 'accent')
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.12), { plate: true })
  c.rect(R_(c.m, c.H * (tilted ? 0.64 : 0.62), c.W * 0.12, Math.max(5, c.H * 0.012)), { fill: c.accent, radius: 0.5, name: 'Rule' })
  return zone(c, { head: R_(c.m, c.H * 0.24, c.W * (c.has('screenshot') ? 0.42 : 0.6), c.H * 0.36), sub: R_(c.m, c.H * 0.68, c.W * 0.5, c.H * 0.1) })
}
function compare(c: LookCtx, tilted: boolean): Zone | void {
  const { S } = c
  const have = (['before', 'after'] as const).filter((k) => c.has(k))
  if (!c.placeholders && !have.length) return bareCompare(c, tilted)
  // a preview shows both stand-ins; an export shows only the pictures that exist (one picture fills the frame, with no divider)
  const shown = c.placeholders ? (['before', 'after'] as const) : have
  const pair = shown.length === 2
  const frame = c.tall ? (tilted ? sr(c, 0.04, 0.4, 0.92, 0.5) : sr(c, 0.05, 0.38, 0.9, 0.52)) : tilted ? sr(c, 0.04, 0.24, 0.92, 0.6) : sr(c, 0.05, 0.22, 0.9, 0.62)
  const tag = (k: 'before' | 'after') => (k === 'before' ? '#ef4444' : '#22c55e')
  const label = (k: 'before' | 'after') => k.toUpperCase()
  if (!tilted) {
    const panels = pair ? [R_(frame.x, frame.y, frame.w / 2, frame.h), R_(frame.x + frame.w / 2, frame.y, frame.w / 2, frame.h)] : [R_(frame.x, frame.y, frame.w, frame.h)]
    c.want('before'); c.want('after')
    if (!c.placeholders) c.rect(R_(frame.x - 8, frame.y - 8, frame.w + 16, frame.h + 16), { fill: '#ffffff', radius: 0.03, shadow: shadow(c), name: 'Compare frame' })
    shown.forEach((k, i) => c.pic(k, panels[i], { fit: 'cover' }))
    if (pair) {
      c.rect(R_(frame.x + frame.w / 2 - 3, frame.y, 6, frame.h), { fill: '#ffffff', name: 'Divider' })
      const hd = Math.round(S.h * 0.12)
      c.disc(frame.x + frame.w / 2, frame.y + frame.h / 2, hd, { fill: '#ffffff', shadow: shadow(c, 0.6), name: 'Handle' })
      c.label('◀ ▶', R_(frame.x + frame.w / 2 - hd / 2, frame.y + frame.h / 2 - hd * 0.25, hd, hd * 0.5), { align: 'center', color: '#111827', size: Math.round(hd * 0.34), font: 'sans', fontWeight: 900, strokeWidth: 0, shadow: null })
      c.pill('BEFORE', R_(frame.x + 14, frame.y + 14, c.W * 0.13, c.H * 0.06), '#ef4444')
      c.pill('AFTER', R_(frame.x + frame.w - c.W * 0.13 - 14, frame.y + 14, c.W * 0.13, c.H * 0.06), '#22c55e')
    } else c.pill(label(shown[0]), R_(frame.x + 14, frame.y + 14, c.W * 0.13, c.H * 0.06), tag(shown[0]))
  } else {
    const a = R_(frame.x, frame.y + frame.h * 0.04, frame.w * 0.43, frame.h * 0.86)
    const b = R_(frame.x + frame.w * 0.52, frame.y, frame.w * 0.48, frame.h * 0.96)
    const solo = R_(frame.x + frame.w * 0.2, frame.y, frame.w * 0.6, frame.h * 0.96)
    c.want('before'); c.want('after')
    const boxes: [R, number][] = pair ? [[a, -4], [b, 3]] : [[solo, shown[0] === 'before' ? -3 : 3]]
    if (!c.placeholders) boxes.forEach(([r, deg]) => c.rect({ ...R_(r.x - 10, r.y - 10, r.w + 20, r.h + 20), rotation: deg }, { fill: '#ffffff', radius: 0.02, shadow: shadow(c), name: 'Photo frame' }))
    shown.forEach((k, i) => c.pic(k, { ...boxes[i][0], rotation: boxes[i][1] }, k === 'after' ? { fit: 'cover', border: { color: c.accent, width: Math.max(4, Math.round(S.h * 0.01)) } } : { fit: 'cover' }))
    if (pair) {
      const ax = frame.x + frame.w * 0.475, ay = frame.y + frame.h * 0.5
      c.disc(ax, ay, S.h * 0.15, { fill: c.accent, shadow: shadow(c, 0.6), name: 'Arrow disc' })
      c.label('→', R_(ax - S.h * 0.075, ay - S.h * 0.075, S.h * 0.15, S.h * 0.14), { align: 'center', color: '#0f172a', size: Math.round(S.h * 0.12), font: 'sans', fontWeight: 900, strokeWidth: 0, shadow: null })
    }
    shown.forEach((k, i) => c.pill(label(k), R_(boxes[i][0].x + 4, boxes[i][0].y + boxes[i][0].h - c.H * 0.1, c.W * (k === 'before' ? 0.12 : 0.12), c.H * 0.055), tag(k)))
  }
  c.head(R_(c.m, c.H * (c.tall ? 0.05 : 0.05), c.W - c.m * 2 - c.W * (c.tall ? 0.24 : 0.14), c.H * (c.tall ? 0.12 : 0.13)))
  c.sub(R_(c.m, S.y + S.h * (c.tall ? 0.93 : 0.86), c.W * 0.5, c.H * 0.065))
  c.play(c.W - c.m - Math.round(c.H * 0.055), c.H * 0.1, Math.round(c.H * 0.11), 'accent')
  c.logo(R_(c.W * 0.6, S.y + S.h * (c.tall ? 0.93 : 0.86), c.W * 0.12, c.H * 0.07))
}
LOOKS['before-after'] = (c) => { c.bg({ angle: 90 }); return compare(c, false) }
LOOKS['case-study'] = (c) => { c.bg({ angle: 45 }); return compare(c, true) }

// ===================================================================== product / offer family
LOOKS['product-showcase'] = (c) => {
  c.bg({ angle: 60 })
  const { S } = c
  c.disc(S.x + S.w * 0.72, S.y + S.h * 0.5, S.h * 1.0, { gradient: { from: c.rgba('#ffffff', 0.28), to: c.rgba('#ffffff', 0), angle: 0, radial: true }, fill: c.rgba('#ffffff', 0.05), name: 'Studio light' })
  c.disc(S.x + S.w * 0.72, S.y + S.h * 0.62, S.h * 0.8, { fill: c.rgba(c.accent, 0.25), name: 'Plate' })
  if (c.want('photo') || c.placeholders) c.pic('photo', sr(c, 0.48, 0.06, 0.48, 0.88), { fit: 'contain', mask: 'rounded', shadow: shadow(c, 1.4) })
  const offer = c.d.offer
  if (offer) {
    c.burst(S.x + S.w * 0.88, S.y + S.h * 0.2, S.h * 0.42, { fill: c.accent, rotation: 10, name: 'Offer burst' })
    c.label(offer, R_(S.x + S.w * 0.88 - S.h * 0.15, S.y + S.h * 0.2 - S.h * 0.09, S.h * 0.3, S.h * 0.18), { rotation: 10, align: 'center', color: '#111827', size: Math.round(S.h * 0.06), font: 'display', strokeWidth: 0, shadow: null, lineHeight: 1.0 })
  }
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.14), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.22, c.W * 0.1, c.H * 0.06), c.accent, '#111827')
  if (c.has('presenter')) bubble(c, 'presenter', S.x + S.w * 0.4, S.y + S.h * 0.82, Math.round(S.h * 0.26))
  c.play(S.x + S.w * 0.14, S.y + S.h * 0.84, Math.round(S.h * 0.12), 'glass')
  return zone(c, { head: R_(c.m, c.H * 0.32, c.W * 0.4, c.H * 0.34), sub: R_(c.m, c.H * 0.68, c.W * 0.34, c.H * 0.08) })
}
LOOKS['ecommerce-showcase'] = (c) => {
  c.bg({ angle: 45 })
  const { S } = c
  const urls = [...c.d.productUrls, ...c.d.photoUrls, ...c.d.serviceUrls].filter(Boolean).filter((u, i, a) => a.indexOf(u) === i).slice(0, 3)
  const tiles: [number, number, number][] = urls.length >= 3 ? [[0.44, 0.2, -6], [0.6, 0.1, 0], [0.76, 0.22, 6]] : urls.length === 2 ? [[0.5, 0.14, -4], [0.7, 0.2, 4]] : [[0.58, 0.1, 0]]
  const tw = S.w * (urls.length >= 3 ? 0.19 : urls.length === 2 ? 0.22 : 0.34), th = S.h * (urls.length === 1 ? 0.76 : 0.6)
  if (urls.length) tiles.forEach(([fx, fy, deg], i) => {
    const r = R_(S.x + S.w * fx, S.y + S.h * fy, tw, th)
    c.rect({ ...r, rotation: deg }, { fill: '#ffffff', radius: 0.06, shadow: shadow(c), name: `Product card ${i + 1}` })
    c.picUrl(urls[i], { ...R_(r.x + tw * 0.06, r.y + tw * 0.06, tw * 0.88, th - tw * 0.06 - th * 0.2), rotation: deg }, { fit: 'cover', mask: 'rounded' }, `Product ${i + 1}`)
    c.rect({ ...R_(r.x + tw * 0.06, r.y + th * 0.84, tw * 0.5, th * 0.07), rotation: deg }, { fill: '#e2e8f0', radius: 0.5, name: 'Card line' })
  })
  else if (c.placeholders) c.want('photo')
  const offer = c.d.offer
  if (offer) {
    c.burst(S.x + S.w * 0.9, S.y + S.h * 0.16, S.h * 0.4, { fill: c.accent, rotation: -8, name: 'Offer burst' })
    c.label(offer, R_(S.x + S.w * 0.9 - S.h * 0.15, S.y + S.h * 0.16 - S.h * 0.09, S.h * 0.3, S.h * 0.18), { rotation: -8, align: 'center', color: '#1e1b4b', size: Math.round(S.h * 0.055), font: 'display', strokeWidth: 0, shadow: null, lineHeight: 1.0 })
  }
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.14), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.22, c.W * 0.1, c.H * 0.06), c.accent, '#1e1b4b')
  c.play(S.x + S.w * 0.14, S.y + S.h * 0.84, Math.round(S.h * 0.12), 'glass')
  return zone(c, { head: R_(c.m, c.H * 0.32, c.W * 0.38, c.H * 0.34), sub: R_(c.m, c.H * 0.68, c.W * 0.34, c.H * 0.08) })
}
LOOKS['special-offer'] = (c) => {
  c.bg({ angle: 50 })
  const { S } = c
  if (c.want('photo') && c.has('photo')) { c.bg({ mode: 'image', imageSrc: c.d.photoUrls[0] || c.d.productUrls[0] || c.d.serviceUrls[0], brightness: 45 }) }
  c.burst(S.x + S.w * 0.7, S.y + S.h * 0.5, S.h * 1.12, { fill: c.rgba(c.accent, 0.22), name: 'Sunburst' })
  const t = sr(c, 0.46, 0.2, 0.5, 0.56)
  c.rect({ ...t, rotation: -3 }, { fill: '#fffbeb', radius: 0.08, shadow: shadow(c), name: 'Coupon' })
  c.disc(t.x + 2, t.y + t.h * 0.5, S.h * 0.09, { fill: c.from, name: 'Ticket notch' })
  c.disc(t.x + t.w - 2, t.y + t.h * 0.5, S.h * 0.09, { fill: c.from, name: 'Ticket notch' })
  for (let i = 0; i < 12; i++) c.rect({ ...R_(t.x + t.w * 0.12 + i * t.w * 0.065, t.y + t.h * 0.5 - 2, t.w * 0.035, 4), rotation: -3 }, { fill: '#d6d3d1', name: 'Perforation' })
  const offer = c.d.offer || 'A special offer'
  c.label('SPECIAL OFFER', R_(t.x + t.w * 0.08, t.y + t.h * 0.08, t.w * 0.84, t.h * 0.14), { rotation: -3, color: '#9a3412', size: Math.round(S.h * 0.05), font: 'sans', fontWeight: 900, letterSpacing: 3, align: 'center', strokeWidth: 0, shadow: null })
  c.label(offer, R_(t.x + t.w * 0.08, t.y + t.h * 0.2, t.w * 0.84, t.h * 0.26), { rotation: -3, color: '#7c2d12', size: Math.round(S.h * 0.14), font: 'display', align: 'center', strokeWidth: 0, shadow: null, lineHeight: 1.0 })
  if (c.d.cta || c.subtitle) c.label(c.subtitle || c.d.cta, R_(t.x + t.w * 0.1, t.y + t.h * 0.58, t.w * 0.8, t.h * 0.18), { rotation: -3, color: '#431407', size: Math.round(S.h * 0.055), font: 'sans', fontWeight: 800, align: 'center', strokeWidth: 0, shadow: null })
  c.play(t.x + t.w * 0.5, t.y + t.h * 0.88, Math.round(S.h * 0.11), 'dark')
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.14), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.22, c.W * 0.1, c.H * 0.06), c.accent, '#7c2d12')
  return zone(c, { head: R_(c.m, c.H * 0.32, c.W * 0.36, c.H * 0.36), sub: R_(0, 0, 0, 0) })
}

// ===================================================================== industry family (photo led)
function photoBg(c: LookCtx, brightness: number) {
  const src = c.d.photoUrls[0] || c.d.productUrls[0] || c.d.serviceUrls[0] || ''
  if (c.want('photo') && src) c.bg({ mode: 'image', imageSrc: src, brightness, blur: 0 })
  else if (c.placeholders && c.tpl.needs.includes('photo')) c.want('photo')
  // a dark fade under the text so the headline stays readable on any photograph
  c.rect(R_(0, c.H * 0.42, c.W, c.H * 0.58), { fill: 'rgba(0,0,0,0)', gradient: { from: 'rgba(0,0,0,0)', to: 'rgba(0,0,0,0.72)', angle: 90 }, name: 'Text scrim' })
}
LOOKS['real-estate'] = (c) => {
  c.bg({ angle: 60 })
  photoBg(c, 88)
  const { S } = c
  c.rect(sr(c, 0, 0.5, 1, 0.5), { fill: 'rgba(0,0,0,0.25)', gradient: { from: 'rgba(0,0,0,0)', to: 'rgba(0,0,0,0.6)', angle: 90 }, name: 'Shade' })
  const card = sr(c, 0.05, 0.52, 0.54, 0.38)
  c.rect(card, { fill: '#ffffff', radius: 0.07, shadow: shadow(c), name: 'Listing card' })
  c.rect(R_(card.x, card.y, card.w, S.h * 0.018), { fill: c.accent, radius: 0.5, name: 'Card accent' })
  c.label(c.headline, R_(card.x + card.w * 0.05, card.y + card.h * 0.1, card.w * 0.9, card.h * 0.5), { color: '#14532d', font: 'serif', size: Math.round(S.h * 0.095), align: 'left', strokeWidth: 0, shadow: null, lineHeight: 1.08 })
  c.label(c.subtitle, R_(card.x + card.w * 0.05, card.y + card.h * 0.68, card.w * 0.9, card.h * 0.2), { color: '#166534', font: 'sans', size: Math.round(S.h * 0.052), align: 'left', fontWeight: 700, strokeWidth: 0, shadow: null })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', card.x + card.w + S.h * 0.1, card.y + card.h * 0.18, Math.round(S.h * 0.3))
  c.logo(R_(S.x + S.w * 0.04, S.y + S.h * 0.05, S.w * 0.18, S.h * 0.11), { plate: true })
  if (c.badge) c.pill(c.badge, R_(card.x + card.w - S.w * 0.14, card.y - S.h * 0.045, S.w * 0.13, S.h * 0.08), c.accent, '#14532d')
  c.play(S.x + S.w * 0.8, S.y + S.h * 0.62, Math.round(S.h * 0.16), 'glass')
}
LOOKS['restaurant'] = (c) => {
  c.bg({ angle: 60 })
  photoBg(c, 52)
  const { S } = c
  const plate = sr(c, 0.14, 0.2, 0.72, 0.6)
  c.rect(plate, { fill: 'rgba(20,10,5,0.62)', radius: 0.08, shadow: shadow(c), name: 'Menu plate' })
  c.rect(R_(plate.x + S.h * 0.018, plate.y + S.h * 0.018, plate.w - S.h * 0.036, plate.h - S.h * 0.036), { stroke: c.accent, strokeWidth: Math.max(3, Math.round(S.h * 0.006)), radius: 0.07, name: 'Gold border' })
  c.label(c.headline, R_(plate.x + plate.w * 0.08, plate.y + plate.h * 0.16, plate.w * 0.84, plate.h * 0.46), { color: '#ffffff', font: 'serif', size: Math.round(S.h * 0.11), align: 'center', strokeWidth: 0, shadow: { color: 'rgba(0,0,0,0.5)', blur: 8, offsetX: 0, offsetY: 3 }, lineHeight: 1.08 })
  c.rect(R_(plate.x + plate.w * 0.3, plate.y + plate.h * 0.66, plate.w * 0.4, Math.max(3, S.h * 0.005)), { fill: c.accent, name: 'Ornament line' })
  c.burst(plate.x + plate.w * 0.5, plate.y + plate.h * 0.66, S.h * 0.045, { fill: c.accent, name: 'Ornament' })
  if (c.subtitle) c.label(c.subtitle, R_(plate.x + plate.w * 0.1, plate.y + plate.h * 0.72, plate.w * 0.8, plate.h * 0.16), { color: c.accent, font: 'hand', size: Math.round(S.h * 0.08), align: 'center', fontWeight: 700, strokeWidth: 0, shadow: null })
  c.logo(R_(S.x + S.w * 0.4, S.y + S.h * 0.04, S.w * 0.2, S.h * 0.12), { plate: true })
  c.play(S.x + S.w * 0.5, S.y + S.h * 0.88, Math.round(S.h * 0.11), 'glass')
  if (c.has('presenter')) bubble(c, 'presenter', S.x + S.w * 0.86, S.y + S.h * 0.66, Math.round(S.h * 0.2))
}
LOOKS['automotive'] = (c) => {
  c.bg({ angle: 90 })
  photoBg(c, 55)
  const { S } = c
  c.rect(sr(c, 0, 0, 1, 1), { fill: 'rgba(0,0,0,0.2)', gradient: { from: 'rgba(9,9,11,0.95)', to: 'rgba(9,9,11,0)', angle: 0 }, name: 'Shade' })
  c.rect({ ...R_(S.x - S.w * 0.05, S.y + S.h * 0.56, S.w * 0.62, S.h * 0.05), rotation: -10 }, { fill: c.accent, name: 'Speed stripe' })
  c.rect({ ...R_(S.x - S.w * 0.05, S.y + S.h * 0.65, S.w * 0.5, S.h * 0.025), rotation: -10 }, { fill: '#ffffff', name: 'Speed stripe' })
  c.rect({ ...R_(S.x - S.w * 0.05, S.y + S.h * 0.71, S.w * 0.38, S.h * 0.015), rotation: -10 }, { fill: c.accent, name: 'Speed stripe' })
  c.logo(R_(S.x + S.w * 0.78, S.y + S.h * 0.06, S.w * 0.17, S.h * 0.12), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, S.y + S.h * 0.08, S.w * 0.13, S.h * 0.075), c.accent, '#18181b')
  if (c.has('presenter')) bubble(c, 'presenter', S.x + S.w * 0.88, S.y + S.h * 0.66, Math.round(S.h * 0.26))
  c.play(S.x + S.w * 0.7, S.y + S.h * 0.5, Math.round(S.h * 0.15), 'accent')
  return zone(c, { head: R_(c.m, c.H * 0.2, c.W * 0.5, c.H * 0.34), sub: R_(c.m, c.H * 0.8, c.W * 0.5, c.H * 0.08) })
}
LOOKS['fitness'] = (c) => {
  c.bg({ angle: 70 })
  photoBg(c, 70)
  const { S } = c
  c.rect(sr(c, 0, 0, 0.62, 1), { fill: c.from, gradient: { from: c.rgba(c.from, 0.98), to: c.rgba(c.from, 0.55), angle: 0 }, name: 'Panel' })
  c.rect({ ...R_(S.x + S.w * 0.62, S.y - S.h * 0.1, S.w * 0.17, S.h * 1.3), rotation: 12 }, { fill: c.accent, name: 'Slash' })
  c.rect({ ...R_(S.x + S.w * 0.57, S.y - S.h * 0.1, S.w * 0.06, S.h * 1.3), rotation: 12 }, { fill: c.from, name: 'Slash gap' })
  const blk = R_(c.m - c.W * 0.01, c.H * 0.3, c.W * 0.46, c.H * 0.3)
  c.rect({ ...R_(blk.x, blk.y + c.H * 0.02, blk.w, blk.h * 0.28), rotation: -2 }, { fill: c.accent, name: 'Highlight block' })
  if (c.has('presenter')) bubble(c, 'presenter', S.x + S.w * 0.84, S.y + S.h * 0.6, Math.round(S.h * 0.46))
  c.logo(R_(S.x + S.w * 0.04, S.y + S.h * 0.06, S.w * 0.18, S.h * 0.11), { plate: true })
  if (c.badge) c.pill(c.badge, R_(c.m, c.H * 0.2, c.W * 0.13, c.H * 0.065), c.accent, '#052e16')
  if (c.d.offer) {
    c.burst(S.x + S.w * 0.9, S.y + S.h * 0.18, S.h * 0.4, { fill: c.accent, rotation: 8, name: 'Offer burst' })
    c.label(c.d.offer, R_(S.x + S.w * 0.9 - S.h * 0.15, S.y + S.h * 0.18 - S.h * 0.09, S.h * 0.3, S.h * 0.18), { rotation: 8, align: 'center', color: '#052e16', size: Math.round(S.h * 0.055), font: 'display', strokeWidth: 0, shadow: null, lineHeight: 1.0 })
  }
  c.play(S.x + S.w * 0.1, S.y + S.h * 0.82, Math.round(S.h * 0.12), 'accent')
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.4, c.H * 0.32), sub: R_(0, 0, 0, 0) })
}
LOOKS['beauty-wellness'] = (c) => {
  c.bg({ angle: 45 })
  const { S } = c
  const arch = sr(c, 0.56, 0.08, 0.36, 0.84)
  c.rect(R_(arch.x + S.w * 0.015, arch.y + S.h * 0.02, arch.w, arch.h), { stroke: c.accent, strokeWidth: Math.max(3, Math.round(S.h * 0.006)), radius: 0.5, name: 'Arch outline' })
  const src = c.d.serviceUrls[0] || c.d.photoUrls[0] || c.d.productUrls[0] || ''
  if (c.want('photo') && src) c.picUrl(src, arch, { fit: 'cover', mask: 'rounded' }, 'Photo')
  else if (c.placeholders) c.rect(arch, { fill: c.rgba('#ffffff', 0.35), radius: 0.5, name: 'Arch' })
  else c.rect(arch, { fill: c.rgba(c.accent, 0.16), gradient: { from: c.rgba(c.accent, 0.3), to: c.rgba(c.accent, 0.06), angle: 90 }, radius: 0.5, name: 'Arch' })
  c.rect(arch, { stroke: '#ffffff', strokeWidth: Math.max(4, Math.round(S.h * 0.01)), radius: 0.5, name: 'Arch frame' })
  c.disc(S.x + S.w * 0.52, S.y + S.h * 0.8, S.h * 0.3, { fill: c.rgba(c.accent, 0.35), name: 'Soft circle' })
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.18, S.h * 0.12), { plate: true })
  if (c.has('presenter')) bubble(c, 'presenter', S.x + S.w * 0.52, S.y + S.h * 0.8, Math.round(S.h * 0.26))
  c.play(S.x + S.w * 0.74, S.y + S.h * 0.5, Math.round(S.h * 0.14), 'glass')
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.44, c.H * 0.36), sub: R_(c.m, c.H * 0.7, c.W * 0.4, c.H * 0.1) })
}

// ===================================================================== brand family
LOOKS['brand-spotlight'] = (c) => {
  c.bg({ angle: 90 })
  const { S } = c
  c.rect(sr(c, 0.5, 0, 0.5, 1), { fill: c.rgba('#ffffff', 0.08), name: 'Right panel' })
  const card = sr(c, 0.52, 0.1, 0.42, 0.5)
  const showCard = c.has('logo') || !!c.d.businessName || c.placeholders
  if (showCard) c.rect(card, { fill: '#ffffff', radius: 0.07, shadow: shadow(c), name: 'Logo card' })
  if (c.want('logo') && c.has('logo')) c.pic('logo', R_(card.x + card.w * 0.12, card.y + card.h * 0.14, card.w * 0.76, card.h * 0.72), { fit: 'contain' })
  else if (c.d.businessName) c.label(c.d.businessName, R_(card.x + card.w * 0.08, card.y + card.h * 0.2, card.w * 0.84, card.h * 0.6), { color: c.from, font: 'display', size: Math.round(S.h * 0.12), align: 'center', strokeWidth: 0, shadow: null })
  else if (c.placeholders) c.want('logo')
  const sw = [c.hasBrand ? c.brand : c.accent, c.accent, c.to, '#ffffff']
  if (showCard) sw.forEach((col, i) => c.disc(card.x + card.w * (0.18 + i * 0.21), card.y + card.h + S.h * 0.09, S.h * 0.085, { fill: col, stroke: 'rgba(255,255,255,0.7)', strokeWidth: 3, name: 'Brand swatch' }))
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.55, S.y + S.h * 0.8, Math.round(S.h * 0.34))
  c.play(S.x + S.w * 0.22, S.y + S.h * 0.84, Math.round(S.h * 0.12), 'accent')
  return zone(c, { head: R_(c.m, c.H * 0.24, c.W * 0.4, c.H * 0.36), sub: R_(c.m, c.H * 0.62, c.W * 0.38, c.H * 0.08) })
}
LOOKS['testimonial'] = (c) => {
  c.bg({ angle: 60 })
  const { S } = c
  c.label('“', R_(c.m * 0.8, S.y + S.h * 0.02, S.w * 0.2, S.h * 0.4), { color: c.accent, font: 'serif', size: Math.round(S.h * 0.55), strokeWidth: 0, shadow: null, lineHeight: 1 })
  const card = sr(c, 0.58, 0.14, 0.36, 0.7)
  const face = c.want('presenter') || c.placeholders
  if (face) c.rect({ ...R_(card.x + S.w * 0.015, card.y + S.h * 0.02, card.w, card.h), rotation: 3 }, { fill: c.accent, radius: 0.05, name: 'Frame offset' })
  if (face) portrait(c, { ...card, rotation: -1 }, { mask: 'rounded' })
  c.want('logo'); c.logo(R_(card.x + card.w * 0.06, card.y + card.h * 0.84, card.w * 0.5, card.h * 0.12), { plate: true })
  c.play(card.x + card.w * 0.84, card.y + card.h * 0.88, Math.round(S.h * 0.12), 'accent')
  c.rect(R_(c.m, S.y + S.h * 0.8, S.w * 0.08, Math.max(4, S.h * 0.01)), { fill: c.accent, name: 'Rule' })
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * (face ? 0.5 : 0.84), c.H * 0.36), sub: R_(c.m, c.H * 0.84, c.W * 0.4, c.H * 0.07) })
}
LOOKS['onboarding'] = (c) => {
  c.bg({ angle: 50 })
  const { S } = c
  c.confetti(S, 22, [c.accent, '#ffffff', '#fbbf24', '#34d399'])
  const steps = ['Watch', 'Reply', 'Get started']
  steps.forEach((w, i) => {
    const r = sr(c, 0.55, 0.1 + i * 0.27, 0.4, 0.22)
    c.rect(r, { fill: '#ffffff', radius: 0.25, shadow: shadow(c, 0.7), name: `Step card ${i + 1}` })
    const d = r.h * 0.62
    c.disc(r.x + r.h * 0.5, r.y + r.h / 2, d, { fill: i === 0 ? c.accent : '#e0f2fe', name: `Step number ${i + 1}` })
    c.label(String(i + 1), R_(r.x + r.h * 0.5 - d / 2, r.y + r.h / 2 - d * 0.3, d, d * 0.6), { align: 'center', color: '#0c4a6e', size: Math.round(d * 0.6), font: 'sans', fontWeight: 900, strokeWidth: 0, shadow: null })
    c.label(w, R_(r.x + r.h * 1.0, r.y + r.h * 0.26, r.w - r.h * 1.1, r.h * 0.5), { color: '#0c4a6e', size: Math.round(r.h * 0.4), font: 'sans', fontWeight: 800, align: 'left', strokeWidth: 0, shadow: null })
  })
  if (c.want('presenter') || c.placeholders) bubble(c, 'presenter', S.x + S.w * 0.18, S.y + S.h * 0.8, Math.round(S.h * 0.32))
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.12), { plate: true })
  c.play(S.x + S.w * 0.42, S.y + S.h * 0.84, Math.round(S.h * 0.12), 'accent')
  return zone(c, { head: R_(c.m, c.H * 0.2, c.W * 0.46, c.H * 0.34), sub: R_(c.m, c.H * 0.56, c.W * 0.4, c.H * 0.08) })
}

// ===================================================================== profile family
LOOKS['professional-services'] = (c) => {
  c.bg({ angle: 90 })
  const { S } = c
  const left = sr(c, 0, 0, 0.4, 1)
  if (c.want('contact') && c.has('contact')) c.pic('contact', left, { fit: 'cover', focus: { x: 0.5, y: 0.25 } })
  else { c.rect(left, { fill: c.rgba('#ffffff', 0.12), name: 'Portrait panel' }); initials(c, left.x + left.w / 2, left.y + left.h * 0.42, S.h * 0.34, c.accent, '#0f172a'); if (c.placeholders) c.want('contact') }
  c.rect(R_(left.x + left.w - S.w * 0.008, 0, S.w * 0.008, S.h), { fill: c.accent, name: 'Accent bar' })
  c.logo(R_(S.x + S.w * 0.44, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.12), { plate: true })
  if (c.d.location) c.pill(c.d.location, R_(S.x + S.w * 0.44, S.y + S.h * 0.8, S.w * 0.2, S.h * 0.08), c.rgba('#ffffff', 0.18), '#ffffff')
  c.play(S.x + S.w * 0.92, S.y + S.h * 0.86, Math.round(S.h * 0.14), 'accent')
  return zone(c, { head: R_(S.x + S.w * 0.44, c.H * 0.26, c.W * 0.5, c.H * 0.4), sub: R_(S.x + S.w * 0.44, c.H * 0.68, c.W * 0.5, c.H * 0.08) })
}
LOOKS['linkedin-profile'] = (c) => {
  c.bg({ angle: 90 })
  const { S } = c
  const card = sr(c, 0.05, 0.08, 0.9, 0.84)
  c.rect(card, { fill: '#ffffff', radius: 0.04, shadow: shadow(c), name: 'Profile card' })
  c.rect(R_(card.x, card.y, card.w, card.h * 0.3), { fill: c.from, gradient: { from: '#0a66c2', to: '#38bdf8', angle: 20 }, radius: 0.2, name: 'Banner' })
  c.rect(R_(card.x, card.y + card.h * 0.15, card.w, card.h * 0.15), { fill: '#38bdf8', gradient: { from: '#2fa3e6', to: '#38bdf8', angle: 20 }, name: 'Banner' })
  const dia = Math.round(S.h * 0.36), cx = card.x + card.w * 0.17, cy = card.y + card.h * 0.3
  if (c.want('contact') && c.has('contact')) bubble(c, 'contact', cx, cy, dia)
  else { const named = !!(c.d.fullName || c.d.firstName).trim(); c.disc(cx, cy, dia, { fill: named ? '#e2e8f0' : '#0a66c2', stroke: '#ffffff', strokeWidth: 8, name: 'Photo ring' }); if (named) initials(c, cx, cy, dia * 0.9, '#cbd5e1', '#334155'); if (c.placeholders) c.want('contact') }
  c.label(c.headline, R_(card.x + card.w * 0.34, card.y + card.h * 0.38, card.w * 0.6, card.h * 0.3), { color: '#0f172a', font: 'sans', size: Math.round(S.h * 0.085), align: 'left', fontWeight: 800, strokeWidth: 0, shadow: null })
  c.label(c.subtitle, R_(card.x + card.w * 0.34, card.y + card.h * 0.7, card.w * 0.6, card.h * 0.12), { color: '#475569', font: 'sans', size: Math.round(S.h * 0.052), align: 'left', fontWeight: 600, strokeWidth: 0, shadow: null })
  c.logo(R_(card.x + card.w * 0.04, card.y + card.h * 0.72, card.w * 0.2, card.h * 0.18))
  c.play(card.x + card.w * 0.9, card.y + card.h * 0.16, Math.round(S.h * 0.14), 'glass')
}
LOOKS['social-profile'] = (c) => {
  c.bg({ angle: 35 })
  const { S } = c
  c.disc(S.x + S.w * 0.18, S.y + S.h * 0.18, S.h * 0.3, { fill: c.rgba('#ffffff', 0.12), name: 'Bubble' })
  c.disc(S.x + S.w * 0.9, S.y + S.h * 0.86, S.h * 0.22, { fill: c.rgba('#ffffff', 0.12), name: 'Bubble' })
  const cx = S.x + S.w * 0.7, cy = S.y + S.h * 0.5, dia = Math.round(S.h * 0.7)
  const photo = c.want('contact') && c.has('contact')
  const hasName = !!(c.d.fullName || c.d.firstName).trim()
  c.disc(cx, cy, dia * 1.12, { gradient: { from: '#fde68a', to: '#f472b6', angle: 45 }, fill: '#f472b6', name: 'Story ring' })
  c.disc(cx, cy, dia * 1.04, { fill: '#ffffff', name: 'Ring gap' })
  if (photo) c.pic('contact', R_(cx - dia / 2, cy - dia / 2, dia, dia), { mask: 'circle', fit: 'cover', focus: { x: 0.5, y: 0.25 } })
  else {
    // no photo: a solid brand disc with the real initials (or just the disc), never an empty white circle
    c.disc(cx, cy, dia, { fill: c.from, gradient: { from: c.shade(c.from, 0.04), to: c.to, angle: 45 }, name: 'Photo' })
    if (hasName) initials(c, cx, cy, dia * 0.8, c.rgba('#ffffff', 0.18), '#ffffff')
    if (c.placeholders) c.want('contact')
  }
  c.burst(cx + dia * 0.42, cy - dia * 0.42, S.h * 0.14, { fill: c.accent, name: 'Spark' })
  c.play(cx + dia * 0.36, cy + dia * 0.42, Math.round(S.h * 0.15), 'accent')
  c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.18, S.h * 0.11), { plate: true })
  return zone(c, { head: R_(c.m, c.H * 0.3, c.W * 0.4, c.H * 0.3), sub: R_(c.m, c.H * 0.64, c.W * 0.4, c.H * 0.1) })
}

// ===================================================================== QR card
LOOKS['qr-card'] = (c) => {
  c.bg({ angle: 45 })
  const { S } = c
  const card = sr(c, 0.56, 0.1, 0.38, 0.8)
  c.want('qr')
  if (c.bare) {
    // no QR code to scan: a glass video card with a big play button and an honest ribbon
    c.rect(card, { fill: c.rgba('#ffffff', 0.1), stroke: c.rgba('#ffffff', 0.5), strokeWidth: Math.max(3, Math.round(S.h * 0.006)), radius: 0.06, shadow: shadow(c), name: 'Video card' })
    c.play(card.x + card.w / 2, card.y + card.h * 0.42, Math.round(Math.min(card.w * 0.5, card.h * 0.36)), 'accent')
    c.rect(R_(card.x, card.y + card.h * 0.84, card.w, card.h * 0.16), { fill: c.accent, radius: 0.35, name: 'Watch ribbon' })
    c.rect(R_(card.x, card.y + card.h * 0.84, card.w, card.h * 0.07), { fill: c.accent, name: 'Watch ribbon' })
    c.label('WATCH YOUR VIDEO', R_(card.x + card.w * 0.05, card.y + card.h * 0.865, card.w * 0.9, card.h * 0.1), { align: 'center', color: '#111827', font: 'sans', size: Math.round(S.h * 0.05), fontWeight: 900, letterSpacing: 2, strokeWidth: 0, shadow: null })
  } else {
    c.rect(card, { fill: '#ffffff', radius: 0.06, shadow: shadow(c), name: 'QR card' })
    const q = Math.min(card.w * 0.74, card.h * 0.62)
    const qr = R_(card.x + (card.w - q) / 2, card.y + card.h * 0.1, q, q)
    const arm = q * 0.2, t = Math.max(5, Math.round(S.h * 0.012))
    ;([[qr.x - t * 2, qr.y - t * 2, 1, 1], [qr.x + qr.w + t * 2, qr.y - t * 2, -1, 1], [qr.x - t * 2, qr.y + qr.h + t * 2, 1, -1], [qr.x + qr.w + t * 2, qr.y + qr.h + t * 2, -1, -1]] as [number, number, number, number][]).forEach(([x, y, sx, sy]) => {
      c.rect(R_(sx > 0 ? x : x - arm, sy > 0 ? y : y - t, arm, t), { fill: c.accent, name: 'Corner' })
      c.rect(R_(sx > 0 ? x : x - t, sy > 0 ? y : y - arm, t, arm), { fill: c.accent, name: 'Corner' })
    })
    c.pic('qr', qr, { fit: 'contain' })
    c.rect(R_(card.x, card.y + card.h * 0.84, card.w, card.h * 0.16), { fill: c.accent, radius: 0.35, name: 'Scan ribbon' })
    c.rect(R_(card.x, card.y + card.h * 0.84, card.w, card.h * 0.07), { fill: c.accent, name: 'Scan ribbon' })
    c.label('SCAN TO WATCH', R_(card.x + card.w * 0.05, card.y + card.h * 0.865, card.w * 0.9, card.h * 0.1), { align: 'center', color: '#111827', font: 'sans', size: Math.round(S.h * 0.055), fontWeight: 900, letterSpacing: 2, strokeWidth: 0, shadow: null })
  }
  c.want('logo'); c.logo(R_(c.m, S.y + S.h * 0.07, S.w * 0.2, S.h * 0.13), { plate: true })
  c.play(S.x + S.w * 0.12, S.y + S.h * 0.84, Math.round(S.h * 0.11), 'glass')
  return zone(c, { head: R_(c.m, c.H * 0.28, c.W * 0.46, c.H * 0.36), sub: R_(c.m, c.H * 0.66, c.W * 0.44, c.H * 0.1) })
}
