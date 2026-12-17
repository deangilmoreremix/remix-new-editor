/**
 * "Footage in your video": the business clips the customer placed inside the video, with the controls to change each one. Every control is a
 * plain field (when it appears, how long, where it sits, how big, how loud, where in the clip it starts) so the preview and the export, which
 * read the same settings, always agree. Nothing here fetches anything: bringing a file back in again after a reload is the parent's job.
 */
import React from 'react'
import { C, labelStyle } from './tokens'
import { CLIP_CORNER_LABEL, CLIP_MODE_HINT, CLIP_MODE_LABEL, clipProblems, type ClipCorner, type ClipMode, type PreviewClip } from '../preview/clipLayers'

interface Props {
  clips: readonly PreviewClip[]
  videoSeconds?: number
  busyId?: string | null
  onChange: (id: string, patch: Partial<Omit<PreviewClip, 'id'>>) => void
  onRemove: (id: string) => void
  onBringBack: (clip: PreviewClip) => void
}

const field: React.CSSProperties = { background: C.field, border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 12, padding: '4px 8px', minHeight: 30 }
const small: React.CSSProperties = { fontSize: 11, color: C.muted2 }

const Num: React.FC<{ label: string; value: number; min: number; max: number; step?: number; testId: string; onChange: (v: number) => void }> = ({ label, value, min, max, step = 0.5, testId, onChange }) => (
  <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: C.muted }}>
    {label}
    <input type="number" data-testid={testId} value={Number.isFinite(value) ? value : 0} min={min} max={max} step={step} style={{ ...field, width: 78 }}
      onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v))) }} />
  </label>
)

export function ClipsPanel({ clips, videoSeconds, busyId, onChange, onRemove, onBringBack }: Props) {
  if (clips.length === 0) return null
  return (
    <div data-testid="clips-panel" style={{ marginTop: 14 }}>
      <div style={{ ...labelStyle, marginBottom: 6 }}>Footage in your video</div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
        {clips.map((c) => {
          const problems = clipProblems(c, videoSeconds)
          const boxed = c.mode !== 'broll'
          return (
            <li key={c.id} data-testid={`clip-${c.id}`} style={{ border: `1px solid ${C.border}`, borderRadius: 12, padding: '10px 12px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <div style={{ minWidth: 0, fontSize: 13, fontWeight: 700, overflowWrap: 'anywhere' }}>{c.title}</div>
                <button type="button" data-testid={`clip-remove-${c.id}`} onClick={() => onRemove(c.id)} style={{ ...field, cursor: 'pointer' }}>Remove</button>
              </div>
              <div style={small}>{CLIP_MODE_HINT[c.mode]}</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-end' }}>
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: C.muted }}>
                  Shown as
                  <select data-testid={`clip-mode-${c.id}`} value={c.mode} style={field} onChange={(e) => onChange(c.id, { mode: e.target.value as ClipMode })}>
                    {(Object.keys(CLIP_MODE_LABEL) as ClipMode[]).map((m) => <option key={m} value={m}>{CLIP_MODE_LABEL[m]}</option>)}
                  </select>
                </label>
                {boxed && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: C.muted }}>
                    Position
                    <select data-testid={`clip-corner-${c.id}`} value={c.corner} style={field} onChange={(e) => onChange(c.id, { corner: e.target.value as ClipCorner })}>
                      {(Object.keys(CLIP_CORNER_LABEL) as ClipCorner[]).map((k) => <option key={k} value={k}>{CLIP_CORNER_LABEL[k]}</option>)}
                    </select>
                  </label>
                )}
                {boxed && <Num label="Size (% of width)" value={c.sizePct} min={12} max={100} step={1} testId={`clip-size-${c.id}`} onChange={(v) => onChange(c.id, { sizePct: v })} />}
                <Num label="Appears at (s)" value={c.startSec} min={0} max={3600} testId={`clip-start-${c.id}`} onChange={(v) => onChange(c.id, { startSec: v })} />
                <Num label="Stays for (s)" value={c.durationSec} min={0.5} max={600} testId={`clip-duration-${c.id}`} onChange={(v) => onChange(c.id, { durationSec: v })} />
                <Num label="Starts at (s) in clip" value={c.trimStartSec} min={0} max={3600} testId={`clip-trim-${c.id}`} onChange={(v) => onChange(c.id, { trimStartSec: v })} />
                <label style={{ display: 'flex', flexDirection: 'column', gap: 2, fontSize: 11, color: C.muted }}>
                  Sound {c.volume <= 0 ? '(off)' : `${Math.round(c.volume * 100)}%`}
                  <input type="range" data-testid={`clip-volume-${c.id}`} min={0} max={1} step={0.05} value={c.volume} onChange={(e) => onChange(c.id, { volume: Number(e.target.value) })} />
                </label>
              </div>
              {!c.url && (
                <div style={{ marginTop: 8, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button type="button" data-testid={`clip-bring-back-${c.id}`} disabled={busyId === c.id} onClick={() => onBringBack(c)} style={{ ...field, cursor: 'pointer', fontWeight: 700 }}>
                    {busyId === c.id ? 'Bringing in…' : 'Bring it in again'}
                  </button>
                  <span style={small}>Your settings were kept, but the file is not loaded in this tab.</span>
                </div>
              )}
              {problems.filter((p) => c.url || !p.startsWith('The file')).map((p) => <div key={p} data-testid="clip-problem" style={{ ...small, color: C.danger, marginTop: 6 }}>{p}</div>)}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
