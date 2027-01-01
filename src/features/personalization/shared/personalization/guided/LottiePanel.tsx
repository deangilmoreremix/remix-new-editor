'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Sparkles, Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { lottieColors, lottieCompat, MAX_LOTTIE_BYTES, MAX_LOTTIE_CLIPS, MAX_LOTTIE_TOTAL_BYTES, defaultLottieClip, nextLottieId, validateLottieJson, type LottieClip } from '../preview/lottie'
import { LOTTIE_SAMPLES } from '../preview/lottieSamples'
import type { PreviewAnimationId } from '../preview/types'

const ANIMATIONS: { id: PreviewAnimationId; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'fade', label: 'Fade' }, { id: 'slide-up', label: 'Slide up' }, { id: 'pop', label: 'Pop' },
]

/** `File.text()` where the browser has it, a FileReader otherwise. */
function readText(file: File): Promise<string> {
  if (typeof file.text === 'function') return file.text()
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result ?? ''))
    r.onerror = () => reject(r.error)
    r.readAsText(file)
  })
}

/**
 * Import a Lottie animation (a .json file) onto the video. The file is checked before it is accepted (size, structure, no web
 * addresses, no scripts); a refused file says why. Position, size, rotation, opacity, speed, start, end and looping are saved with
 * the project. Drawn by @remotion/lottie in the preview and in the download. Nothing is uploaded.
 */
export function LottiePanel({ selectedId: controlledId, onSelectedChange }: { selectedId?: string; onSelectedChange?: (id: string) => void } = {}): React.JSX.Element {
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState<{ tone: 'ok' | 'warn' | 'error'; text: string } | null>(null)
  const [localId, setLocalId] = useState('')
  const selectedId = controlledId ?? localId
  const setSelectedId = (id: string) => { setLocalId(id); onSelectedChange?.(id) }
  const fileRef = useRef<HTMLInputElement>(null)
  const clips: LottieClip[] = previewSettings.lotties ?? []
  const selected = clips.find((c) => c.id === selectedId) ?? null
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  const selectedCompat = useMemo(() => (selected ? lottieCompat(selected.data) : { verified: true, unverified: [] as string[] }), [selected])
  const write = (next: LottieClip[]) => updatePreviewComposition({ lotties: next.length ? next : undefined })
  useEffect(() => { if (controlledId && clips.some((c) => c.id === controlledId)) setOpen(true) }, [controlledId]) // eslint-disable-line react-hooks/exhaustive-deps
  // A locked clip keeps its position, size and rotation until it is unlocked.
  const patch = (id: string, p: Partial<LottieClip>) => write(clips.map((c) => {
    if (c.id !== id) return c
    if (!c.locked || p.locked === false) return { ...c, ...p }
    const { x: _x, y: _y, width: _w, rotation: _r, ...rest } = p
    return { ...c, ...rest }
  }))
  const seconds = (frames: number | undefined) => (frames === undefined ? '' : String(Math.round((frames / fps) * 100) / 100))
  const toFrames = (v: string) => Math.max(0, Math.round((Number(v) || 0) * fps))

  const importFile = async (file: File | undefined) => {
    if (!file) return
    setMessage(null)
    if (clips.length >= MAX_LOTTIE_CLIPS) return setMessage({ tone: 'error', text: `You can add up to ${MAX_LOTTIE_CLIPS} Lottie animations. Remove one first.` })
    if (file.size > MAX_LOTTIE_BYTES) return setMessage({ tone: 'error', text: `This file is ${Math.round(file.size / 1000)} KB. The limit is ${Math.round(MAX_LOTTIE_BYTES / 1000)} KB.` })
    let text: string
    try { text = await readText(file) } catch { return setMessage({ tone: 'error', text: 'The file could not be read.' }) }
    const v = validateLottieJson(text)
    if (!v.ok) return setMessage({ tone: 'error', text: v.error })
    const used = clips.reduce((n, c) => n + JSON.stringify(c.data).length, 0)
    if (used + v.bytes > MAX_LOTTIE_TOTAL_BYTES) return setMessage({ tone: 'error', text: 'The animations on this video are already near the size limit. Remove one first.' })
    const id = nextLottieId(clips)
    write([...clips, defaultLottieClip(id, file.name.replace(/\.json$/i, '') || 'Lottie', v.data, { endFrame: undefined })])
    setSelectedId(id)
    const compat = lottieCompat(v.data)
    const added = `Added "${v.meta.name ?? file.name}": ${v.meta.width} x ${v.meta.height}, ${v.meta.seconds}s at ${v.meta.fps} fps.`
    setMessage(compat.verified
      ? { tone: 'ok', text: added }
      : { tone: 'warn', text: `${added} Not checked in a downloaded video: ${compat.unverified.join(', ')}. Check the exported video before you rely on it.` })
    if (fileRef.current) fileRef.current.value = ''
  }

  const addSample = (sampleId: string) => {
    const sample = LOTTIE_SAMPLES.find((x) => x.id === sampleId)
    if (!sample) return
    setMessage(null)
    if (clips.length >= MAX_LOTTIE_CLIPS) return setMessage({ tone: 'error', text: `You can add up to ${MAX_LOTTIE_CLIPS} Lottie animations. Remove one first.` })
    const v = validateLottieJson(sample.build())
    if (!v.ok) return setMessage({ tone: 'error', text: v.error })
    const id = nextLottieId(clips)
    write([...clips, defaultLottieClip(id, sample.name, v.data, { width: 0.3 })])
    setSelectedId(id)
    setMessage({ tone: 'ok', text: `Added "${sample.name}". It uses only features checked in a downloaded video.` })
  }
  const colorSet = (from: string, to: string | null) => {
    if (!selected) return
    const next = { ...(selected.colors ?? {}) }
    if (to === null || to.toLowerCase() === from.toLowerCase()) delete next[from]
    else next[from] = to.toLowerCase()
    patch(selected.id, { colors: Object.keys(next).length ? next : undefined })
  }
  const originalColors = useMemo(() => (selected ? lottieColors(selected.data) : []), [selected])

  const slider = (id: string, label: string, value: number, min: number, max: number, step: number, onChange: (v: number) => void) => (
    <div>
      <label style={labelStyle} htmlFor={id}>{label}</label>
      <input id={id} data-testid={id} type="range" aria-label={label} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ width: '100%', accentColor: C.cyan }} />
    </div>
  )

  return (
    <div data-testid="lottie-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Sparkles size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="lottie-toggle-panel" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Lottie animation {clips.length ? `· ${clips.length}` : ''}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ ...hintStyle, margin: 0 }}>
            Import a Lottie file (.json) to play it over your video. Files with web addresses, scripts (expressions) or external fonts are refused. Simple vector animations work best: effects inside an animation such as blur, glow or blend modes may not show in the downloaded video.
          </p>
          <input ref={fileRef} data-testid="lottie-file" type="file" accept=".json,application/json" aria-label="Import a Lottie JSON file" onChange={(e) => void importFile(e.target.files?.[0])} style={{ fontSize: 11, color: C.muted }} />
          <div data-testid="lottie-samples" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {LOTTIE_SAMPLES.map((x) => (
              <button key={x.id} type="button" data-testid={`lottie-sample-${x.id}`} title={x.description} onClick={() => addSample(x.id)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, padding: '0 8px' }}>+ {x.name}</button>
            ))}
          </div>
          {message && <p role={message.tone === 'error' ? 'alert' : 'status'} data-testid="lottie-message" style={{ ...hintStyle, margin: 0, color: message.tone === 'error' ? C.danger : message.tone === 'warn' ? '#f59e0b' : C.green }}>{message.text}</p>}

          {clips.length > 0 && (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 4 }}>
              {clips.map((c) => (
                <li key={c.id} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <button type="button" data-testid={`lottie-select-${c.id}`} aria-pressed={c.id === selectedId} onClick={() => setSelectedId(c.id)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 10, flex: 1, textAlign: 'left', borderColor: c.id === selectedId ? C.cyan : undefined, opacity: c.visible ? 1 : 0.5 }}>{c.name}</button>
                  <button type="button" aria-label={`Remove ${c.name}`} data-testid={`lottie-remove-${c.id}`} onClick={() => { write(clips.filter((x) => x.id !== c.id)); if (selectedId === c.id) setSelectedId('') }} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 8px' }}><Trash2 size={12} aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}

          {selected && (
            <div data-testid="lottie-inspector" style={{ display: 'grid', gap: 8, borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
              {selectedCompat.verified
                ? <p data-testid="lottie-compat" style={{ ...hintStyle, margin: 0 }}>Uses only features that were checked in a downloaded video.</p>
                : <p data-testid="lottie-compat" role="status" style={{ ...hintStyle, margin: 0, color: '#f59e0b' }}>Not checked in a downloaded video: {selectedCompat.unverified.join(', ')}. It may look different once exported.</p>}
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="lottie-visible" checked={selected.visible} onChange={(e) => patch(selected.id, { visible: e.target.checked })} /> Show
              </label>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="lottie-locked" checked={!!selected.locked} onChange={(e) => patch(selected.id, { locked: e.target.checked || undefined })} /> Lock position
              </label>
              {slider('lottie-x', 'Left to right', Math.round(selected.x * 100), 0, 100, 1, (v) => patch(selected.id, { x: v / 100 }))}
              {slider('lottie-y', 'Top to bottom', Math.round(selected.y * 100), 0, 100, 1, (v) => patch(selected.id, { y: v / 100 }))}
              {slider('lottie-width', 'Size', Math.round(selected.width * 100), 2, 100, 1, (v) => patch(selected.id, { width: v / 100 }))}
              {slider('lottie-rotation', 'Rotation', selected.rotation, -180, 180, 1, (v) => patch(selected.id, { rotation: v }))}
              {slider('lottie-opacity', 'Opacity', Math.round(selected.opacity * 100), 0, 100, 1, (v) => patch(selected.id, { opacity: v / 100 }))}
              {originalColors.length > 0 && (
                <div data-testid="lottie-colors" style={{ display: 'grid', gap: 4 }}>
                  <span style={labelStyle}>Brand colours</span>
                  {originalColors.map((from) => (
                    <div key={from} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: C.muted }}>
                      <span aria-hidden style={{ width: 16, height: 16, borderRadius: 3, background: from, border: `1px solid ${C.border}` }} />
                      <input type="color" aria-label={`Replace ${from}`} data-testid={`lottie-color-${from.slice(1)}`} value={selected.colors?.[from] ?? from} onChange={(e) => colorSet(from, e.target.value)} />
                      {selected.colors?.[from] && <button type="button" data-testid={`lottie-color-reset-${from.slice(1)}`} onClick={() => colorSet(from, null)} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, padding: '0 6px' }}>Reset</button>}
                    </div>
                  ))}
                </div>
              )}
              {slider('lottie-speed', 'Speed', selected.speed, 0.25, 4, 0.05, (v) => patch(selected.id, { speed: v }))}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Starts at (s)<input data-testid="lottie-start" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(selected.startFrame)} onChange={(e) => patch(selected.id, { startFrame: toFrames(e.target.value) })} /></label>
                <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>Ends at (s)<input data-testid="lottie-end" type="number" min={0} step={0.1} style={{ ...inputStyle, minHeight: 30 }} value={seconds(selected.endFrame)} placeholder="end of video" onChange={(e) => patch(selected.id, { endFrame: e.target.value === '' ? undefined : Math.max(selected.startFrame, toFrames(e.target.value)) })} /></label>
              </div>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="lottie-loop" checked={selected.loop} onChange={(e) => patch(selected.id, { loop: e.target.checked })} /> Repeat until it ends
              </label>
              <label style={{ display: 'grid', gap: 2, fontSize: 11, color: C.muted }}>
                Entrance
                <select data-testid="lottie-animation" style={{ ...inputStyle, minHeight: 30 }} value={selected.animation} onChange={(e) => patch(selected.id, { animation: e.target.value as PreviewAnimationId })}>
                  {ANIMATIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                </select>
              </label>
              <label style={{ fontSize: 11, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
                <input type="checkbox" data-testid="lottie-front" checked={!!selected.front} onChange={(e) => patch(selected.id, { front: e.target.checked || undefined })} /> Draw in front of the text
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
