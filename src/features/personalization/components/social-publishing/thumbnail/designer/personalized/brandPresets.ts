/**
 * Saved brand presets: the sender's logo, three colours, logo corner, font name and branding mode, so one click brings back a
 * brand. Stored in this browser only (localStorage). A preset never holds a font file: the font has to be uploaded again, and
 * until then the template's own font is used.
 */
import type { BrandingMode } from './branding'
import { isCoLogoPos, isHex, type CoLogoPos } from './brandKit'

export interface BrandPreset {
  id: string
  name: string
  mode: BrandingMode
  /** A small PNG/JPEG/WebP data URL, or '' when the preset has no logo. */
  logo: string
  primary: string
  secondary: string
  accent: string
  logoPos: CoLogoPos
  /** The family name of an uploaded font (for example "Brand Poppins"), or ''. */
  fontFamily: string
  savedAt: number
}

export const PRESETS_KEY = 'smartvideo-thumbnail-brand-presets-v1'
export const MAX_PRESETS = 12
/** A logo bigger than this is not stored (the page shrinks it first). */
export const MAX_LOGO_CHARS = 160_000

type Store = Pick<Storage, 'getItem' | 'setItem'>
const MODES: BrandingMode[] = ['prospect', 'sender', 'both']
const LOGO = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i

/** Checks one saved value and keeps only what is safe to use; anything else makes the whole preset unusable. */
export function sanitizePreset(raw: unknown): BrandPreset | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const name = typeof r.name === 'string' ? r.name.replace(/\s+/g, ' ').trim().slice(0, 40) : ''
  if (!name || typeof r.id !== 'string' || !/^[\w-]{1,40}$/.test(r.id)) return null
  const logo = typeof r.logo === 'string' && r.logo.length <= MAX_LOGO_CHARS && LOGO.test(r.logo) ? r.logo : ''
  const font = typeof r.fontFamily === 'string' && /^Brand [\w ]{1,34}$/.test(r.fontFamily) ? r.fontFamily : ''
  return {
    id: r.id, name,
    mode: MODES.includes(r.mode as BrandingMode) ? (r.mode as BrandingMode) : 'prospect',
    logo,
    primary: isHex(r.primary) ? r.primary : '', secondary: isHex(r.secondary) ? r.secondary : '', accent: isHex(r.accent) ? r.accent : '',
    logoPos: isCoLogoPos(r.logoPos) ? r.logoPos : 'bottom-left',
    fontFamily: font,
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
  }
}

const storeOf = (s?: Store): Store | null => { try { return s ?? (typeof localStorage !== 'undefined' ? localStorage : null) } catch { return null } }

export function loadPresets(store?: Store): BrandPreset[] {
  const st = storeOf(store)
  if (!st) return []
  try {
    const list = JSON.parse(st.getItem(PRESETS_KEY) || '[]')
    return (Array.isArray(list) ? list : []).map(sanitizePreset).filter((p): p is BrandPreset => !!p).slice(0, MAX_PRESETS)
  } catch { return [] }
}

function write(list: BrandPreset[], store?: Store): void {
  const st = storeOf(store)
  if (!st) throw new Error('This browser will not keep presets (storage is turned off).')
  try { st.setItem(PRESETS_KEY, JSON.stringify(list)) } catch { throw new Error('The browser has no room left to keep this preset. Delete an older one, or use a smaller logo.') }
}

/** Saves a preset. A preset with the same name is replaced; the newest is first; at most 12 are kept. */
export function savePreset(p: Omit<BrandPreset, 'id' | 'savedAt'> & { id?: string }, store?: Store, now = Date.now()): BrandPreset[] {
  const clean = sanitizePreset({ ...p, id: p.id ?? `p${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, savedAt: now })
  if (!clean) throw new Error('Give the preset a name.')
  const same = loadPresets(store).find((x) => x.name.toLowerCase() === clean.name.toLowerCase())
  const next = [{ ...clean, id: same?.id ?? clean.id }, ...loadPresets(store).filter((x) => x.name.toLowerCase() !== clean.name.toLowerCase())].slice(0, MAX_PRESETS)
  write(next, store)
  return next
}

export function deletePreset(id: string, store?: Store): BrandPreset[] {
  const next = loadPresets(store).filter((p) => p.id !== id)
  write(next, store)
  return next
}
