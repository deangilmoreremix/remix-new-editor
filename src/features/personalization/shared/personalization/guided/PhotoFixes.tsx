'use client'

import { useRef, useState } from 'react'
import { applyPhotoFix, PhotoFixError, type PhotoFix, type PhotoFormat } from '../preview/photoFixesCanvas'
import { blobToFile, fileToFileList } from '../preview/imageUpscale'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { ObjectCutout } from './ObjectCutout'
import { C, hintStyle, secondaryButtonStyle } from './tokens'

const small = { ...secondaryButtonStyle, minHeight: 26, fontSize: 10, padding: '0 8px' } as const

export interface PhotoFixTarget { assetId: string; name: string; url: string; isLogo: boolean }

/** The fixes this picture can be offered, given what is known about it and about the business. Pure, so it is easy to test. */
export function offeredFixes(opts: { isLogo: boolean; isSvg: boolean; hasBrandColor: boolean; hasAccentColor?: boolean; hasMainLogo: boolean; isThisTheMainLogo: boolean; otherPictures?: number }): Array<{ id: string; label: string }> {
  if (opts.isSvg) return []
  const out: Array<{ id: string; label: string }> = [{ id: 'color', label: 'Fix colours' }]
  if (!opts.isLogo) out.push({ id: 'cutout', label: 'Cut out an object' }, { id: 'outline', label: 'Outline' })
  if (!opts.isLogo && opts.hasBrandColor) out.push({ id: 'brand-bg', label: 'On brand colour' })
  // A gradient needs two colours; "another picture" needs another picture to choose from. Both only make sense for a cutout, which the touch-up explains if it is not one.
  if (!opts.isLogo && opts.hasBrandColor && opts.hasAccentColor) out.push({ id: 'brand-gradient', label: 'On brand gradient' })
  if (!opts.isLogo && (opts.otherPictures ?? 0) > 0) out.push({ id: 'picture-bg', label: 'On another picture' })
  if (!opts.isLogo && opts.hasMainLogo && !opts.isThisTheMainLogo) out.push({ id: 'logo-mark', label: 'Add logo mark' })
  out.push({ id: 'png', label: 'Save as PNG' }, { id: 'jpeg', label: 'Save as JPG' }, { id: 'webp', label: 'Save as WebP' })
  return out
}

/**
 * Free, on-device touch-ups for one picture: fix colours, outline a cutout, put a cutout on the brand colour, add the business logo as a small mark, or save
 * the picture as PNG, JPG or WebP. Each one ADDS a new picture next to the original (the original is kept), exactly like "Sharpen 2x". Nothing is
 * uploaded and no AI credits are used.
 */
export function PhotoFixes({ target, brandColor, accentColor, others = [], mainLogoUrl, mainLogoId, onNote }: {
  target: PhotoFixTarget
  brandColor?: string
  accentColor?: string
  /** The other pictures in the library, offered as backdrops. */
  others?: Array<{ id: string; name: string; url: string }>
  mainLogoUrl?: string
  mainLogoId?: string
  onNote: (text: string) => void
}): React.JSX.Element | null {
  const ctx = useDemoPersonalize()
  const [busy, setBusy] = useState<string | null>(null)
  const [pickingPicture, setPickingPicture] = useState(false)
  const [cutting, setCutting] = useState(false)
  // Same guard as the logo trace and sharpen: a result for a client the person has since left is dropped.
  const epochKey = `${ctx.clientForm?.id ?? ''}|${ctx.source?.id ?? ''}`
  const startedRef = useRef(epochKey)
  startedRef.current = epochKey

  const fixes = offeredFixes({
    isLogo: target.isLogo,
    isSvg: target.url.startsWith('data:image/svg') || /\.svg(\?|$)/i.test(target.url),
    hasBrandColor: !!brandColor,
    hasAccentColor: !!accentColor,
    otherPictures: others.length,
    hasMainLogo: !!mainLogoUrl,
    isThisTheMainLogo: mainLogoId === target.assetId,
  })
  if (fixes.length === 0) return null

  const planOf = (id: string, extra?: { pictureUrl?: string }): PhotoFix | null => {
    switch (id) {
      case 'brand-gradient': return brandColor && accentColor ? { kind: 'background', backdrop: { kind: 'gradient', from: brandColor, to: accentColor, angleDeg: 160 } } : null
      case 'picture-bg': return extra?.pictureUrl ? { kind: 'background', backdrop: { kind: 'image-url', url: extra.pictureUrl } } : null
      case 'color': return { kind: 'color' }
      case 'outline': return { kind: 'outline', color: '#ffffff' }
      case 'brand-bg': return brandColor ? { kind: 'background', backdrop: { kind: 'color', color: brandColor } } : null
      case 'logo-mark': return mainLogoUrl ? { kind: 'logo-mark', logoUrl: mainLogoUrl } : null
      case 'png': case 'jpeg': case 'webp': return { kind: 'convert', format: id as PhotoFormat }
      default: return null
    }
  }

  const addPicture = (blob: Blob, fileName: string) => {
    const file = blobToFile(blob, fileName)
    const list = fileToFileList(file)
    if (list) { if (target.isLogo) ctx.addLogoFiles(list); else ctx.addProductFiles(list) }
    else if (target.isLogo) ctx.addLogoUrl(URL.createObjectURL(blob))
    else ctx.addProductUrl(URL.createObjectURL(blob))
  }

  const run = async (id: string, extra?: { pictureUrl?: string }) => {
    const fix = planOf(id, extra)
    if (!fix || busy) return
    const startedIn = epochKey
    setBusy(id)
    try {
      const r = await applyPhotoFix(target.url, target.name, fix)
      if (startedRef.current !== startedIn) return
      addPicture(r.blob, r.fileName)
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
      {fixes.map((f) => f.id === 'cutout' ? (
        <button key={f.id} type="button" data-testid={`photo-fix-${f.id}-${target.assetId}`} disabled={busy !== null} aria-expanded={cutting} aria-label={`${f.label}: ${target.name}`} onClick={() => setCutting((v) => !v)} style={small}>{f.label}</button>
      ) : f.id === 'picture-bg' ? (
        <span key={f.id} style={{ display: 'inline-flex', gap: 4, alignItems: 'center' }}>
          <button type="button" data-testid={`photo-fix-${f.id}-${target.assetId}`} disabled={busy !== null} aria-expanded={pickingPicture} aria-label={`${f.label}: ${target.name}`} onClick={() => setPickingPicture((v) => !v)} style={small}>{busy === f.id ? 'Working…' : f.label}</button>
          {pickingPicture && (
            <select data-testid={`photo-fix-picture-choice-${target.assetId}`} aria-label={`Picture to put ${target.name} on`} defaultValue="" disabled={busy !== null}
              onChange={(e) => { const url = e.target.value; if (url) { setPickingPicture(false); void run('picture-bg', { pictureUrl: url }) } }}
              style={{ ...small, maxWidth: 160 }}>
              <option value="" disabled>Choose a picture…</option>
              {others.map((o) => <option key={o.id} value={o.url}>{o.name}</option>)}
            </select>
          )}
        </span>
      ) : (
        <button key={f.id} type="button" data-testid={`photo-fix-${f.id}-${target.assetId}`} disabled={busy !== null} aria-label={`${f.label}: ${target.name}`} onClick={() => void run(f.id)} style={small}>
          {busy === f.id ? 'Working…' : f.label}
        </button>
      ))}
      {cutting && <ObjectCutout url={target.url} name={target.name} sessionKey={epochKey} onAdd={addPicture} onNote={onNote} onClose={() => setCutting(false)} />}
    </div>
  )
}
