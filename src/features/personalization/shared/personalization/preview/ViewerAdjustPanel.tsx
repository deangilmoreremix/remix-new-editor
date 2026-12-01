'use client'

import React, { useState } from 'react'
import {
  PICTURE_CONTROLS, PICTURE_PRESETS, activePictureCount, buildFilter, matchingPreset, normalizePicture,
} from '../../../../../lib/playback/viewAdjust.js'
import type { ViewerCaptionOverride } from './viewerOverride'

type Picture = Record<string, number>
const NEON = '#d9ff00'
const box: React.CSSProperties = { flexBasis: '100%', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', padding: '6px 10px', background: 'rgba(5,5,5,0.9)', borderTop: '1px solid rgba(161,161,170,0.15)', color: '#d4d4d8', fontSize: 11 }
const pill = (on = false): React.CSSProperties => ({ height: 28, padding: '0 10px', borderRadius: 8, fontSize: 11, cursor: 'pointer', background: 'transparent', color: on ? NEON : '#e4e4e7', border: `1px solid ${on ? NEON : 'rgba(161,161,170,0.35)'}` })

export interface ViewerAdjustProps {
  picture: Picture
  onPicture: (next: Picture) => void
  captions: ViewerCaptionOverride
  onCaptions: (next: ViewerCaptionOverride) => void
  /** Whether the project draws captions of its own, and whether they use the pixel-laid-out studio style. */
  hasCaptions: boolean
  studioCaptions: boolean
  /** Hold-to-compare state, owned by the player. */
  onCompare: (on: boolean) => void
}

export function pictureOverrideCss(picture: Picture): string | undefined {
  const css = buildFilter(picture)
  return css === 'none' ? undefined : css
}

export function ViewerAdjustPanel(p: ViewerAdjustProps): React.JSX.Element {
  const [tab, setTab] = useState<'picture' | 'captions' | null>(null)
  const count = activePictureCount(p.picture)
  const current = matchingPreset(p.picture)
  const cap = p.captions
  const setCap = (patch: ViewerCaptionOverride) => p.onCaptions({ ...cap, ...patch })
  return (
    <div data-testid="viewer-adjust" style={{ display: 'contents' }}>
      <div style={box}>
        <span style={{ opacity: 0.7 }}>Viewing only</span>
        <button type="button" data-viewer-panel="picture" aria-pressed={tab === 'picture'} style={pill(tab === 'picture')} onClick={() => setTab(tab === 'picture' ? null : 'picture')}>
          Improve picture{count ? ` (${count})` : ''}
        </button>
        {p.hasCaptions ? (
          <button type="button" data-viewer-panel="captions" aria-pressed={tab === 'captions'} style={pill(tab === 'captions')} onClick={() => setTab(tab === 'captions' ? null : 'captions')}>
            Caption controls
          </button>
        ) : null}
      </div>
      {tab === 'picture' ? (
        <div style={box} data-testid="viewer-picture-panel">
          {Object.entries(PICTURE_PRESETS).map(([id, pr]) => (
            <button key={id} type="button" data-picture-preset={id} aria-pressed={current === id} style={pill(current === id)} onClick={() => p.onPicture({ ...(pr as { values: Picture }).values })}>
              {(pr as { label: string }).label}
            </button>
          ))}
          <div style={{ flexBasis: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 8 }}>
            {PICTURE_CONTROLS.map((c: { key: string; label: string; min: number; max: number; unit: string }) => (
              <label key={c.key} style={{ display: 'grid', gap: 2 }}>
                <span>{c.label} {p.picture[c.key]}{c.unit}</span>
                <input type="range" data-picture-control={c.key} min={c.min} max={c.max} value={p.picture[c.key]} onChange={(e) => p.onPicture(normalizePicture({ ...p.picture, [c.key]: Number(e.target.value) }))} />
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
      {tab === 'captions' ? (
        <div style={box} data-testid="viewer-captions-panel">
          <button type="button" data-cap-toggle aria-pressed={!cap.hidden} style={pill(!cap.hidden)} onClick={() => setCap({ hidden: !cap.hidden })}>
            {cap.hidden ? 'Captions hidden' : 'Captions shown'}
          </button>
          <label style={{ display: 'grid', gap: 2 }}>
            <span>Opacity {Math.round((cap.opacity ?? 1) * 100)}%</span>
            <input type="range" data-cap-control="opacity" min={20} max={100} value={Math.round((cap.opacity ?? 1) * 100)} onChange={(e) => setCap({ opacity: Number(e.target.value) / 100 })} />
          </label>
          {p.studioCaptions ? (
            <span style={{ flexBasis: '100%', opacity: 0.75 }}>These captions use a designed style, so only show/hide and opacity can be changed here.</span>
          ) : (
            <>
              <label style={{ display: 'grid', gap: 2 }}>
                <span>Size {Math.round((cap.sizeScale ?? 1) * 100)}%</span>
                <input type="range" data-cap-control="size" min={50} max={300} value={Math.round((cap.sizeScale ?? 1) * 100)} onChange={(e) => setCap({ sizeScale: Number(e.target.value) / 100 })} />
              </label>
              <label>Text <input type="color" data-cap-control="color" value={cap.color ?? '#ffffff'} onChange={(e) => setCap({ color: e.target.value })} /></label>
              <button type="button" data-cap-box aria-pressed={!!cap.box} style={pill(!!cap.box)} onClick={() => setCap({ box: !cap.box, boxColor: cap.boxColor ?? '#000000', boxOpacity: cap.boxOpacity ?? 0.7 })}>Background</button>
              <button type="button" data-cap-contrast style={pill(cap.color === '#ffffff' && !!cap.box && (cap.boxOpacity ?? 0) >= 0.85)} onClick={() => setCap({ color: '#ffffff', box: true, boxColor: '#000000', boxOpacity: 0.9 })}>High contrast</button>
              {(['top', 'middle', 'bottom'] as const).map((pos) => (
                <button key={pos} type="button" data-cap-position={pos} aria-pressed={cap.position === pos} style={pill(cap.position === pos)} onClick={() => setCap({ position: pos })}>{pos[0].toUpperCase() + pos.slice(1)}</button>
              ))}
            </>
          )}
          <button type="button" data-cap-reset style={pill()} onClick={() => p.onCaptions({})}>Reset captions</button>
          <span style={{ flexBasis: '100%', opacity: 0.7 }}>Captions that are part of the video picture itself cannot be changed.</span>
        </div>
      ) : null}
    </div>
  )
}
