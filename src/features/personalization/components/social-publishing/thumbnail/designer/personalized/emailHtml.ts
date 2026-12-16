/**
 * The email and sharing snippets for a personalized video: a linked picture (never an embedded player), a plain-text link,
 * and alt text. Every value is escaped; every URL must be https (checked with the app's sanitizeUrl).
 */
// @ts-expect-error plain JS module
import { sanitizeUrl } from '../../../../../../../lib/security.js'

export const escapeAttr = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

/** An absolute https URL only. The shared sanitizer lets relative paths through; an email client cannot use those. */
export const absoluteHttps = (u: string): string | null => {
  const raw = String(u || '').trim()
  let parsed: URL
  try { parsed = new URL(raw) } catch { return null }
  if (parsed.protocol !== 'https:') return null
  return sanitizeUrl(raw, { allowedProtocols: ['https:'] }) as string | null
}
const httpUrl = absoluteHttps

export const thumbnailAlt = (name: string, business: string): string =>
  (name && business ? `Play your personalized video, made for ${name} at ${business}` : name ? `Play your personalized video, made for ${name}` : business ? `Play your personalized video, made for ${business}` : 'Play your personalized video').slice(0, 125)

export interface EmailSnippetInput { videoUrl: string; thumbnailUrl: string; fallbackUrl?: string; alt?: string; width?: number }
export interface EmailSnippet { html: string; text: string; alt: string }

/** Returns null when the video link or the picture URL is not an absolute https URL. */
export function buildEmailSnippet(i: EmailSnippetInput): EmailSnippet | null {
  const video = httpUrl(i.videoUrl)
  const img = httpUrl(i.thumbnailUrl)
  if (!video || !img) return null
  const alt = (i.alt || 'Your personalized video').slice(0, 125)
  const width = Math.max(120, Math.min(1200, Math.round(i.width ?? 600)))
  const html = `<a href="${escapeAttr(video)}" target="_blank" rel="noopener"><img src="${escapeAttr(img)}" alt="${escapeAttr(alt)}" width="${width}" style="display:block;width:100%;max-width:${width}px;height:auto;border:0;" /></a>`
  return { html, text: `${alt}: ${video}`, alt }
}
