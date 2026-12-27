/**
 * Settings a studio hands to the modal when it opens ("Open the full editor with my details").
 *
 * normalizePreviewSettings drops every `blob:` URL, because a blob made in an earlier page load is
 * dead after a reload. A seed is different: it was made seconds ago in this same page, so the
 * visitor's own music, voice-over and photo are still alive and must carry over. The blob URLs are
 * swapped for placeholder https addresses, the settings go through the normal normalization (which
 * drops unknown or malformed fields), and the real URLs are put back where the placeholders survived.
 */
import { normalizePreviewSettings } from './presets'
import type { PersonalizationPreviewSettings } from '../types'

const PLACEHOLDER_BASE = 'https://seed.invalid/'

function swap(value: unknown, map: (s: string) => string | null): unknown {
  if (typeof value === 'string') return map(value) ?? value
  if (Array.isArray(value)) return value.map((v) => swap(v, map))
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, swap(v, map)]))
  }
  return value
}

export function normalizeSeededPreviewSettings(raw: unknown): PersonalizationPreviewSettings {
  const blobs: string[] = []
  // A fresh prefix that appears nowhere in the seed, so typed text such as "https://seed.invalid/0" can never be mistaken for a placeholder.
  const seen = JSON.stringify(raw) ?? ''
  let PLACEHOLDER: string
  do { PLACEHOLDER = `${PLACEHOLDER_BASE}${Math.random().toString(36).slice(2)}/` } while (seen.includes(PLACEHOLDER))
  const hidden = swap(raw, (s) => {
    if (!s.startsWith('blob:')) return null
    blobs.push(s)
    return `${PLACEHOLDER}${blobs.length - 1}`
  })
  const normalized = normalizePreviewSettings(hidden)
  if (!blobs.length) return normalized
  return swap(normalized, (s) => {
    if (!s.startsWith(PLACEHOLDER)) return null
    const index = Number(s.slice(PLACEHOLDER.length))
    return Number.isInteger(index) && index >= 0 && index < blobs.length ? blobs[index] : null
  }) as PersonalizationPreviewSettings
}

/** Every `blob:` URL inside a settings object, so the editor that receives a seed can take ownership of them. */
export function collectBlobUrls(value: unknown, into: string[] = []): string[] {
  if (typeof value === 'string') { if (value.startsWith('blob:')) into.push(value) }
  else if (Array.isArray(value)) value.forEach((v) => collectBlobUrls(v, into))
  else if (value && typeof value === 'object') Object.values(value as Record<string, unknown>).forEach((v) => collectBlobUrls(v, into))
  return into
}
