'use client'

/**
 * The discovered-asset review grid, shared by Advanced Editing and the guided
 * (Simple mode) "Find your business" step, so both show every asset with the
 * same controls: select, remove / restore, change category, Edit with AI,
 * revert an edit, drag into a client-asset section, and (when `cutout` is
 * passed) on-device background removal with a before/after viewer.
 */

import { assetLabel, assetSourceLine } from './assetSource'
import { useEffect, useRef, useState, type CSSProperties, type DragEvent } from 'react'
import { ChevronDown, Loader2, MoreHorizontal, X } from 'lucide-react'
import type { AssignedSection, DiscoveredAsset, DiscoveredAssetCategory } from './types'
import { isImageEditSupported } from './image-editor/imageEditSupport'
import { C } from './guided/tokens'
import { BeforeAfterSlider, CHECKERBOARD } from './BeforeAfterSlider'
import type { AutoCutoutControls } from './backgroundRemoval/useAutoCutout'
import { AssetFilterBar } from './guided/AssetFilterBar'
import { NO_ASSET_FILTER, filterAssets, type AssetFilter } from './assetFilters'

const EDIT_WITH_AI = 'Edit with AI'
const REMOVE_BG = 'Remove BG'

/** What a tile / the viewer shows: the cutout by default, the original on request. */
export function discoveredAssetDisplayUrl(a: DiscoveredAsset): string {
  // "Original" only applies while a cutout exists; a later AI edit must show itself.
  return a.showOriginal && hasBgCutout(a) ? a.originalPreviewUrl || a.previewUrl : a.editedDataUrl || a.previewUrl
}

/** True once BG0 produced a transparent cutout for this asset. */
export function hasBgCutout(a: DiscoveredAsset): boolean {
  return Boolean(a.editedDataUrl) && a.editMetadata?.engine === 'bg0' && Boolean(a.hasTransparency)
}

function showsTransparency(a: DiscoveredAsset): boolean {
  return Boolean(a.hasTransparency) && !(a.showOriginal && hasBgCutout(a))
}

export const DISCOVERED_ASSET_CATEGORIES: readonly DiscoveredAssetCategory[] = [
  'person',
  'logo',
  'product',
  'service',
  'completed_work',
  'storefront',
  'office',
  'branded_vehicle',
  'team',
  'brand',
  'irrelevant',
]

/** The drag payload type a drop zone in this grid accepts. */
const DRAG_MIME = 'application/x-discovered-asset-id'

export function DiscoveredAssetThumb({
  asset,
  onToggle,
  onRemove,
  onCategoryChange,
  onEdit,
  onRevert,
  onRemoveFromSection,
  cutout,
  draggable = false,
  onDragStart,
  onDragEnd,
  onOpen,
}: {
  asset: DiscoveredAsset
  onToggle: () => void
  onRemove: () => void
  onCategoryChange: (cat: DiscoveredAssetCategory) => void
  onEdit?: () => void
  onRevert?: () => void
  onRemoveFromSection?: () => void
  /** On-device background removal; omitted where it is not offered. */
  cutout?: AutoCutoutControls
  draggable?: boolean
  onDragStart?: (e: DragEvent) => void
  onDragEnd?: (e: DragEvent) => void
  /** Clicking the card opens it full screen. */
  onOpen?: () => void
}) {
  const canEdit = Boolean(onEdit) && isImageEditSupported(asset)
  const bg = asset.bgRemoval
  const bgBusy = bg?.status === 'running' || bg?.status === 'queued'
  const cutDone = hasBgCutout(asset)
  const handleOpen = () => {
    if (onOpen) onOpen()
    else onToggle()
  }

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`View ${asset.category.replace(/_/g, ' ')} asset full screen`}
      onClick={handleOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          handleOpen()
        }
      }}
      draggable={draggable}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className="relative w-[82px] min-h-[86px] rounded-[9px] border overflow-hidden"
      style={{
        borderColor: asset.selected ? C.cyanBorder : asset.rejected ? 'rgba(239,68,68,.4)' : C.border,
        background: asset.rejected ? 'rgba(239,68,68,.08)' : showsTransparency(asset) ? CHECKERBOARD : 'linear-gradient(145deg, #3f3f46, #141414)',
        opacity: asset.rejected ? 0.5 : 1,
        cursor: draggable ? 'grab' : 'pointer',
      }}
    >
      {discoveredAssetDisplayUrl(asset) ? (
        // The image itself is not draggable: dragging it would start a native
        // image drag instead of the card's asset drag.
        <img
          src={discoveredAssetDisplayUrl(asset)}
          alt=""
          draggable={false}
          className={`absolute inset-0 w-full h-full ${showsTransparency(asset) ? 'object-contain' : 'object-cover'}`}
        />
      ) : null}
      {bgBusy && (
        <div
          className="pointer-events-none absolute inset-0 z-[15] flex flex-col items-center justify-center gap-1"
          style={{ background: 'rgba(0,0,0,.5)', color: '#fff', fontSize: 8, fontWeight: 800, textTransform: 'uppercase' }}
          role="status"
          aria-label={bg?.status === 'running' ? 'Removing background' : 'Waiting to remove background'}
        >
          {bg?.status === 'running' ? (
            <>
              <Loader2 size={14} className="animate-spin" />
              <span>{bg.progress ? `${Math.round(bg.progress * 100)}%` : 'Cutting out'}</span>
            </>
          ) : (
            <span>Queued</span>
          )}
        </div>
      )}
      {cutout && !asset.rejected && !bgBusy && (
        cutDone ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); cutout.toggleOriginal(asset.id) }}
            className="absolute bottom-[19px] left-1 right-1 z-20 truncate rounded-md py-0.5 text-center text-[7px] font-black uppercase leading-none"
            style={{ background: 'rgba(0,0,0,.75)', color: '#fff', border: '1px solid rgba(255,255,255,.35)' }}
            aria-label={asset.showOriginal ? 'Show cutout' : 'Show original'}
            title={asset.showOriginal ? 'Show the background-removed version' : 'Show the original image'}
          >
            {asset.showOriginal ? 'Cutout' : 'Original'}
          </button>
        ) : bg?.status === 'error' ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); cutout.retry(asset.id) }}
            className="absolute bottom-[19px] left-1 right-1 z-20 truncate rounded-md py-0.5 text-center text-[7px] font-black uppercase leading-none"
            style={{ background: 'rgba(239,68,68,.9)', color: '#fff' }}
            aria-label="Retry background removal"
            title={bg.message}
          >
            Retry BG
          </button>
        ) : bg?.status === 'skipped' ? (
          <div
            className="pointer-events-none absolute bottom-[19px] left-1 right-1 z-20 truncate rounded-md py-0.5 text-center text-[7px] font-black uppercase leading-none"
            style={{ background: 'rgba(0,0,0,.65)', color: '#d4d4d8' }}
            title={bg.message}
          >
            {bg.message || 'No change'}
          </div>
        ) : !asset.hasTransparency ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); cutout.requestRemoval([asset.id]) }}
            className="absolute bottom-[19px] left-1 right-1 z-20 truncate rounded-md py-0.5 text-center text-[7px] font-black uppercase leading-none"
            style={{ background: 'rgba(255,255,255,.9)', color: '#000000' }}
            aria-label="Remove background"
          >
            {REMOVE_BG}
          </button>
        ) : null
      )}
      {canEdit && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onEdit?.() }}
          className="absolute right-1 top-6 z-20 rounded-md px-1.5 py-1 text-[7px] font-black uppercase"
          style={{ background: 'rgba(0,0,0,.72)', border: `1px solid ${C.cyan}`, color: C.cyan }}
          aria-label="Edit discovered image"
        >
          {EDIT_WITH_AI}
        </button>
      )}
      {/* A BG0 cutout restores from the viewer / the Original toggle: a tile Revert would overlap Edit with AI. */}
      {asset.edited && onRevert && !cutDone && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRevert() }}
          className="absolute left-1 top-6 z-20 rounded-md px-1.5 py-1 text-[7px] font-black uppercase"
          style={{ background: 'rgba(255,255,255,.9)', color: '#000000' }}
          aria-label="Revert to original"
        >
          Revert
        </button>
      )}
      {(asset.videoReady || (asset.edited && !onRevert)) && !cutDone && (
        <div className="pointer-events-none absolute left-1 top-6 z-20 rounded-md px-1.5 py-1 text-[7px] font-black uppercase" style={{ background: 'rgba(34,197,94,.9)', color: '#fff' }}>
          {asset.videoReady ? 'Video Ready' : 'Edited'}
        </div>
      )}
      {asset.visionAnalysis && (
        <div
          className="absolute left-1 top-[42px] z-20 rounded-md px-1.5 py-1 text-[7px] font-black uppercase"
          style={{ background: 'rgba(196,230,0,.9)', color: '#fff' }}
          title={asset.visionAnalysis.summary}
        >
          Vision {Math.round(asset.visionAnalysis.confidence)}%
        </div>
      )}
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'linear-gradient(to top, rgba(0,0,0,.7), transparent 60%)' }} />
      {assetLabel(asset) && (
        <div
          data-testid="asset-related-name"
          className="pointer-events-none absolute bottom-1 left-1 right-1 z-10 truncate text-[9px] font-bold"
          style={{ color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,.8)' }}
          title={assetSourceLine(asset) || undefined}
        >
          {assetLabel(asset)}
        </div>
      )}
      {/* Select checkbox */}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggle() }}
        className="absolute top-1 left-1 z-10 rounded-full w-4 h-4 flex items-center justify-center"
        style={{
          border: `2px solid ${asset.selected ? C.cyan : 'rgba(255,255,255,.5)'}`,
          background: asset.selected ? C.cyan : 'transparent',
        }}
        aria-label={asset.selected ? 'Deselect' : 'Select'}
      >
        {asset.selected && <span style={{ fontSize: 8, color: '#000000', fontWeight: 900 }}>✓</span>}
      </button>
      {asset.autoAssigned && (
        <div
          className="absolute top-1 left-6 z-10 rounded-full px-1.5 py-0.5"
          style={{ background: 'rgba(16,185,129,.9)', color: 'white', fontSize: 7, fontWeight: 800, textTransform: 'uppercase', lineHeight: 1 }}
        >
          AUTO
        </div>
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onRemove() }}
        className="absolute top-1 right-1 z-10 rounded-full p-0.5"
        style={{ background: 'rgba(239,68,68,.85)' }}
        aria-label="Remove"
      >
        <X size={8} className="text-white" />
      </button>
      {asset.assignedSection && onRemoveFromSection && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemoveFromSection() }}
          className="absolute bottom-8 right-1 z-10 rounded-full p-0.5"
          style={{ background: 'rgba(255,255,255,.2)' }}
          aria-label="Remove from section"
          title="Remove from section"
        >
          <span style={{ fontSize: 7, color: 'white', fontWeight: 800 }}>✕</span>
        </button>
      )}
      <div
        className="absolute bottom-8 left-1 right-1 z-10 rounded px-1 py-0.5 text-center pointer-events-none"
        style={{ background: 'rgba(0,0,0,.6)', color: 'white', fontSize: 7, fontWeight: 700, textTransform: 'uppercase', lineHeight: 1 }}
      >
        {/* Browser-phase assets carry no sourceType. */}
        {(asset.sourceType || 'website').replace('_', ' ')}
      </div>
      <select
        value={asset.category}
        onChange={(e) => onCategoryChange(e.target.value as DiscoveredAssetCategory)}
        onClick={(e) => e.stopPropagation()}
        className="absolute bottom-1 left-1 right-1 z-10 text-[7px] font-bold rounded px-0.5 py-0.5 outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1 focus-visible:ring-offset-black"
        style={{ background: 'rgba(0,0,0,.6)', color: 'white', border: '1px solid rgba(255,255,255,.2)', fontSize: 7 }}
        aria-label="Change category"
      >
        {DISCOVERED_ASSET_CATEGORIES.map((c) => (
          <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>
        ))}
      </select>
    </div>
  )
}

/**
 * Full-screen viewer for the discovered assets: one asset at a time, with
 * previous / next arrows (and the arrow keys) to step through all of them.
 */
export function DiscoveredAssetLightbox({
  assets,
  index,
  onIndexChange,
  onClose,
  onToggle,
  onRemove,
  onEdit,
  onRevert,
  cutout,
  onSaveToAssets,
  onCrop,
  cropLabel,
}: {
  assets: DiscoveredAsset[]
  index: number
  onIndexChange: (index: number) => void
  onClose: () => void
  onToggle: (id: string) => void
  onRemove: (id: string) => void
  onEdit?: (asset: DiscoveredAsset) => void
  onRevert?: (id: string) => void
  cutout?: AutoCutoutControls
  /** Save this asset to the project's assets (imports it). */
  onSaveToAssets?: (id: string) => void | Promise<unknown>
  /** Crops this asset to the video's shape on the device (a saved edit; the original can be restored). */
  onCrop?: (id: string, signal?: AbortSignal) => void | Promise<unknown>
  /** Names the shape on the button, e.g. "Crop to 9:16". */
  cropLabel?: string
}) {
  const [compare, setCompare] = useState(false)
  const [cropping, setCropping] = useState<ReadonlySet<string>>(() => new Set())
  // The error belongs to the photo whose crop failed, so stepping to another photo does not show it there.
  const [cropError, setCropError] = useState<{ id: string; message: string } | null>(null)
  // One Save per asset: a second click while its import is pending would add the asset twice.
  const [saving, setSaving] = useState<ReadonlySet<string>>(() => new Set())
  const asset = assets[index]
  const count = assets.length
  // A crop still working when the viewer closes, or when another photo is on screen, is stopped and saves nothing.
  const cropAborts = useRef(new Map<string, AbortController>())
  useEffect(() => {
    const running = cropAborts.current
    // A copy of the entries, so removing one while walking them is never in question.
    for (const [id, ctl] of [...running]) if (id !== asset?.id) { ctl.abort(); running.delete(id) }
  }, [asset?.id])
  useEffect(() => {
    const running = cropAborts.current
    return () => { for (const ctl of running.values()) ctl.abort(); running.clear() }
  }, [])
  const go = (delta: number) => onIndexChange((index + delta + count) % count)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // The Before / After range needs the arrow keys itself.
      const onRange = (e.target as HTMLElement | null)?.tagName === 'INPUT'
      if (onRange && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) return
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1) }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose() }
    }
    // Capture phase, so Escape closes the viewer before it can close the modal.
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  })

  if (!asset) return null
  const src = discoveredAssetDisplayUrl(asset)
  const canEdit = Boolean(onEdit) && isImageEditSupported(asset)
  const cutDone = hasBgCutout(asset)
  const bgBusy = asset.bgRemoval?.status === 'running' || asset.bgRemoval?.status === 'queued'
  const showCompare = cutDone && compare && Boolean(asset.editedDataUrl)
  // An AI edit is not offered a crop: Restore Original would then drop the AI edit along with the crop.
  const canCrop = !asset.edited || asset.editMetadata?.operation === 'crop'
  const arrowStyle = {
    position: 'absolute' as const,
    top: '50%',
    transform: 'translateY(-50%)',
    width: 48,
    height: 48,
    borderRadius: 999,
    border: `1px solid ${C.borderStrong}`,
    background: 'rgba(0,0,0,.55)',
    color: 'white',
    fontSize: 22,
    cursor: 'pointer',
  }
  const actionStyle = {
    minHeight: 34,
    padding: '0 14px',
    borderRadius: 10,
    border: `1px solid ${C.borderStrong}`,
    background: C.panel,
    color: 'white',
    fontSize: 11,
    fontWeight: 800,
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Discovered asset viewer"
      onClick={onClose}
      style={{ position: 'fixed', inset: 0, zIndex: 200, background: 'rgba(4,6,9,.94)', display: 'flex', flexDirection: 'column' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '12px 16px', color: C.text }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, textTransform: 'capitalize' }}>{asset.category.replace(/_/g, ' ')}</span>
        <span style={{ fontSize: 11, color: C.muted }}>{index + 1} / {count}</span>
        <span style={{ flex: 1, minWidth: 0, fontSize: 10, color: C.muted2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {[assetLabel(asset), assetSourceLine(asset)].filter(Boolean).join(' · ') || asset.sourceUrl || asset.previewUrl}
        </span>
        <button type="button" onClick={onClose} aria-label="Close viewer" style={{ ...actionStyle, padding: '0 10px' }}>
          <X size={14} />
        </button>
      </div>

      <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 72px' }}>
        {showCompare ? (
          <BeforeAfterSlider
            beforeUrl={asset.originalPreviewUrl || asset.previewUrl}
            afterUrl={asset.editedDataUrl as string}
            alt={`${asset.category} asset ${index + 1}`}
          />
        ) : src ? (
          <img
            src={src}
            alt={`${asset.category} asset ${index + 1}`}
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: '100%',
              maxHeight: '100%',
              objectFit: 'contain',
              borderRadius: 8,
              background: showsTransparency(asset) ? CHECKERBOARD : undefined,
            }}
          />
        ) : null}
        {bgBusy && (
          <div
            role="status"
            style={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: 8, background: 'rgba(0,0,0,.75)', color: 'white', borderRadius: 999, padding: '6px 14px', fontSize: 11, fontWeight: 800 }}
          >
            <Loader2 size={14} className="animate-spin" />
            {asset.bgRemoval?.status === 'running'
              ? `Removing background${asset.bgRemoval.progress ? ` ${Math.round(asset.bgRemoval.progress * 100)}%` : '…'}`
              : 'Queued for background removal'}
          </div>
        )}
        {count > 1 && (
          <>
            <button type="button" aria-label="Previous asset" onClick={(e) => { e.stopPropagation(); go(-1) }} style={{ ...arrowStyle, left: 14 }}>‹</button>
            <button type="button" aria-label="Next asset" onClick={(e) => { e.stopPropagation(); go(1) }} style={{ ...arrowStyle, right: 14 }}>›</button>
          </>
        )}
      </div>

      {cropError && cropError.id === asset.id && <div role="alert" data-testid="viewer-crop-error" style={{ textAlign: 'center', color: '#fca5a5', fontSize: 12 }}>{cropError.message}</div>}
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ display: 'flex', justifyContent: 'center', gap: 8, padding: 16, flexWrap: 'wrap' }}
      >
        <button data-help={asset.selected ? 'deselect' : 'select'}
          type="button"
          onClick={() => onToggle(asset.id)}
          style={{ ...actionStyle, borderColor: asset.selected ? C.cyanBorder : C.borderStrong, color: asset.selected ? C.cyan : 'white' }}
        >
          {asset.selected ? 'Selected ✓' : 'Select'}
        </button>
        {canEdit && (
          <button type="button" onClick={() => { onClose(); onEdit?.(asset) }} style={{ ...actionStyle, background: 'transparent', color: C.cyan, borderColor: C.cyan }}>
            {EDIT_WITH_AI}
          </button>
        )}
        {cutout && !cutDone && !bgBusy && !asset.hasTransparency && (
          <button data-help={asset.bgRemoval?.status === 'error' ? 'retry background removal' : 'remove background'} type="button" onClick={() => cutout.requestRemoval([asset.id])} style={actionStyle}>
            {asset.bgRemoval?.status === 'error' ? 'Retry Background Removal' : 'Remove Background'}
          </button>
        )}
        {cutout && cutDone && (
          <>
            <button
              type="button"
              onClick={() => { setCompare(false); cutout.toggleOriginal(asset.id) }}
              style={actionStyle}
            >
              {asset.showOriginal ? 'Show Cutout' : 'Show Original'}
            </button>
            <button
              type="button"
              aria-pressed={compare}
              onClick={() => setCompare((v) => !v)}
              style={{ ...actionStyle, borderColor: compare ? C.cyanBorder : C.borderStrong, color: compare ? C.cyan : 'white' }}
            >
              Before / After
            </button>
            <a
              href={asset.editedDataUrl}
              download={`bg-removed-${asset.id}.png`}
              style={{ ...actionStyle, display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}
            >
              Download Transparent PNG
            </a>
            {onRevert && (
              <button type="button" onClick={() => { setCompare(false); onRevert(asset.id) }} style={actionStyle}>
                Restore Original
              </button>
            )}
          </>
        )}
        {onCrop && !asset.rejected && !bgBusy && !cutDone && canCrop && (
          <button
            type="button"
            data-testid="viewer-crop"
            disabled={cropping.has(asset.id)}
            onClick={() => {
              const id = asset.id
              setCropError(null)
              setCropping((prev) => new Set(prev).add(id))
              const ctl = new AbortController()
              cropAborts.current.set(id, ctl)
              void Promise.resolve(onCrop(id, ctl.signal))
                .catch((e: unknown) => {
                  // A crop that was stopped on purpose is not an error to show.
                  if (ctl.signal.aborted) return
                  setCropError({ id, message: e instanceof Error ? e.message : 'This image could not be cropped.' })
                })
                .finally(() => {
                  if (cropAborts.current.get(id) === ctl) cropAborts.current.delete(id)
                  setCropping((prev) => { const next = new Set(prev); next.delete(id); return next })
                })
            }}
            style={actionStyle}
          >
            {cropping.has(asset.id) ? 'Cropping…' : cropLabel ?? 'Crop to video shape'}
          </button>
        )}
        {onRevert && !cutDone && asset.edited && asset.editMetadata?.operation === 'crop' && (
          <button type="button" data-testid="viewer-restore-crop" onClick={() => onRevert(asset.id)} style={actionStyle}>
            Restore Original
          </button>
        )}
        {onSaveToAssets && (
          <button
            type="button"
            disabled={bgBusy || saving.has(asset.id)}
            onClick={() => {
              if (saving.has(asset.id)) return
              setSaving((prev) => new Set(prev).add(asset.id))
              // Hold the lock only while the import runs, so a failed save can be retried.
              void Promise.resolve(onSaveToAssets(asset.id)).catch(() => undefined).finally(() =>
                setSaving((prev) => {
                  const next = new Set(prev)
                  next.delete(asset.id)
                  return next
                }),
              )
              if (count <= 1) onClose()
            }}
            style={{ ...actionStyle, opacity: bgBusy || saving.has(asset.id) ? 0.5 : 1, cursor: bgBusy || saving.has(asset.id) ? 'not-allowed' : 'pointer' }}
          >
            Save to Assets
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            onRemove(asset.id)
            // The removed asset leaves the list; stay on the same position.
            if (count <= 1) onClose()
            else if (index >= count - 1) onIndexChange(index - 1)
          }}
          style={{ ...actionStyle, color: C.danger, borderColor: 'rgba(239,68,68,.45)' }}
        >
          Remove
        </button>
      </div>
    </div>
  )
}

/** The one-time "download the on-device model?" question, shared by the full bar and the simple one. */
function BackgroundConsentNotice({ cutout, barButton }: { cutout: AutoCutoutControls; barButton: CSSProperties }) {
  return (
    <div
      role="dialog"
      aria-label="Download background-removal model"
      style={{ border: `1px solid ${C.cyanBorder}`, background: C.cyanSoft, borderRadius: 10, padding: 10, fontSize: 11, color: C.text }}
    >
      <div style={{ fontWeight: 800, marginBottom: 4 }}>Remove backgrounds on this device?</div>
      <div style={{ color: C.muted, lineHeight: 1.5 }}>
        This downloads a one-time ~{cutout.modelMB} MB model (kept on your device afterwards). Your images are processed
        locally and are not uploaded. On mobile data this may use a lot of your plan.
      </div>
      <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
        <button type="button" onClick={cutout.grantConsent} style={{ ...barButton, background: 'transparent', color: C.cyan, borderColor: C.cyan }}>
          Download &amp; remove
        </button>
        <button type="button" onClick={cutout.declineConsent} style={barButton}>Not now</button>
      </div>
    </div>
  )
}

/**
 * Controls for on-device background removal above the grid: the auto switch,
 * progress, the first-use model-download notice and "Remove Background From
 * Selected". Everything else in the grid works the same with or without it.
 */
export function BackgroundRemovalBar({ assets, cutout }: { assets: DiscoveredAsset[]; cutout: AutoCutoutControls }) {
  const { stats } = cutout
  const selectedToCut = assets.filter(
    (a) => a.selected && !a.rejected && !a.hasTransparency && a.bgRemoval?.status !== 'running' && a.bgRemoval?.status !== 'queued',
  )
  const barButton = {
    minHeight: 26,
    padding: '0 10px',
    borderRadius: 8,
    border: `1px solid ${C.borderStrong}`,
    background: C.panel,
    color: 'white',
    fontSize: 10,
    fontWeight: 800,
    textTransform: 'uppercase' as const,
    cursor: 'pointer',
  }
  return (
    <div data-testid="background-removal-bar" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button data-help="auto-remove backgrounds"
          type="button"
          role="switch"
          aria-checked={cutout.autoEnabled}
          onClick={() => cutout.setAutoEnabled(!cutout.autoEnabled)}
          style={{ ...barButton, borderColor: cutout.autoEnabled ? C.cyanBorder : C.borderStrong, color: cutout.autoEnabled ? C.cyan : 'white' }}
        >
          Auto-remove backgrounds: {cutout.autoEnabled ? 'On' : 'Off'}
        </button>
        {stats.active && !cutout.needsConsent && (
          <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.cyan }}>
            <Loader2 size={12} className="animate-spin" />
            Removing backgrounds {Math.min(stats.finished, stats.total)}/{stats.total}…
          </span>
        )}
        {!stats.active && stats.total > 0 && stats.finished === stats.total && stats.failed === 0 && (
          <span style={{ fontSize: 11, color: C.green }}>Backgrounds removed — switch an image back to Original anytime.</span>
        )}
        {stats.failed > 0 && !stats.active && (
          <span style={{ fontSize: 11, color: C.danger }}>{stats.failed} could not be processed.</span>
        )}
        {stats.active && (
          <button type="button" onClick={cutout.cancelAll} style={barButton}>Cancel</button>
        )}
        {selectedToCut.length > 0 && (
          <button data-help="remove background from selected" type="button" onClick={() => cutout.requestRemoval(selectedToCut.map((a) => a.id))} style={barButton}>
            Remove Background From Selected ({selectedToCut.length})
          </button>
        )}
      </div>
      {cutout.halted && (
        <div role="alert" style={{ fontSize: 11, color: C.danger }}>
          The background-removal model could not be loaded. Check your connection, reload the page and try again.
        </div>
      )}
      {cutout.needsConsent && <BackgroundConsentNotice cutout={cutout} barButton={barButton} />}
    </div>
  )
}

/* ── Simple (guided) presentation ───────────────────────────────────────────────────────────────────────────
 * Same data, same handlers, calmer look: a larger photo with a selection ring, and every action behind one small
 * menu instead of five overlays. Advanced Editing keeps the dense tile above. */

const SIMPLE_GROUPS: ReadonlyArray<{ id: string; label: string; categories: readonly DiscoveredAssetCategory[] }> = [
  { id: 'logos', label: 'Logos', categories: ['logo'] },
  { id: 'people', label: 'People', categories: ['person', 'team'] },
  { id: 'products', label: 'Products & services', categories: ['product', 'service', 'completed_work'] },
  { id: 'places', label: 'Places', categories: ['storefront', 'office', 'branded_vehicle'] },
  // Promotional graphics, lifestyle pictures and background images are brand pictures, not logos: they used to be listed under Logos.
  { id: 'brand', label: 'Brand & promotions', categories: ['brand'] },
  { id: 'other', label: 'Other', categories: ['irrelevant'] },
]

const SECTION_LABEL: Record<string, string> = { person: 'Person', logo: 'Logo', products: 'Products', brand: 'Brand', firstFrame: 'First frame', lastFrame: 'Last frame', ctaGraphic: 'Call-to-action graphic' }

/**
 * What the dense tile showed as five separate badges, reduced to ONE pill on the calm tile (a failed cutout beats an
 * edit, which beats a section, which beats "Auto") and a detail line in the tile's menu with the rest: where it was
 * found, how sure the image check was, and why a cutout changed nothing.
 */
export function simpleTileFacts(asset: DiscoveredAsset, hasCutout: boolean): { pill?: { text: string; tone?: 'green' | 'dark'; retry?: boolean }; detail: string; title: string } {
  const bg = asset.bgRemoval
  const detail = [
    assetSourceLine(asset),
    asset.sourceType ? `from ${asset.sourceType.replace(/_/g, ' ').toLowerCase()}` : '',
    asset.visionAnalysis ? `image check ${Math.round(asset.visionAnalysis.confidence)}% sure${asset.visionAnalysis.summary ? `: ${asset.visionAnalysis.summary}` : ''}` : '',
    bg?.status === 'skipped' && bg.message ? `background removal: ${bg.message}` : '',
  ].filter(Boolean).join(' · ')
  let pill: { text: string; tone?: 'green' | 'dark'; retry?: boolean } | undefined
  if (hasCutout && bg?.status === 'error') pill = { text: 'Retry', retry: true }
  else if (asset.videoReady) pill = { text: 'Video ready', tone: 'green' }
  else if (asset.edited && !hasBgCutout(asset)) pill = { text: 'Edited', tone: 'green' }
  else if (asset.assignedSection) pill = { text: `In: ${SECTION_LABEL[asset.assignedSection] ?? asset.assignedSection}`, tone: 'dark' }
  else if (asset.autoAssigned) pill = { text: 'Auto', tone: 'green' }
  return { pill, detail, title: detail }
}

function SimpleAssetTile({
  asset, onToggle, onRemove, onCategoryChange, onEdit, onRevert, onRemoveFromSection, cutout, draggable, onDragStart, onDragEnd, onOpen,
}: {
  asset: DiscoveredAsset
  onToggle: () => void
  onRemove: () => void
  onCategoryChange: (cat: DiscoveredAssetCategory) => void
  onEdit?: () => void
  onRevert?: () => void
  onRemoveFromSection?: () => void
  cutout?: AutoCutoutControls
  draggable?: boolean
  onDragStart?: (e: DragEvent) => void
  onDragEnd?: (e: DragEvent) => void
  onOpen: () => void
}) {
  const [menu, setMenu] = useState(false)
  const canEdit = Boolean(onEdit) && isImageEditSupported(asset)
  const bg = asset.bgRemoval
  const bgBusy = bg?.status === 'running' || bg?.status === 'queued'
  const cutDone = hasBgCutout(asset)
  const url = discoveredAssetDisplayUrl(asset)
  const label = assetLabel(asset)
  const facts = simpleTileFacts(asset, Boolean(cutout))
  const item: CSSProperties = {
    display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 0, color: C.text,
    fontSize: 12, fontWeight: 600, padding: '8px 12px', cursor: 'pointer', borderRadius: 8,
  }
  const run = (fn?: () => void) => () => { setMenu(false); fn?.() }

  return (
    <div className="relative" style={{ aspectRatio: '1 / 1' }}>
      <div
        role="button"
        tabIndex={0}
        aria-label={`View ${asset.category.replace(/_/g, ' ')} asset full screen`}
        onClick={onOpen}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen() }
        }}
        draggable={draggable}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        style={{
          position: 'absolute', inset: 0, borderRadius: 14, overflow: 'hidden', cursor: draggable ? 'grab' : 'pointer',
          border: asset.selected ? `2px solid ${C.cyan}` : `1px solid ${C.border}`,
          boxShadow: asset.selected ? `0 0 0 3px ${C.cyanSoft}` : 'none',
          background: showsTransparency(asset) ? CHECKERBOARD : 'linear-gradient(145deg, #2b333d, #151a20)',
          opacity: asset.rejected ? 0.45 : 1,
        }}
      >
        {url ? (
          <img src={url} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: showsTransparency(asset) ? 'contain' : 'cover' }} />
        ) : null}
        {bgBusy && (
          <div
            role="status"
            aria-label={bg?.status === 'running' ? 'Removing background' : 'Waiting to remove background'}
            style={{ position: 'absolute', inset: 0, background: 'rgba(8,11,15,.55)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 4, color: '#fff', fontSize: 11, fontWeight: 700, pointerEvents: 'none' }}
          >
            {bg?.status === 'running' ? (<><Loader2 size={16} className="animate-spin" /><span>{bg.progress ? `${Math.round(bg.progress * 100)}%` : 'Removing background'}</span></>) : <span>Waiting…</span>}
          </div>
        )}
        {(label || cutDone) && (
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: '18px 8px 6px', background: 'linear-gradient(to top, rgba(0,0,0,.72), transparent)', color: '#fff', fontSize: 11, fontWeight: 600, pointerEvents: 'none', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={assetSourceLine(asset) || undefined} data-testid={label ? 'asset-related-name' : undefined}>
            {label || (asset.showOriginal ? 'Original' : 'Cutout')}
          </div>
        )}
      </div>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onToggle() }}
        aria-label={asset.selected ? 'Deselect' : 'Select'}
        aria-pressed={asset.selected}
        style={{
          position: 'absolute', top: 8, left: 8, width: 24, height: 24, borderRadius: 999, zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: `2px solid ${asset.selected ? C.cyan : 'rgba(255,255,255,.7)'}`, background: asset.selected ? C.cyan : 'rgba(8,11,15,.45)', cursor: 'pointer',
        }}
      >
        {asset.selected && <span style={{ fontSize: 12, color: '#041014', fontWeight: 900, lineHeight: 1 }}>✓</span>}
      </button>
      {facts.pill && (
        facts.pill.retry ? (
          <button
            type="button"
            data-testid="tile-pill"
            onClick={(e) => { e.stopPropagation(); cutout?.retry(asset.id) }}
            aria-label="Retry background removal"
            title={asset.bgRemoval?.message || 'Background removal failed. Try again.'}
            style={{ position: 'absolute', top: 10, left: 40, zIndex: 10, maxWidth: 'calc(100% - 80px)', padding: '2px 8px', borderRadius: 999, border: 0, cursor: 'pointer', background: 'rgba(239,91,103,.92)', color: '#fff', fontSize: 10, fontWeight: 800 }}
          >
            {facts.pill.text}
          </button>
        ) : (
          <span
            data-testid="tile-pill"
            title={facts.title}
            style={{ position: 'absolute', top: 10, left: 40, zIndex: 10, maxWidth: 'calc(100% - 80px)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: '2px 8px', borderRadius: 999, background: facts.pill.tone === 'green' ? 'rgba(16,185,129,.92)' : 'rgba(8,11,15,.72)', color: '#fff', fontSize: 10, fontWeight: 800, pointerEvents: 'none' }}
          >
            {facts.pill.text}
          </span>
        )
      )}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); setMenu((v) => !v) }}
        aria-label="More actions"
        aria-haspopup="menu"
        aria-expanded={menu}
        style={{ position: 'absolute', top: 8, right: 8, width: 28, height: 28, borderRadius: 999, zIndex: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', border: 0, background: 'rgba(8,11,15,.55)', color: '#fff', cursor: 'pointer' }}
      >
        <MoreHorizontal size={15} />
      </button>
      {menu && (
        <>
          <div aria-hidden onClick={() => setMenu(false)} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
          <div role="menu" style={{ position: 'absolute', top: 40, right: 6, zIndex: 40, minWidth: 190, padding: 6, borderRadius: 12, background: C.modal, border: `1px solid ${C.borderStrong}`, boxShadow: '0 14px 40px rgba(0,0,0,.55)' }}>
            {facts.detail && <div data-testid="tile-detail" style={{ padding: '4px 12px 8px', color: C.muted2, fontSize: 11, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{facts.detail}</div>}
            <button type="button" role="menuitem" style={item} onClick={run(onOpen)}>View full screen</button>
            {canEdit && <button type="button" role="menuitem" style={item} aria-label="Edit discovered image" onClick={run(onEdit)}>{EDIT_WITH_AI}</button>}
            {cutout && !asset.rejected && !bgBusy && (
              cutDone ? (
                <button type="button" role="menuitem" style={item} aria-label={asset.showOriginal ? 'Show cutout' : 'Show original'} onClick={run(() => cutout.toggleOriginal(asset.id))}>
                  {asset.showOriginal ? 'Show cutout' : 'Show original'}
                </button>
              ) : bg?.status === 'error' ? (
                <button type="button" role="menuitem" style={item} aria-label="Retry background removal" onClick={run(() => cutout.retry(asset.id))}>Retry background removal</button>
              ) : !asset.hasTransparency ? (
                <button type="button" role="menuitem" style={item} aria-label="Remove background" onClick={run(() => cutout.requestRemoval([asset.id]))}>Remove background</button>
              ) : null
            )}
            {asset.edited && onRevert && !cutDone && <button type="button" role="menuitem" style={item} aria-label="Revert to original" onClick={run(onRevert)}>Revert to original</button>}
            {asset.assignedSection && onRemoveFromSection && <button type="button" role="menuitem" style={item} aria-label="Remove from section" onClick={run(onRemoveFromSection)}>Remove from section</button>}
            <label style={{ display: 'block', padding: '6px 12px', color: C.muted, fontSize: 11 }}>
              Category
              <select
                value={asset.category}
                onChange={(e) => onCategoryChange(e.target.value as DiscoveredAssetCategory)}
                aria-label="Change category"
                style={{ display: 'block', width: '100%', marginTop: 4, background: C.field, color: C.text, border: `1px solid ${C.border}`, borderRadius: 8, padding: '5px 6px', fontSize: 12 }}
              >
                {DISCOVERED_ASSET_CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
            <button type="button" role="menuitem" style={{ ...item, color: C.danger }} aria-label="Remove" onClick={run(onRemove)}>Remove</button>
          </div>
        </>
      )}
    </div>
  )
}

/** One status line and one menu in place of the four-control bar. */
function SimpleBackgroundTools({ assets, cutout }: { assets: DiscoveredAsset[]; cutout: AutoCutoutControls }) {
  const [open, setOpen] = useState(false)
  const { stats } = cutout
  const selectedToCut = assets.filter(
    (a) => a.selected && !a.rejected && !a.hasTransparency && a.bgRemoval?.status !== 'running' && a.bgRemoval?.status !== 'queued',
  )
  const btn: CSSProperties = { minHeight: 32, padding: '0 12px', borderRadius: 10, border: `1px solid ${C.borderStrong}`, background: 'transparent', color: C.text, fontSize: 12, fontWeight: 700, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }
  const item: CSSProperties = { display: 'block', width: '100%', textAlign: 'left', background: 'transparent', border: 0, color: C.text, fontSize: 12, fontWeight: 600, padding: '8px 12px', cursor: 'pointer', borderRadius: 8 }
  const finished = !stats.active && stats.total > 0 && stats.finished === stats.total && stats.failed === 0
  return (
    <div data-testid="background-removal-bar" style={{ marginBottom: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <span role="status" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: stats.failed > 0 && !stats.active ? C.danger : finished ? C.green : C.muted }}>
          {stats.active && !cutout.needsConsent ? (<><Loader2 size={13} className="animate-spin" color={C.cyan} />Removing backgrounds {Math.min(stats.finished, stats.total)} of {stats.total}…</>)
            : finished ? 'Backgrounds removed. Switch any photo back to its original from its menu.'
            : stats.failed > 0 ? `${stats.failed} could not be processed.`
            : cutout.autoEnabled ? 'Backgrounds are removed automatically from people, logos and products.' : 'Automatic background removal is off.'}
        </span>
        <div style={{ position: 'relative' }}>
          <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={btn}>
            Background tools <ChevronDown size={14} />
          </button>
          {open && (
            <>
              <div aria-hidden onClick={() => setOpen(false)} style={{ position: 'fixed', inset: 0, zIndex: 30 }} />
              <div role="menu" style={{ position: 'absolute', right: 0, top: 38, zIndex: 40, minWidth: 250, padding: 6, borderRadius: 12, background: C.modal, border: `1px solid ${C.borderStrong}`, boxShadow: '0 14px 40px rgba(0,0,0,.55)' }}>
                <button type="button" role="menuitemcheckbox" aria-checked={cutout.autoEnabled} style={item} onClick={() => cutout.setAutoEnabled(!cutout.autoEnabled)}>
                  Auto-remove backgrounds: {cutout.autoEnabled ? 'On' : 'Off'}
                </button>
                {stats.active && <button type="button" role="menuitem" style={item} onClick={() => { setOpen(false); cutout.cancelAll() }}>Cancel removal</button>}
                {selectedToCut.length > 0 && (
                  <button type="button" role="menuitem" style={item} onClick={() => { setOpen(false); cutout.requestRemoval(selectedToCut.map((a) => a.id)) }}>
                    Remove background from selected ({selectedToCut.length})
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {cutout.halted && <div role="alert" style={{ fontSize: 12, color: C.danger }}>The background-removal model could not be loaded. Check your connection, reload the page and try again.</div>}
      {cutout.needsConsent && <BackgroundConsentNotice cutout={cutout} barButton={{ ...btn, textTransform: 'none' }} />}
    </div>
  )
}

export interface DiscoveredAssetDropZone {
  section: AssignedSection
  label: string
}

export function DiscoveredAssetGrid({
  assets,
  onToggle,
  onRemove,
  onCategoryChange,
  onEdit,
  onRevert,
  onRemoveFromSection,
  onRestoreAll,
  onDragStart,
  onDragEnd,
  dropZones,
  onDropToSection,
  cutout: cutoutProp,
  onSaveToAssets,
  onCrop,
  cropLabel,
  pageSize,
  variant = 'default',
  filterable = false,
}: {
  assets: DiscoveredAsset[]
  onToggle: (id: string) => void
  onRemove: (id: string) => void
  onCategoryChange: (id: string, category: DiscoveredAssetCategory) => void
  /** Omitted when AI editing is not available (anonymous sessions). */
  onEdit?: (asset: DiscoveredAsset) => void
  onRevert?: (id: string) => void
  onRemoveFromSection?: (id: string) => void
  onRestoreAll?: () => void
  /** A caller with its own drop targets (Advanced Editing) supplies its drag handlers. */
  onDragStart?: (asset: DiscoveredAsset, e: DragEvent) => void
  onDragEnd?: (e: DragEvent) => void
  /** Drop targets rendered under the grid; used where the page has none of its own. */
  dropZones?: DiscoveredAssetDropZone[]
  /** On-device background removal (auto queue + manual controls). Omitted = feature off. */
  cutout?: AutoCutoutControls
  /** Save one asset to the project's assets from the viewer. */
  onSaveToAssets?: (id: string) => void | Promise<unknown>
  /** Crop one asset to the video's shape from the viewer. Omitted = not offered. */
  onCrop?: (id: string, signal?: AbortSignal) => void | Promise<unknown>
  cropLabel?: string
  onDropToSection?: (id: string, section: AssignedSection) => void
  /** Show at most this many per category, with "Show more" (omitted: show all). */
  pageSize?: number
  /** 'simple' is the guided card's calmer presentation; 'default' (Advanced Editing) is unchanged. */
  variant?: 'default' | 'simple'
  /** Advanced Mode: show the filter bar (kind, quality, shape, size, recommended, see-through) above the pictures. Off by default, so no other mount changes. */
  filterable?: boolean
}) {
  const simple = variant === 'simple'
  const [shownPerCategory, setShownPerCategory] = useState<Record<string, number>>({})
  const [dragOverZone, setDragOverZone] = useState<AssignedSection | null>(null)
  const [dragging, setDragging] = useState(false)
  // Browsers that cannot run background removal at all get the grid exactly as before.
  const cutout = cutoutProp && cutoutProp.supported !== false ? cutoutProp : undefined
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const hasZones = Boolean(dropZones && dropZones.length > 0 && onDropToSection)
  const removedCount = assets.filter((a) => a.rejected).length
  // The viewer steps through the assets in the order the grid shows them.
  const orderedCategories: readonly DiscoveredAssetCategory[] = simple ? SIMPLE_GROUPS.flatMap((g) => g.categories) : DISCOVERED_ASSET_CATEGORIES
  const [filter, setFilter] = useState<AssetFilter>(NO_ASSET_FILTER)
  // The filter only hides pictures from the list; the bulk actions and the removed count still see every picture.
  const listed = filterable && !simple ? filterAssets(assets, filter) : assets
  const visible = orderedCategories.flatMap((cat) => listed.filter((a) => a.category === cat && !a.rejected))

  const startDrag = (asset: DiscoveredAsset, e: DragEvent) => {
    // The grid's own zones read the asset id; a caller's handler adds its payload.
    e.dataTransfer.setData(DRAG_MIME, asset.id)
    e.dataTransfer.effectAllowed = 'move'
    setDragging(true)
    onDragStart?.(asset, e)
  }
  const endDrag = (e: DragEvent) => {
    setDragOverZone(null)
    setDragging(false)
    onDragEnd?.(e)
  }

  const tile = (asset: DiscoveredAsset) =>
    simple ? (
      <SimpleAssetTile
        key={asset.id}
        asset={asset}
        onToggle={() => onToggle(asset.id)}
        onRemove={() => onRemove(asset.id)}
        onCategoryChange={(newCat) => onCategoryChange(asset.id, newCat)}
        onEdit={onEdit ? () => onEdit(asset) : undefined}
        onRevert={onRevert ? () => onRevert(asset.id) : undefined}
        onRemoveFromSection={onRemoveFromSection ? () => onRemoveFromSection(asset.id) : undefined}
        cutout={cutout}
        draggable={Boolean(onDragStart) || hasZones}
        onDragStart={(e) => startDrag(asset, e)}
        onDragEnd={endDrag}
        onOpen={() => setViewerIndex(visible.findIndex((a) => a.id === asset.id))}
      />
    ) : (
      <DiscoveredAssetThumb
        key={asset.id}
        asset={asset}
        onToggle={() => onToggle(asset.id)}
        onRemove={() => onRemove(asset.id)}
        onCategoryChange={(newCat) => onCategoryChange(asset.id, newCat)}
        onEdit={onEdit ? () => onEdit(asset) : undefined}
        onRevert={onRevert ? () => onRevert(asset.id) : undefined}
        onRemoveFromSection={onRemoveFromSection ? () => onRemoveFromSection(asset.id) : undefined}
        cutout={cutout}
        draggable={Boolean(onDragStart) || hasZones}
        onDragStart={(e) => startDrag(asset, e)}
        onDragEnd={endDrag}
        onOpen={() => setViewerIndex(visible.findIndex((a) => a.id === asset.id))}
      />
    )

  const showMore = (key: string, label: string, total: number) =>
    pageSize && total > (shownPerCategory[key] ?? pageSize) ? (
      <button
        type="button"
        data-testid={`discovered-show-more-${key}`}
        onClick={() => setShownPerCategory((prev) => ({ ...prev, [key]: (prev[key] ?? pageSize) + pageSize }))}
        style={{ marginTop: 8, color: C.cyan, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: 11, fontWeight: 700 }}
      >
        Show {Math.min(pageSize, total - (shownPerCategory[key] ?? pageSize))} more {label.toLowerCase()}
      </button>
    ) : null

  const dropProps = (zone: DiscoveredAssetDropZone) => ({
    'data-drop-section': zone.section,
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      e.dataTransfer.dropEffect = 'move'
      setDragOverZone(zone.section)
    },
    onDragLeave: () => setDragOverZone((current) => (current === zone.section ? null : current)),
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setDragOverZone(null)
      setDragging(false)
      const id = e.dataTransfer.getData(DRAG_MIME)
      if (id) onDropToSection!(id, zone.section)
    },
  })

  return (
    <div>
      {viewerIndex !== null && visible.length > 0 && (
        <DiscoveredAssetLightbox
          assets={visible}
          index={Math.min(viewerIndex, visible.length - 1)}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          onToggle={onToggle}
          onRemove={onRemove}
          onEdit={onEdit}
          onRevert={onRevert}
          cutout={cutout}
          onSaveToAssets={onSaveToAssets}
          onCrop={onCrop}
          cropLabel={cropLabel}
        />
      )}
      {cutout && assets.length > 0 && (simple ? <SimpleBackgroundTools assets={assets} cutout={cutout} /> : <BackgroundRemovalBar assets={assets} cutout={cutout} />)}

      {filterable && !simple && <AssetFilterBar assets={assets} order={DISCOVERED_ASSET_CATEGORIES} value={filter} onChange={setFilter} shown={visible.length} />}

      {simple
        ? SIMPLE_GROUPS.map((group) => {
            const items = group.categories.flatMap((cat) => assets.filter((a) => a.category === cat && !a.rejected))
            if (items.length === 0) return null
            return (
              <section key={group.id} data-category={group.categories[0]} data-group={group.id} style={{ marginBottom: 20 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: C.text, marginBottom: 10 }}>
                  {group.label} <span style={{ color: C.muted2, fontWeight: 600 }}>· {items.length}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(112px, 1fr))', gap: 12 }}>
                  {(pageSize ? items.slice(0, shownPerCategory[group.id] ?? pageSize) : items).map(tile)}
                </div>
                {showMore(group.id, group.label, items.length)}
              </section>
            )
          })
        : DISCOVERED_ASSET_CATEGORIES.map((cat) => {
            const items = listed.filter((a) => a.category === cat && !a.rejected)
            if (items.length === 0) return null
            const catLabel = cat.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())
            return (
              <div key={cat} style={{ marginBottom: 16 }} data-category={cat}>
                <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: C.muted, marginBottom: 8 }}>
                  {catLabel} ({items.length})
                </div>
                <div className="flex flex-wrap gap-2">
                  {(pageSize ? items.slice(0, shownPerCategory[cat] ?? pageSize) : items).map(tile)}
                </div>
                {showMore(cat, catLabel, items.length)}
              </div>
            )
          })}

      {removedCount > 0 && onRestoreAll && (
        <div style={{ marginTop: 12, fontSize: simple ? 12 : 10, color: C.muted2 }}>
          {removedCount} removed —{' '}
          <button
            type="button"
            onClick={onRestoreAll}
            style={{ color: C.cyan, background: 'none', border: 'none', padding: 0, cursor: 'pointer', fontSize: simple ? 12 : 10 }}
          >
            Restore all removed
          </button>
        </div>
      )}

      {hasZones && simple && (
        <div data-testid="drop-chips" style={{ marginTop: 14, display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ color: C.muted2, fontSize: 12 }}>{dragging ? 'Drop on a section:' : 'Drag a photo onto a section to add it:'}</span>
          {dropZones!.map((zone) => {
            const over = dragOverZone === zone.section
            return (
              <span
                key={zone.section}
                {...dropProps(zone)}
                style={{
                  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', borderRadius: 999, fontSize: 12, fontWeight: 700,
                  padding: dragging ? '14px 18px' : '4px 11px', minWidth: dragging ? 96 : 0,
                  border: `1px ${dragging ? 'dashed' : 'solid'} ${over ? C.cyan : dragging ? C.cyanBorder : C.border}`,
                  background: over ? C.cyanSoft : 'transparent', color: over || dragging ? C.cyan : C.muted, transition: 'padding .12s ease',
                }}
              >
                {zone.label}
              </span>
            )
          })}
        </div>
      )}

      {hasZones && !simple && (
        <div style={{ marginTop: 14 }}>
          <div style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', color: C.muted, marginBottom: 8 }}>
            Drag an asset onto a section to add it
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4" style={{ gap: 8 }}>
            {dropZones!.map((zone) => (
              <div
                key={zone.section}
                {...dropProps(zone)}
                style={{
                  minHeight: 54,
                  borderRadius: 10,
                  border: `1px dashed ${dragOverZone === zone.section ? C.cyan : C.borderStrong}`,
                  background: dragOverZone === zone.section ? C.cyanSoft : 'transparent',
                  color: dragOverZone === zone.section ? C.cyan : C.muted,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 11,
                  fontWeight: 700,
                }}
              >
                {zone.label}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
