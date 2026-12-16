import { useState } from 'react'
import { Gauge } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { MAX_FREEZE_SECONDS, normalizeVideoFreeze, videoPlaybackRate } from '../preview/videoTiming'

const RATES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]

/**
 * Where the source video starts, how fast it plays and an optional freeze frame. These are saved project settings that the live
 * preview and the exported video both read (`videoTrimStart`, `videoRate`, `videoFreeze`); the original file is never changed.
 */
export function FootageTimingPanel(): React.JSX.Element | null {
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const [open, setOpen] = useState(false)
  const rate = videoPlaybackRate(previewSettings)
  const trim = previewSettings.videoTrimStart ?? 0
  const freeze = normalizeVideoFreeze(previewSettings.videoFreeze)
  const active = rate !== 1 || trim > 0 || !!freeze
  const num = (v: string) => { const n = Number(v); return Number.isFinite(n) ? n : 0 }
  return (
    <div data-testid="footage-timing-panel" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Gauge size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="footage-timing-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          Footage speed, start and freeze {active ? '· On' : ''}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ ...hintStyle, margin: 0 }}>Changes how your video plays in the preview and in the download. A lip-synced or dubbed video is made from the whole original, so it will not line up once you change these.</p>
          <div>
            <label style={labelStyle} htmlFor="footage-rate">Speed</label>
            <select id="footage-rate" data-testid="footage-rate" aria-label="Footage speed" value={rate} onChange={(e) => updatePreviewComposition({ videoRate: Number(e.target.value) === 1 ? undefined : Number(e.target.value) })} style={inputStyle}>
              {RATES.map((r) => <option key={r} value={r}>{r}x{r === 1 ? ' (normal)' : ''}</option>)}
            </select>
          </div>
          <div>
            <label style={labelStyle} htmlFor="footage-trim">Start the video at (seconds)</label>
            <input id="footage-trim" data-testid="footage-trim" type="number" min={0} step={0.1} aria-label="Start the video at (seconds)" value={trim} onChange={(e) => updatePreviewComposition({ videoTrimStart: num(e.target.value) > 0 ? num(e.target.value) : undefined })} style={inputStyle} />
          </div>
          <div>
            <label style={labelStyle} htmlFor="footage-freeze-at">Freeze frame at (seconds into the video)</label>
            <input id="footage-freeze-at" data-testid="footage-freeze-at" type="number" min={0} step={0.1} aria-label="Freeze frame at (seconds)" value={freeze?.at ?? 0} onChange={(e) => updatePreviewComposition({ videoFreeze: normalizeVideoFreeze({ at: num(e.target.value), hold: freeze?.hold ?? 1 }) })} style={inputStyle} />
            <label style={{ ...labelStyle, marginTop: 6 }} htmlFor="footage-freeze-hold">Hold for (seconds, 0 = no freeze)</label>
            <input id="footage-freeze-hold" data-testid="footage-freeze-hold" type="number" min={0} max={MAX_FREEZE_SECONDS} step={0.1} aria-label="Freeze frame hold (seconds)" value={freeze?.hold ?? 0} onChange={(e) => updatePreviewComposition({ videoFreeze: normalizeVideoFreeze({ at: freeze?.at ?? 0, hold: num(e.target.value) }) })} style={inputStyle} />
            <p style={{ ...hintStyle, margin: '4px 0 0' }}>The picture holds, the sound pauses, then the video carries on. The video's total length does not change.</p>
          </div>
        </div>
      )}
    </div>
  )
}
