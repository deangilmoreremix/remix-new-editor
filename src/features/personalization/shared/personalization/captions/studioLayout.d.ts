export interface CaptionToken { text: string; fromMs: number; toMs: number }
export interface CaptionPage { startMs: number; durationMs: number; tokens: CaptionToken[] }
export interface CaptionFrameStyle {
  fontSize?: number; maxLines?: number; safeZone?: string; position?: 'top' | 'middle' | 'bottom'; positionY?: number
  color?: string; highlightColor?: string; strokeColor?: string; backgroundColor?: string
  uppercase?: boolean; textCase?: 'upper' | 'lower' | 'title'; letterSpacing?: number; strokeWidth?: number; shadow?: false | { color?: string; blur?: number; distance?: number }
  stroke?: boolean; background?: boolean; highlightActive?: boolean
  animation?: 'highlight' | 'scale' | 'pop' | 'bounce' | 'glow' | 'box' | 'karaoke'
  weightTransition?: 'light-to-bold' | 'bold-to-light'
}
export interface FrameBox { x: number; y: number; w: number; h: number; r: number; color: string }
export interface FrameWord {
  text: string; width: number; cx: number; cy: number; scale: number; rtl: boolean; weight?: number
  box: FrameBox | null; color: string; wipe: { fraction: number; color: string } | null
  outlinePx: number; outlineColor: string | null; spacingPx: number; shadow: { color: string; blur: number; offsetY: number; offsetX?: number } | null
}
export interface CaptionFrame { fontPx: number; requestedPx: number; lineH: number; anim: string; lineBoxes: FrameBox[]; words: FrameWord[]; regrouped?: { piece: number; pieces: number } }
export function activePageAt(pages: CaptionPage[], ms: number, holdMs?: number): CaptionPage | null
export const SAFE_ZONES: Readonly<Record<string, { top: number; bottom: number; left: number; right: number }>>
export function layoutWords(tokens: { text: string }[], measure: (t: string) => number, maxWidth: number, uppercase?: boolean | 'upper' | 'lower' | 'title'): { lines: { words: { text: string; width: number; token: unknown }[]; width: number }[]; space: number }
export function layoutCaptionFrame(o: { page: CaptionPage | null | undefined; style?: CaptionFrameStyle; ms: number; width: number; height: number; measure: (t: string) => number }): CaptionFrame | null
export const WEIGHT_MOTION: Readonly<Record<'light-to-bold' | 'bold-to-light', [number, number]>>
export const HEAVY_WEIGHT: number

export const MIN_FONT_PCT: number
export function fitToMaxLines(tokens: { text: string }[], measure: (t: string) => number, maxWidth: number, uppercase: boolean | 'upper' | 'lower' | 'title', requestedPx: number, H: number, maxLines?: number): { fontPx: number; layout: ReturnType<typeof layoutWords> }
export function splitForLineLimit(tokens: CaptionToken[], measure: (t: string) => number, maxWidth: number, caseMode: boolean | 'upper' | 'lower' | 'title', limit: number): CaptionToken[][]
export function pieceAt(pieces: CaptionToken[][], ms: number): number
