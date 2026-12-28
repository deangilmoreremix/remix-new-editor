/**
 * Free stock (Pexels + Pixabay) picker for the personalization upload zones.
 * Reuses the Edit tab's stock popup in `stockOnly` mode; a pick becomes a normal URL or file add.
 */
import { useCallback, useState, type CSSProperties } from 'react'
import { StockMediaPopup, type StockItem, type StockKind } from '../../../../cinegen/components/edit/stock-media-popup'
import { OpenverseAudioPicker, type AudioImport } from './OpenverseAudioPicker'
import type { AssetProvenance } from './assetProvenance'

// The popup is styled with CineGen tokens that only exist once the Timeline editor has loaded; provide them here.
const POPUP_TOKENS = {
  '--bg-base': '#080b11',
  '--bg-raised': '#0c1118',
  '--bg-elevated': '#111823',
  '--bg-overlay': '#17202d',
  '--bg-input': '#0a0e15',
  '--text-primary': '#ffffff',
  '--text-secondary': 'rgba(255, 255, 255, 0.6)',
  '--text-tertiary': 'rgba(255, 255, 255, 0.4)',
  '--accent': '#d9ff00',
  '--accent-dim': 'rgba(217, 255, 0, 0.16)',
  '--success': '#34d399',
  '--border-subtle': 'rgba(255, 255, 255, 0.08)',
  '--border-medium': 'rgba(255, 255, 255, 0.1)',
  '--font-display': 'Inter, ui-sans-serif, system-ui, sans-serif',
  '--radius-md': '10px',
  '--radius-lg': '16px',
  display: 'contents',
} as CSSProperties

const toFileList = (file: File): FileList => {
  const dt = new DataTransfer()
  dt.items.add(file)
  return dt.files
}

/**
 * Pixabay forbids hotlinking, so its files are downloaded and added as a normal upload. Pixabay's file servers allow
 * cross-origin GETs, so the browser downloads directly (no size limit); our proxy is the fallback if that is blocked.
 */
// Pixabay videos can be tens of MB, so the direct download gets minutes; the proxy answers (or fails) within the function limit.
const DIRECT_TIMEOUT_MS = 3 * 60_000
const PROXY_TIMEOUT_MS = 45_000
// A Pexels photo is a few hundred KB: past this, give up on the file and add the link instead.
const PEXELS_PHOTO_TIMEOUT_MS = 30_000

const downloadAsFile = async (item: StockItem, kind: StockKind): Promise<File> => {
  const toBlob = async (res: Response) => {
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      throw new Error(body?.error?.message || `HTTP ${res.status}`)
    }
    return res.blob()
  }
  const tryFetch = async (url: string) => {
    let blob: Blob
    try {
      blob = await toBlob(await fetch(url, { signal: AbortSignal.timeout(DIRECT_TIMEOUT_MS) }))
    } catch {
      blob = await toBlob(await fetch(`/api/pixabay/download?url=${encodeURIComponent(url)}`, { signal: AbortSignal.timeout(PROXY_TIMEOUT_MS) }))
    }
    const wanted = kind === 'videos' ? 'video/' : 'image/'
    const type = blob.type.startsWith(wanted) ? blob.type : kind === 'videos' ? 'video/mp4' : 'image/jpeg'
    const ext = type.split('/')[1].replace(/\+.*/, '') || (kind === 'videos' ? 'mp4' : 'jpg')
    const base = (item.name || `${item.source}-${item.id}`).replace(/[^\w-]+/g, '-').slice(0, 60) || 'stock'
    return new File([blob], `${base}.${ext}`, { type })
  }
  try {
    return await tryFetch(item.src)
  } catch (err) {
    if (!item.fallbackSrc) throw err
    return tryFetch(item.fallbackSrc)
  }
}

export function StockMediaPicker({
  videos,
  disabled,
  onUrl,
  onFiles,
  style,
  onCredit,
  audio,
  onAudio,
}: {
  /** Also offer stock videos (when the zone accepts video). */
  videos: boolean
  disabled?: boolean
  onUrl: (url: string) => void
  onFiles: (files: FileList | null) => void
  style?: CSSProperties
  /** Openverse picks: the required credit line (null for CC0/public domain) and full provenance, to save with the asset. */
  onCredit?: (line: string | null, item: StockItem, provenance?: AssetProvenance) => void
  /** Offer Openverse audio (music, sound effects, ambient). The host stores the file and the provenance. */
  audio?: boolean
  onAudio?: (r: AudioImport) => void | Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [audioOpen, setAudioOpen] = useState(false)

  const handleAdd = useCallback(
    async (item: StockItem, kind: StockKind) => {
      if (item.source === 'openverse' && item.commercialOk === false) throw new Error('This image is licensed for non-commercial use only, so it cannot be used in business videos. Pick another result.')
      if (item.source === 'openverse') onCredit?.(item.creditLine ?? null, item, item.provenance ? { ...item.provenance, importedAt: new Date().toISOString() } : undefined)
      if (item.source === 'pixabay' || item.mustCopy) {
        try {
          onFiles(toFileList(await downloadAsFile(item, kind)))
        } catch (err) {
          // The copy failed, so nothing is added: the host must not keep this pick's provenance for the next image.
          if (item.source === 'openverse') onCredit?.(null, item, undefined)
          const why = err instanceof Error ? err.message : ''
          throw new Error(`${item.source === 'openverse' ? 'This image' : 'Pixabay'} can't be linked, and a copy couldn't be saved${why ? ` (${why})` : ''}. Try another result.`)
        }
      } else if (kind === 'images') {
        // Pexels allows linking, but a real file gets the right type and survives the link changing: fall back to the link.
        try {
          const res = await fetch(item.src, { signal: AbortSignal.timeout(PEXELS_PHOTO_TIMEOUT_MS) })
          if (!res.ok) throw new Error(`HTTP ${res.status}`)
          const blob = await res.blob()
          if (!blob.type.startsWith('image/')) throw new Error('Not an image')
          onFiles(toFileList(new File([blob], `${item.name.replace(/[^\w-]+/g, '-').slice(0, 60) || item.id}.${blob.type.split('/')[1].replace(/\+.*/, '')}`, { type: blob.type })))
        } catch {
          onUrl(item.src)
        }
      } else {
        onUrl(item.src) // Pexels videos are linked (large files; Pexels allows it)
      }
      setOpen(false)
    },
    [onFiles, onUrl, onCredit],
  )

  return (
    <>
      <button
        type="button"
        data-testid="pz-stock-open"
        data-help-name="Free stock"
        data-help-text="Search free Pexels, Pixabay and Openverse photos and Pexels and Pixabay videos."
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="w-full rounded-[10px] border text-[10px] font-extrabold uppercase tracking-wide disabled:opacity-50"
        style={{ minHeight: 34, marginTop: 8, borderColor: 'rgba(255,255,255,.22)', background: 'transparent', color: 'rgba(255,255,255,.8)', cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
      >
        ▦ Free stock · Pexels, Pixabay &amp; Openverse
      </button>
      {audio && onAudio && (
        <>
          <button
            type="button"
            data-testid="pz-audio-open"
            data-help-name="Free audio"
            data-help-text="Search openly licensed music, sound effects and ambient sound from Openverse (commercial use only)."
            disabled={disabled}
            onClick={() => setAudioOpen(true)}
            className="w-full rounded-[10px] border text-[10px] font-extrabold uppercase tracking-wide disabled:opacity-50"
            style={{ minHeight: 34, marginTop: 8, borderColor: 'rgba(255,255,255,.22)', background: 'transparent', color: 'rgba(255,255,255,.8)', cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
          >
            ♪ Free audio · Openverse
          </button>
          {audioOpen && (
            <div data-testid="pz-audio-dialog" onClick={(e) => { if (e.target === e.currentTarget) setAudioOpen(false) }} style={{ position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,.7)', display: 'grid', placeItems: 'center', padding: 16 }}>
              <OpenverseAudioPicker onClose={() => setAudioOpen(false)} onImport={onAudio} />
            </div>
          )}
        </>
      )}
      {open && (
        <div style={POPUP_TOKENS}>
          <StockMediaPopup stockOnly kinds={videos ? ['images', 'videos'] : ['images']} onClose={() => setOpen(false)} onAdd={handleAdd} />
        </div>
      )}
    </>
  )
}
