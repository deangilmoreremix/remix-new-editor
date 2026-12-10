import type { DiscoveredAsset } from './types'

const host = (u: string): string => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return '' } }

/** "Found on acme.example/products · Product schema" — where an asset came from, for the grid and viewer. */
export function assetSourceLine(a: Partial<Pick<DiscoveredAsset, 'sourcePage' | 'sourceUrl' | 'extractionMethod'>>): string {
  const page = a.sourcePage || ''
  let where = ''
  try {
    const u = new URL(page)
    where = `${u.hostname.replace(/^www\./, '')}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 80)
  } catch { where = host(a.sourceUrl || '') }
  const method = (a.extractionMethod || '').replace(/[_-]+/g, ' ').trim()
  return [where && `Found on ${where}`, method].filter(Boolean).join(' · ')
}

/** The product/service name the website gave this image, if any (never invented). */
export const assetLabel = (a: Partial<Pick<DiscoveredAsset, 'relatedName'>>): string => (a.relatedName ?? '').replace(/\s+/g, ' ').trim().slice(0, 60)
