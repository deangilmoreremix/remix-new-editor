'use client'

import { useRef, useState } from 'react'
import { applyPhotoFix, PhotoFixError, type PhotoFix, type PhotoFormat } from '../preview/photoFixesCanvas'
import { blobToFile, fileToFileList } from '../preview/imageUpscale'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, secondaryButtonStyle } from './tokens'

const small = { ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' } as const

export interface PhotoFixTarget { assetId: string; name: string; url: string; isLogo: boolean }

/** The fixes this picture can be offered, given what is known about it and about the business. Pure, so it is easy to test. */
export function offeredFixes(opts: { isLogo: boolean; isSvg: boolean; hasBrandColor: boolean; hasMainLogo: boolean; isThisTheMainLogo: boolean }): Array<{ id: string; label: string }> {
  if (opts.isSvg) return []
  const out: Array<{ id: string; label: string }> = [{ id: 'color', label: 'Fix colours' }]
  if (!opts.isLogo) out.push({ id: 'outline', label: 'Outline' })
  if (!opts.isLogo && opts.hasBrandColor) out.push({ id: 'brand-bg', label: 'On brand colour' })
  if (!opts.isLogo && opts.hasMainLogo && !opts.isThisTheMainLogo) out.push({ id: 'logo-mark', label: 'Add logo mark' })
  out.push({ id: 'png', label: 'Save as PNG' }, { id: 'jpeg', label: 'Save as JPG' }, { id: 'webp', label: 'Save as WebP' })
  return out
}

/**
 * Free, on-device touch-ups for one picture: fix colours, outline a cutout, put a cutout on the brand colour, add the business logo as a small mark, or save
 * the picture as PNG, JPG or WebP. Each one ADDS a new picture next to the original (the original is kept), exactly like "Sharpen 2x". Nothing is
 * uploaded and no AI credits are used.
 */
export function PhotoFixes({ target, brandColor, mainLogoUrl, mainLogoId, onNote }: {
  target: PhotoFixTarget
  brandColor?: string
  mainLogoUrl?: string
  mainLogoId?: string
  onNote: (text: string) => void
}): React.JSX.Element | null {
  const ctx = useDemoPersonalize()
  const [busy, setBusy] = useState<string | null>(null)
  // Same guard as the logo trace and sharpen: a result for a client the person has since left is dropped.
  const epochKey = `${ctx.clientForm?.id ?? ''}|${ctx.source?.id ?? ''}`
  const startedRef = useRef(epochKey)
  startedRef.current = epochKey

  const fixes = offeredFixes({
    isLogo: target.isLogo,
    isSvg: target.url.startsWith('data:image/svg') || /\.svg(\?|$)/i.test(target.url),
    hasBrandColor: !!brandColor,
    hasMainLogo: !!mainLogoUrl,
    isThisTheMainLogo: mainLogoId === target.assetId,
  })
  if (fixes.length === 0) return null

  const planOf = (id: string): PhotoFix | null => {
    switch (id) {
      case 'color': return { kind: 'color' }
      case 'outline': return { kind: 'outline', color: '#ffffff' }
      case 'brand-bg': return brandColor ? { kind: 'background', backdrop: { kind: 'color', color: brandColor } } : null
      case 'logo-mark': return mainLogoUrl ? { kind: 'logo-mark', logoUrl: mainLogoUrl } : null
      case 'png': case 'jpeg': case 'webp': return { kind: 'convert', format: id as PhotoFormat }
      default: return null
    }
  }

  const run = async (id: string) => {
    const fix = planOf(id)
    if (!fix || busy) return
    const startedIn = epochKey
    setBusy(id)
    try {
      const r = await applyPhotoFix(target.url, target.name, fix)
      if (startedRef.current !== startedIn) return
      const file = blobToFile(r.blob, r.fileName)
      const list = fileToFileList(file)
      if (list) { if (target.isLogo) ctx.addLogoFiles(list); else ctx.addProductFiles(list) }
      else if (target.isLogo) ctx.addLogoUrl(URL.createObjectURL(r.blob))
      else ctx.addProductUrl(URL.createObjectURL(r.blob))
      onNote(`${r.notes.join(' ')} Added "${r.fileName}" next to the original, which is still there.`)
    } catch (e) {
      if (startedRef.current === startedIn) onNote(e instanceof PhotoFixError ? e.message : 'That touch-up could not be made.')
    } finally {
      if (startedRef.current === startedIn) setBusy(null)
    }
  }

  return (
    <div data-testid={`photo-fixes-${target.assetId}`} style={{ flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', paddingLeft: 42 }}>
      <span style={{ ...hintStyle, margin: 0, color: C.muted }}>Touch up (free, on this device):</span>
      {fixes.map((f) => (
        <button key={f.id} type="button" data-testid={`photo-fix-${f.id}-${target.assetId}`} disabled={busy !== null} aria-label={`${f.label}: ${target.name}`} onClick={() => void run(f.id)} style={small}>
          {busy === f.id ? 'Working…' : f.label}
        </button>
      ))}
    </div>
  )
}
