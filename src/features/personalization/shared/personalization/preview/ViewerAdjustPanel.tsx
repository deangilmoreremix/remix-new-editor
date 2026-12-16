'use client'

import React, { useState } from 'react'
import {
  PICTURE_CONTROLS, PICTURE_PRESETS, activePictureCount, buildFilter, matchingPreset, normalizePicture,
} from '../../../../../lib/playback/viewAdjust.js'
import { ZOOM_STEPS, VIEW_DEFAULTS, isViewDefault, nextZoomStep, normalizeView } from '../../../../../lib/playback/viewAdjust.js'
import { DEFAULT_COVER, coverRect, type ViewerCaptionOverride, type ViewerCover } from './viewerOverride'

export type ViewState = { zoom: number; panX: number; panY: number; rotate: number; flipH: boolean; flipV: boolean; fit: string }

type Picture = Record<string, number>
const NEON = '#d9ff00'
const box: React.CSSProperties = { flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '6px 10px', background: 'rgba(5,5,5,0.9)', borderTop: '1px solid rgba(161,161,170,0.15)', color: '#d4d4d8', fontSize: 11 }
const pill = (on = false): React.CSSProperties => ({ height: 28, padding: '0 10px', borderRadius: 8, fontSize: 11, cursor: 'pointer', background: 'transparent', color: on ? NEON : '#e4e4e7', border: `1px solid ${on ? NEON : 'rgba(161,161,170,0.35)'}` })

export interface ViewerAdjustProps {
  picture: Picture
  onPicture: (next: Picture) => void
  cover?: ViewerCover
  onCover?: (next: ViewerCover) => void
  captions: ViewerCaptionOverride
  onCaptions: (next: ViewerCaptionOverride) => void
  /** Whether the project draws captions of its own, and whether they use the pixel-laid-out studio style. */
  hasCaptions: boolean
  studioCaptions: boolean
  /** Hold-to-compare state, owned by the player. */
  onCompare: (on: boolean) => void
  /** Zoom & View (optional: absent = no Zoom & View button). */
  /** Capture complete composition (optional: absent = no Capture button). */
  capture?: { busy: boolean; message: string; onDownload: () => void; onCopy: () => void; canCopy: boolean; gif?: { busy: boolean; message: string; onMake: () => void; onCancel: () => void } }
  /** Remember my choices (off by default) and Include my changes in the download (off by default). */
  options?: { remember: boolean; onRemember: () => void; include: boolean; onInclude: () => void; anyChange: boolean }
  /** Document Picture-in-Picture (absent where the browser has none). */
  pip?: { on: boolean; note: string; onToggle: () => void }
  miniOn?: boolean
  onMini?: (on: boolean) => void
  view?: ViewState
  onView?: (next: ViewState) => void
}

export function pictureOverrideCss(picture: Picture): string | undefined {
  const css = buildFilter(picture)
  return css === 'none' ? undefined : css
}

export function ViewerAdjustPanel(p: ViewerAdjustProps): React.JSX.Element {
  const [tab, setTab] = useState<'picture' | 'captions' | 'cover' | 'view' | 'capture' | null>(null)
  const count = activePictureCount(p.picture)
  const current = matchingPreset(p.picture)
  const cap = p.captions
  const setCap = (patch: ViewerCaptionOverride) => p.onCaptions({ ...cap, ...patch })
  return (
    <div data-testid="viewer-adjust" style={{ display: 'contents' }}>
      <div style={box}>
        <span style={{ opacity: 0.7 }}>Viewing only</span>
        {p.options ? (
          <>
            <button type="button" data-viewer-remember aria-pressed={p.options.remember} title="Keep these choices in this browser for next time" style={pill(p.options.remember)} onClick={p.options.onRemember}>Remember my choices</button>
            <button type="button" data-viewer-include aria-pressed={p.options.include} title="Off: your download is exactly the project's design. On: your picture, caption and cover changes are included in the file." style={pill(p.options.include)} onClick={p.options.onInclude}>Include in download</button>
          </>
        ) : null}
        <button data-help="improve picture" type="button" data-viewer-panel="picture" aria-pressed={tab === 'picture'} style={pill(tab === 'picture')} onClick={() => setTab(tab === 'picture' ? null : 'picture')}>
          Improve picture{count ? ` (${count})` : ''}
        </button>
        {p.capture ? (
          <button type="button" data-viewer-panel="capture" aria-pressed={tab === 'capture'} style={pill(tab === 'capture')} onClick={() => setTab(tab === 'capture' ? null : 'capture')}>
            Capture frame
          </button>
        ) : null}
        {p.pip ? (
          <button type="button" data-viewer-pip aria-pressed={p.pip.on} title="Float the player in its own always-on-top window" style={pill(p.pip.on)} onClick={p.pip.onToggle}>
            {p.pip.on ? 'Bring back' : 'Pop out'}
          </button>
        ) : null}
        {p.pip?.note ? <span data-pip-note role="status" style={{ opacity: 0.8 }}>{p.pip.note}</span> : null}
        {p.onMini ? (
          <button type="button" data-viewer-mini aria-pressed={!!p.miniOn} style={pill(!!p.miniOn)} onClick={() => p.onMini!(!p.miniOn)}>Mini player</button>
        ) : null}
        {p.view && p.onView ? (
          <button data-help="zoom and view" type="button" data-viewer-panel="view" aria-pressed={tab === 'view'} style={pill(tab === 'view')} onClick={() => setTab(tab === 'view' ? null : 'view')}>
            Zoom &amp; view{!isViewDefault(p.view) ? ' •' : ''}
          </button>
        ) : null}
        {p.onCover ? (
          <button data-help="cover old captions" type="button" data-viewer-panel="cover" aria-pressed={tab === 'cover'} style={pill(tab === 'cover' || !!p.cover?.on)} onClick={() => setTab(tab === 'cover' ? null : 'cover')}>
            Cover old captions{p.cover?.on ? ' •' : ''}
          </button>
        ) : null}
        {p.hasCaptions ? (
          <button type="button" data-viewer-panel="captions" aria-pressed={tab === 'captions'} style={pill(tab === 'captions')} onClick={() => setTab(tab === 'captions' ? null : 'captions')}>
            Caption controls
          </button>
        ) : null}
      </div>
      {tab === 'picture' ? (
        <div style={box} data-testid="viewer-picture-panel">
          {Object.entries(PICTURE_PRESETS).map(([id, pr]) => (
            <button data-help-name={(pr as { label: string }).label} data-help-text="A one-click picture look. It changes how you see the video, not the video itself." key={id} type="button" data-picture-preset={id} aria-pressed={current === id} style={pill(current === id)} onClick={() => p.onPicture({ ...(pr as { values: Picture }).values })}>
              {(pr as { label: string }).label}
            </button>
          ))}
          <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
            {PICTURE_CONTROLS.map((c: { key: string; label: string; min: number; max: number; unit: string }) => (
              <label key={c.key} style={{ display: 'grid', gap: 2 }}>
                <span>{c.label} {p.picture[c.key]}{c.unit}</span>
                <input data-help-name={c.label} data-help-text={`Adjust ${c.label.toLowerCase()} of the picture you see. Reset picture puts everything back.`} type="range" data-picture-control={c.key} min={c.min} max={c.max} value={p.picture[c.key]} onChange={(e) => p.onPicture(normalizePicture({ ...p.picture, [c.key]: Number(e.target.value) }))} />
              </label>
            ))}
          </div>
          <button
            type="button" data-picture-compare style={pill()}
            onPointerDown={() => p.onCompare(true)} onPointerUp={() => p.onCompare(false)} onPointerLeave={() => p.onCompare(false)} onPointerCancel={() => p.onCompare(false)}
            onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); p.onCompare(true) } }}
            onKeyUp={() => p.onCompare(false)} onBlur={() => p.onCompare(false)}
          >
            Hold to compare
          </button>
          <button type="button" data-picture-reset style={pill()} disabled={count === 0} onClick={() => p.onPicture(normalizePicture({}))}>Reset picture</button>
        </div>
      ) : null}
      {tab === 'view' && p.view && p.onView ? (
        <div style={box} data-testid="viewer-view-panel">
          <button type="button" data-zoom-out style={pill()} aria-label="Zoom out" disabled={p.view.zoom <= 1} onClick={() => p.onView!(normalizeView({ ...p.view, zoom: nextZoomStep(p.view!.zoom, -1) }))}>−</button>
          <span data-zoom-readout style={{ minWidth: 44, textAlign: 'center' }}>{Math.round(p.view.zoom * 100)}%</span>
          <button type="button" data-zoom-in style={pill()} aria-label="Zoom in" onClick={() => p.onView!(normalizeView({ ...p.view, zoom: nextZoomStep(p.view!.zoom, 1) }))}>+</button>
          {ZOOM_STEPS.filter((z: number) => z > 1).map((z: number) => (
            <button data-help-name={`Zoom ${Math.round(z * 100)}%`} data-help-text="Zoom the preview to this level." key={z} type="button" data-zoom={z} aria-pressed={p.view!.zoom === z} style={pill(p.view!.zoom === z)} onClick={() => p.onView!(normalizeView({ ...p.view, zoom: z }))}>{Math.round(z * 100)}%</button>
          ))}
          <button type="button" data-view="rotate-cw" style={pill()} onClick={() => p.onView!(normalizeView({ ...p.view, rotate: p.view!.rotate + 90 }))}>Rotate</button>
          <button type="button" data-view="flip-h" aria-pressed={p.view.flipH} style={pill(p.view.flipH)} onClick={() => p.onView!(normalizeView({ ...p.view, flipH: !p.view!.flipH }))}>Flip</button>
          <button type="button" data-view="reset" style={pill()} disabled={isViewDefault(p.view)} onClick={() => p.onView!({ ...VIEW_DEFAULTS })}>Reset view</button>
          <span style={{ flexBasis: '100%', opacity: 0.7 }}>Drag the picture to move it while zoomed. This changes only how you see it, not the video or the download.</span>
        </div>
      ) : null}
      {tab === 'capture' && p.capture ? (
        <div style={box} data-testid="viewer-capture-panel">
          <button type="button" data-capture-composition="png" style={pill()} disabled={p.capture.busy} onClick={p.capture.onDownload}>
            {p.capture.busy ? 'Capturing…' : 'Capture complete frame (PNG)'}
          </button>
          <button type="button" data-capture-composition="copy" style={pill()} disabled={p.capture.busy || !p.capture.canCopy} onClick={p.capture.onCopy}>Copy complete frame</button>
          <span data-capture-status role="status" aria-live="polite" style={{ flexBasis: '100%' }}>{p.capture.message}</span>
          {p.capture.gif ? (
            <>
              <button type="button" data-gif-make style={pill()} disabled={p.capture.busy || p.capture.gif.busy} onClick={p.capture.gif.onMake}>{p.capture.gif.busy ? 'Making GIF…' : 'Make GIF (2 s from here)'}</button>
              {p.capture.gif.busy ? <button type="button" data-gif-cancel style={pill()} onClick={p.capture.gif.onCancel}>Cancel GIF</button> : null}
              <span data-gif-status role="status" aria-live="polite" style={{ flexBasis: '100%' }}>{p.capture.gif.message}</span>
            </>
          ) : null}
          <span style={{ flexBasis: '100%', opacity: 0.7 }}>This is the finished frame as it will be downloaded: your video with the text, logo and captions on it. Viewing adjustments are not included.</span>
        </div>
      ) : null}
      {tab === 'cover' && p.onCover ? (
            <div data-testid="viewer-cover-panel" style={box}>
              <button type="button" data-cover-toggle aria-pressed={!!p.cover?.on} style={pill(!!p.cover?.on)} onClick={() => p.onCover!({ ...DEFAULT_COVER, ...p.cover, on: !p.cover?.on })}>Cover old captions</button>
              {p.cover?.on ? (() => {
                const r = coverRect(p.cover)!
                const set = (patch: ViewerCover) => p.onCover!({ ...p.cover, ...patch, on: true })
                return (
                  <>
                    <button type="button" data-cover-mode="blur" aria-pressed={r.mode === 'blur'} style={pill(r.mode === 'blur')} onClick={() => set({ mode: 'blur' })}>Blur</button>
                    <button type="button" data-cover-mode="solid" aria-pressed={r.mode === 'solid'} style={pill(r.mode === 'solid')} onClick={() => set({ mode: 'solid' })}>Solid</button>
                    <button type="button" data-cover-move="up" style={pill()} onClick={() => set({ top: r.top - 0.04, height: r.height })}>Up</button>
                    <button type="button" data-cover-move="down" style={pill()} onClick={() => set({ top: r.top + 0.04, height: r.height })}>Down</button>
                    <button type="button" data-cover-size="taller" style={pill()} onClick={() => set({ top: r.top, height: r.height + 0.03 })}>Taller</button>
                    <button type="button" data-cover-size="shorter" style={pill()} onClick={() => set({ top: r.top, height: r.height - 0.03 })}>Shorter</button>
                  </>
                )
              })() : null}
              <span style={{ flexBasis: '100%', opacity: 0.7 }}>Hides captions that are part of the video picture. It covers them; it cannot erase them.</span>
            </div>
      ) : null}
      {tab === 'captions' ? (
        <div style={box} data-testid="viewer-captions-panel">
          <button type="button" data-cap-toggle aria-pressed={!cap.hidden} style={pill(!cap.hidden)} onClick={() => setCap({ hidden: !cap.hidden })}>
            {cap.hidden ? 'Captions hidden' : 'Captions shown'}
          </button>
          <label style={{ display: 'grid', gap: 2 }}>
            <span>Opacity {Math.round((cap.opacity ?? 1) * 100)}%</span>
            <input data-help-name="Caption opacity" data-help-text="How see-through the captions are." type="range" data-cap-control="opacity" min={20} max={100} value={Math.round((cap.opacity ?? 1) * 100)} onChange={(e) => setCap({ opacity: Number(e.target.value) / 100 })} />
          </label>
          <>
              <label style={{ display: 'grid', gap: 2 }}>
                <span>Size {Math.round((cap.sizeScale ?? 1) * 100)}%</span>
                <input data-help-name="Caption size" data-help-text="Make the captions bigger or smaller." type="range" data-cap-control="size" min={50} max={300} value={Math.round((cap.sizeScale ?? 1) * 100)} onChange={(e) => setCap({ sizeScale: Number(e.target.value) / 100 })} />
              </label>
              <label>Text <input data-help-name="Caption colour" data-help-text="The colour of the caption text." type="color" data-cap-control="color" value={cap.color ?? '#ffffff'} onChange={(e) => setCap({ color: e.target.value })} /></label>
              <button type="button" data-cap-box aria-pressed={!!cap.box} style={pill(!!cap.box)} onClick={() => setCap({ box: !cap.box, boxColor: cap.boxColor ?? '#000000', boxOpacity: cap.boxOpacity ?? 0.7 })}>Background</button>
              <button type="button" data-cap-contrast style={pill(cap.color === '#ffffff' && !!cap.box && (cap.boxOpacity ?? 0) >= 0.85)} onClick={() => setCap({ color: '#ffffff', box: true, boxColor: '#000000', boxOpacity: 0.9 })}>High contrast</button>
              {(['top', 'middle', 'bottom'] as const).map((pos) => (
                <button data-help-name={`Captions ${pos}`} data-help-text="Where the captions sit on the picture." key={pos} type="button" data-cap-position={pos} aria-pressed={cap.position === pos} style={pill(cap.position === pos)} onClick={() => setCap({ position: pos })}>{pos[0].toUpperCase() + pos.slice(1)}</button>
              ))}
          </>
          <button type="button" data-cap-reset style={pill()} onClick={() => p.onCaptions({})}>Reset captions</button>
          <span style={{ flexBasis: '100%', opacity: 0.7 }}>Captions that are part of the video picture itself cannot be changed.</span>
        </div>
      ) : null}
    </div>
  )
}
