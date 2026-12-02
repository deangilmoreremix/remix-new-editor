/**
 * Free stock (Pexels + Pixabay) picker for the personalization upload zones.
 * Reuses the Edit tab's stock popup in `stockOnly` mode; a pick becomes a normal URL or file add.
 */
import { useCallback, useState, type CSSProperties } from 'react'
import { StockMediaPopup, type StockItem, type StockKind } from '../../../../cinegen/components/edit/stock-media-popup'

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

/** Pixabay forbids hotlinking, so its files are downloaded and added as a normal upload. */
const downloadAsFile = async (item: StockItem, kind: StockKind): Promise<File> => {
  const tryFetch = async (url: string) => {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const blob = await res.blob()
    const ext = kind === 'videos' ? 'mp4' : 'jpg'
    const type = blob.type || (kind === 'videos' ? 'video/mp4' : 'image/jpeg')
    const base = (item.name || `${item.source}-${item.id}`).replace(/[^\w.-]+/g, '-').slice(0, 60) || 'stock'
    return new File([blob], base.includes('.') ? base : `${base}.${ext}`, { type })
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
}: {
  /** Also offer stock videos (when the zone accepts video). */
  videos: boolean
  disabled?: boolean
  onUrl: (url: string) => void
  onFiles: (files: FileList | null) => void
  style?: CSSProperties
}) {
  const [open, setOpen] = useState(false)

  const handleAdd = useCallback(
    async (item: StockItem, kind: StockKind) => {
      if (item.source === 'pixabay' || item.mustCopy) {
        try {
          onFiles(toFileList(await downloadAsFile(item, kind)))
        } catch {
          throw new Error("Pixabay doesn't allow linking to its files and a copy couldn't be saved. Try another result.")
        }
      } else {
        onUrl(item.src)
      }
      setOpen(false)
    },
    [onFiles, onUrl],
  )

  return (
    <>
      <button
        type="button"
        data-testid="pz-stock-open"
        data-help-name="Free stock"
        data-help-text="Search free Pexels and Pixabay photos and videos."
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="w-full rounded-[10px] border text-[10px] font-extrabold uppercase tracking-wide disabled:opacity-50"
        style={{ minHeight: 34, marginTop: 8, borderColor: 'rgba(255,255,255,.22)', background: 'transparent', color: 'rgba(255,255,255,.8)', cursor: disabled ? 'not-allowed' : 'pointer', ...style }}
      >
        ▦ Free stock · Pexels &amp; Pixabay
      </button>
      {open && (
        <div style={POPUP_TOKENS}>
          <StockMediaPopup stockOnly kinds={videos ? ['images', 'videos'] : ['images']} onClose={() => setOpen(false)} onAdd={handleAdd} />
        </div>
      )}
    </>
  )
}
