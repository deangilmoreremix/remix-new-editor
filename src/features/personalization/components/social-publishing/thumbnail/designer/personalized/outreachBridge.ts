/**
 * Lets the existing Video Outreach thumbnail designer (plain JS) draw with the 30 templates.
 * It keeps that designer's own pieces: the video frame, the prospect's website picture, the logo, the words and the
 * saved colours. Nothing here uploads or fetches: the caller passes the pictures it already has.
 */
import { renderProject, type RenderAssets, type DrawableImage } from '../render'
import { makeMeasure } from '../measure'
import { animationFrames, compileThumbnail, type Compiled } from './compile'
import { domainOf, type ThumbData } from './data'
import { getTemplate, TEMPLATES } from './templates'
import { ensureTemplateFonts, onTemplateFonts } from './templateFonts'

/** Starts loading the display fonts and calls `redraw` once when they are ready (for the plain-JS outreach screens). */
export function whenTemplateFontsReady(redraw: () => void): () => void { return onTemplateFonts(redraw) }

export interface OutreachContact { firstName?: string; lastName?: string; company?: string; website?: string; jobTitle?: string; industry?: string; city?: string }
export interface OutreachDraw {
  templateId: string
  contact: OutreachContact
  /** The words written in the designer, already filled in for this contact. Empty = the template's own wording. */
  headline?: string
  frame?: DrawableImage | null
  site?: DrawableImage | null
  logo?: DrawableImage | null
  /** A QR picture of the contact's own landing link. Only the QR styles use it; without it they are not offered. */
  qr?: DrawableImage | null
  width: number
  height: number
  durationSeconds?: number
  /** Show the play button (the designer's "play button" switch). */
  showPlay?: boolean
  brandColor?: string
}

/**
 * The styles offered in Video Outreach. A style that needs a QR code of the contact's own landing link is offered only once that link
 * exists (`{ qr: true }`, after the campaign is generated); before then it would draw the card with its QR missing.
 */
export const outreachTemplates = (opts: { qr?: boolean } = {}) => TEMPLATES.filter((t) => opts.qr || !t.needs.includes('qr')).map((t) => ({ id: t.id, number: t.number, name: t.name, category: t.category, description: t.description }))

/** True for a style that is drawn with a QR code of the contact's landing link. */
export const templateNeedsQr = (id: string): boolean => Boolean(getTemplate(id)?.needs.includes('qr'))

const KEYS = { frame: 'outreach:frame', site: 'outreach:site', logo: 'outreach:logo', qr: 'outreach:qr' } as const
// An image has naturalWidth, a playing video has videoWidth (its width attribute is 0), a canvas has width.
const dim = (i: DrawableImage, a: 'Width' | 'Height'): number => { const o = i as unknown as Record<string, number | undefined>; return o[`natural${a}`] ?? o[`video${a}`] ?? o[a.toLowerCase()] ?? 0 }
export const sizeOf = (i: DrawableImage) => ({ w: dim(i, 'Width'), h: dim(i, 'Height') })

/** Thumbnail data from the contact and the pictures the outreach designer holds. Only what really exists is filled in. */
export function outreachData(i: OutreachDraw): ThumbData {
  const first = (i.contact.firstName || '').trim(), last = (i.contact.lastName || '').trim()
  const website = (i.contact.website || '').trim()
  return {
    firstName: first, lastName: last, fullName: [first, last].filter(Boolean).join(' '), businessName: (i.contact.company || '').trim(),
    website, domain: domainOf(website), industry: (i.contact.industry || '').trim(), location: (i.contact.city || '').trim(), headline: '', subtitle: '', greeting: '', offer: '', cta: '', landingUrl: '', durationSeconds: i.durationSeconds ?? null,
    brandColor: /^#[0-9a-f]{6}$/i.test(i.brandColor || '') ? (i.brandColor as string) : '', accentColor: '', brandFont: '',
    logoUrl: i.logo ? KEYS.logo : '', screenshotUrl: i.site ? KEYS.site : '', presenterUrl: i.frame ? KEYS.frame : '', contactPhotoUrl: '',
    photoUrls: [], productUrls: [], serviceUrls: [], beforeUrl: '', afterUrl: '', qrUrl: i.qr ? KEYS.qr : '', isSample: false, custom: {},
  } as ThumbData
}

export function compileOutreach(i: OutreachDraw, measure = makeMeasure()): Compiled {
  void ensureTemplateFonts()
  const tpl = getTemplate(i.templateId)
  if (!tpl) throw new Error('That thumbnail style was not found.')
  const assetSizes: Record<string, { w: number; h: number }> = {}
  for (const [k, img] of [[KEYS.frame, i.frame], [KEYS.site, i.site], [KEYS.logo, i.logo], [KEYS.qr, i.qr]] as const) if (img) assetSizes[k] = sizeOf(img)
  return compileThumbnail(tpl, outreachData(i), { width: i.width, height: i.height, measure, assetSizes, noPlayButton: i.showPlay === false, headline: i.headline })
}

const assetsOf = (i: OutreachDraw): RenderAssets => ({ [KEYS.frame]: i.frame ?? undefined, [KEYS.site]: i.site ?? undefined, [KEYS.logo]: i.logo ?? undefined, [KEYS.qr]: i.qr ?? undefined })

/** Draws one picture straight onto the designer's canvas. progress 0..1 moves the play button and presenter for a GIF. */
export function drawOutreachTemplate(ctx: CanvasRenderingContext2D, i: OutreachDraw, progress = 0): Compiled {
  const c = compileOutreach(i)
  const project = progress > 0 ? animationFrames(c, 24, {})[Math.min(23, Math.round(progress * 23))] : c.project
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  renderProject(ctx, project, assetsOf(i))
  return c
}

/** Every GIF frame: the video frame at each moment, with the template's own motion on top. Frame 0 equals the still. */
export function outreachGifFrames(i: Omit<OutreachDraw, 'frame'>, frames: DrawableImage[], make: (w: number, h: number) => { ctx: CanvasRenderingContext2D; read: () => Uint8ClampedArray }): Uint8ClampedArray[] {
  const base = compileOutreach({ ...i, frame: frames[0] })
  const motion = animationFrames(base, frames.length, {})
  const { ctx, read } = make(i.width, i.height)
  return motion.map((p, n) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    renderProject(ctx, p, { ...assetsOf(i as OutreachDraw), [KEYS.frame]: frames[n] })
    return new Uint8ClampedArray(read())
  })
}
