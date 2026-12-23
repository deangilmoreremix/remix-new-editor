'use client'

import { useEffect, useState } from 'react'
import { PictureInPicture2, Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { registerLocalVideo } from '../preview/localVideoFiles'
import { MAX_VIDEO_LAYERS, defaultVideoLayer, isSafeVideoSrc, nextVideoLayerId, type VideoLayer } from '../preview/videoLayers'

const RATES = [0.25, 0.5, 1, 1.5, 2, 4]

/**
 * Add another video on top of the main one (picture-in-picture). Position, size, rotation, opacity, rounded corners, where in its own
 * clip it starts, speed, sound on/off, and when it appears are saved with the project (`settings.videoLayers`); the live preview and the
 * downloaded video draw the same thing. It is also an item on the stage: drag and resize it there like a shape.
 */
export function VideoLayersPanel({ selectedId: controlledId, onSelectedChange }: { selectedId?: string; onSelectedChange?: (id: string) => void } = {}): React.JSX.Element {
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const [open, setOpen] = useState(false)
  const [url, setUrl] = useState('')
  const [message, setMessage] = useState<string | null>(null)
  const [localId, setLocalId] = useState('')
  const selectedId = controlledId ?? localId
  const setSelectedId = (id: string) => { setLocalId(id); onSelectedChange?.(id) }
  const layers: VideoLayer[] = previewSettings.videoLayers ?? []
  const selected = layers.find((l) => l.id === selectedId) ?? null
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  const write = (next: VideoLayer[]) => updatePreviewComposition({ videoLayers: next.length ? next : undefined })
  useEffect(() => { if (controlledId && layers.some((c) => c.id === controlledId)) setOpen(true) }, [controlledId]) // eslint-disable-line react-hooks/exhaustive-deps
  const patch = (id: string, p: Partial<VideoLayer>) => write(layers.map((l) => {
    if (l.id !== id) return l
    if (!l.locked || p.locked === false) return { ...l, ...p }
    const { x: _x, y: _y, width: _w, rotation: _r, ...rest } = p
    return { ...l, ...rest }
  }))
  const seconds = (frames: number | undefined) => (frames === undefined ? '' : String(Math.round((frames / fps) * 100) / 100))
  const toFrames = (v: string) => Math.max(0, Math.round((Number(v) || 0) * fps))

  const add = () => {
    setMessage(null)
    if (layers.length >= MAX_VIDEO_LAYERS) return setMessage(`You can add up to ${MAX_VIDEO_LAYERS} video layers. Remove one first.`)
    if (!isSafeVideoSrc(url)) return setMessage('Enter a web address (https://...) or a link to a video file.')
    const id = nextVideoLayerId(layers)
    let name = 'Video layer'
    try { name = decodeURIComponent(new URL(url.trim(), 'https://x.invalid').pathname.split('/').pop() || name).slice(0, 40) } catch { /* keep default */ }
    write([...layers, defaultVideoLayer(id, name, url.trim())])
    setSelectedId(id)
    setUrl('')
  }

  /** Add a clip from the computer: a blob address that lives in this browser tab (nothing is uploaded). */
  const addFile = (file: File | undefined) => {
    setMessage(null)
    if (!file) return
    if (layers.length >= MAX_VIDEO_LAYERS) return setMessage(`You can add up to ${MAX_VIDEO_LAYERS} video layers. Remove one first.`)
    if (!file.type.startsWith('video/')) return setMessage('Choose a video file (for example .mp4 or .webm).')
    const id = nextVideoLayerId(layers)
    write([...layers, defaultVideoLayer(id, file.name.slice(0, 40) || 'Video layer', registerLocalVideo(file))])
    setSelectedId(id)
    setMessage('Added from your computer. It stays in this browser tab, so add it again after reloading the page.')
  }

  const slider = (id: string, label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void) => (
    <div>
      <label style={labelStyle} htmlFor={id}>{label}</label>
      <input id={id} data-testid={id} type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
    </div>
  )

  return (
    <div data-testid="video-layers-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <PictureInPicture2 size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="video-layers-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Extra video (picture-in-picture) {layers.length ? `· ${layers.length}` : ''}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ ...hintStyle, margin: 0 }}>Put a second video on top of your main one, for example a presenter in a corner. It is muted by default. Use a link to a video file that allows other sites to use it.</p>
          <div style={{ display: 'flex', gap: 6 }}>
            <input data-testid="video-layer-url" aria-label="Link to the extra video" placeholder="https://.../clip.mp4" value={url} onChange={(e) => setUrl(e.target.value)} style={{ ...inputStyle, flex: 1 }} />
            <button type="button" data-testid="video-layer-add" onClick={add} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11, padding: '0 10px' }}>Add</button>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <label htmlFor="video-layer-file" style={{ ...labelStyle, margin: 0, fontSize: 11 }}>or choose a file</label>
            <input id="video-layer-file" data-testid="video-layer-file" type="file" accept="video/*" onChange={(e) => { addFile(e.target.files?.[0]); e.target.value = '' }} style={{ ...inputStyle, flex: 1, fontSize: 11 }} />
          </div>
          {message && <p role={message.startsWith('Added') ? 'status' : 'alert'} data-testid="video-layer-message" style={{ ...hintStyle, margin: 0, color: message.startsWith('Added') ? C.muted : C.danger }}>{message}</p>}
          {layers.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
              {layers.map((l) => (
                <li key={l.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" data-testid={`video-layer-select-${l.id}`} aria-pressed={l.id === selectedId} onClick={() => setSelectedId(l.id)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, flex: 1, textAlign: 'left', borderColor: l.id === selectedId ? C.cyan : undefined, opacity: l.visible ? 1 : 0.5 }}>{l.name}</button>
                  <button type="button" aria-label={`Remove ${l.name}`} data-testid={`video-layer-remove-${l.id}`} onClick={() => { write(layers.filter((x) => x.id !== l.id)); if (selectedId === l.id) setSelectedId('') }} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 8px' }}><Trash2 size={12} aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <div data-testid="video-layer-inspector" style={{ display: 'grid', gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="video-layer-visible" checked={selected.visible} onChange={(e) => patch(selected.id, { visible: e.target.checked })} /> Show
              </label>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="video-layer-muted" checked={selected.muted} onChange={(e) => patch(selected.id, { muted: e.target.checked })} /> Mute its sound
              </label>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="video-layer-locked" checked={!!selected.locked} onChange={(e) => patch(selected.id, { locked: e.target.checked || undefined })} /> Lock position
              </label>
              {!selected.muted && slider('video-layer-volume', 'Volume', Math.round(selected.volume * 100), 0, 100, 1, (v) => patch(selected.id, { volume: v / 100 }))}
              {slider('video-layer-x', 'Left to right', Math.round(selected.x * 100), 0, 100, 1, (v) => patch(selected.id, { x: v / 100 }))}
              {slider('video-layer-y', 'Top to bottom', Math.round(selected.y * 100), 0, 100, 1, (v) => patch(selected.id, { y: v / 100 }))}
              {slider('video-layer-width', 'Size', Math.round(selected.width * 100), 5, 100, 1, (v) => patch(selected.id, { width: v / 100 }))}
              {slider('video-layer-radius', 'Rounded corners', Math.round(selected.radius * 100), 0, 50, 1, (v) => patch(selected.id, { radius: v / 100 }))}
              {slider('video-layer-rotation', 'Rotation', selected.rotation, -180, 180, 1, (v) => patch(selected.id, { rotation: v }))}
              {slider('video-layer-opacity', 'Opacity', Math.round(selected.opacity * 100), 0, 100, 1, (v) => patch(selected.id, { opacity: v / 100 }))}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Appears at (s)<input data-testid="video-layer-start" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(selected.startFrame)} onChange={(e) => patch(selected.id, { startFrame: toFrames(e.target.value) })} /></label>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Disappears at (s)<input data-testid="video-layer-end" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(selected.endFrame)} placeholder="end of video" onChange={(e) => patch(selected.id, { endFrame: e.target.value === '' ? undefined : Math.max(selected.startFrame, toFrames(e.target.value)) })} /></label>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Start its clip at (s)<input data-testid="video-layer-trim" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={selected.trimStart} onChange={(e) => patch(selected.id, { trimStart: Math.max(0, Number(e.target.value) || 0) })} /></label>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Speed
                  <select data-testid="video-layer-rate" style={{ ...inputStyle, minHeight: 30 }} value={selected.rate} onChange={(e) => patch(selected.id, { rate: Number(e.target.value) })}>
                    {RATES.map((r) => <option key={r} value={r}>{r}x</option>)}
                  </select>
                </label>
              </div>
              <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                Shape of the window
                <select data-testid="video-layer-aspect" style={{ ...inputStyle, minHeight: 30 }} value={selected.aspect} onChange={(e) => patch(selected.id, { aspect: Number(e.target.value) })}>
                  <option value={16 / 9}>Wide (16:9)</option><option value={4 / 3}>Standard (4:3)</option><option value={1}>Square</option><option value={9 / 16}>Tall (9:16)</option>
                </select>
              </label>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="video-layer-front" checked={!!selected.front} onChange={(e) => patch(selected.id, { front: e.target.checked || undefined })} /> Draw in front of the text
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
