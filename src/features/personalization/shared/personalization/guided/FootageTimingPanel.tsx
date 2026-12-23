import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Gauge, Scissors, Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { C, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { FootageTimelineStrip } from './FootageTimelineStrip'
import { MAX_FREEZE_SECONDS, MAX_VIDEO_SEGMENTS, MIN_SEGMENT_SECONDS, normalizeVideoFreeze, normalizeVideoSegments, videoPlaybackRate, videoSegmentsTotalFrames, type VideoSegment } from '../preview/videoTiming'

const RATES = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4]

/**
 * Where the source video starts, how fast it plays and an optional freeze frame. These are saved project settings that the live
 * preview and the exported video both read (`videoTrimStart`, `videoRate`, `videoFreeze`); the original file is never changed.
 */
/** The source clip's length in seconds, read from its metadata (null until known or when it cannot be read). */
function useSourceSeconds(url: string | undefined): number | null {
  const [seconds, setSeconds] = useState<number | null>(null)
  useEffect(() => {
    setSeconds(null)
    if (!url || typeof document === 'undefined') return
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => { if (Number.isFinite(v.duration) && v.duration > 0) setSeconds(v.duration) }
    v.src = url
    return () => { v.removeAttribute('src'); v.load() }
  }, [url])
  return seconds
}

export function FootageTimingPanel({ videoUrl }: { videoUrl?: string } = {}): React.JSX.Element | null {
  const { previewSettings, updatePreviewComposition } = useDemoPersonalize()
  const sourceSeconds = useSourceSeconds(videoUrl)
  const segments = normalizeVideoSegments(previewSettings.videoSegments) ?? []
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30
  /** Cuts change how long the video is: the video's length follows the segments. */
  const writeSegments = (next: VideoSegment[]) => {
    const clean = normalizeVideoSegments(next)
    if (!clean) { updatePreviewComposition({ videoSegments: undefined }); return }
    const total = videoSegmentsTotalFrames({ videoSegments: clean, fps })
    updatePreviewComposition({ videoSegments: clean, durationInFrames: Math.max(1, total) })
  }
  const round2 = (n: number) => Math.round(n * 100) / 100
  const [open, setOpen] = useState(false)
  const rate = videoPlaybackRate(previewSettings)
  const trim = previewSettings.videoTrimStart ?? 0
  const freeze = normalizeVideoFreeze(previewSettings.videoFreeze)
  const active = rate !== 1 || trim > 0 || !!freeze || segments.length > 0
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
          <div data-testid="footage-cuts">
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Scissors size={13} color={C.cyan} aria-hidden />
              <span style={labelStyle}>Cuts and order {segments.length ? `· ${segments.length} piece${segments.length === 1 ? '' : 's'}` : ''}</span>
            </div>
            <p style={{ ...hintStyle, margin: '4px 0' }}>Play chosen pieces of the video one after another, in any order. The sound follows each piece. The video's length becomes the total of the pieces; speed, start and freeze below are ignored while there are cuts.</p>
            {sourceSeconds && <FootageTimelineStrip videoUrl={videoUrl} total={sourceSeconds} segments={segments} onChange={writeSegments} />}
            {segments.map((seg, i) => (
              <div key={i} data-testid={`footage-cut-${i}`} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 64px auto', gap: 4, alignItems: 'center', marginBottom: 4 }}>
                <input type="number" min={0} step={0.1} aria-label={`Piece ${i + 1} from (seconds)`} data-testid={`footage-cut-start-${i}`} value={seg.start} onChange={(e) => writeSegments(segments.map((x, j) => (j === i ? { ...x, start: Math.max(0, Math.min(num(e.target.value), x.end - MIN_SEGMENT_SECONDS)) } : x)))} style={inputStyle} />
                <input type="number" min={0} step={0.1} aria-label={`Piece ${i + 1} to (seconds)`} data-testid={`footage-cut-end-${i}`} value={seg.end} onChange={(e) => writeSegments(segments.map((x, j) => (j === i ? { ...x, end: Math.max(num(e.target.value), x.start + MIN_SEGMENT_SECONDS) } : x)))} style={inputStyle} />
                <select aria-label={`Piece ${i + 1} speed`} data-testid={`footage-cut-rate-${i}`} value={seg.rate ?? 1} onChange={(e) => writeSegments(segments.map((x, j) => (j === i ? { ...x, rate: Number(e.target.value) === 1 ? undefined : Number(e.target.value) } : x)))} style={inputStyle}>
                  {RATES.map((r) => <option key={r} value={r}>{r}x</option>)}
                </select>
                <span style={{ display: 'flex', gap: 2 }}>
                  <button type="button" aria-label={`Split piece ${i + 1} in the middle`} data-testid={`footage-cut-split-${i}`} disabled={segments.length >= MAX_VIDEO_SEGMENTS || seg.end - seg.start < MIN_SEGMENT_SECONDS * 2} onClick={() => { const mid = round2((seg.start + seg.end) / 2); writeSegments([...segments.slice(0, i), { ...seg, end: mid }, { ...seg, start: mid }, ...segments.slice(i + 1)]) }} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 6px' }}><Scissors size={12} /></button>
                  <button type="button" aria-label={`Move piece ${i + 1} earlier`} data-testid={`footage-cut-up-${i}`} disabled={i === 0} onClick={() => { const n = [...segments]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; writeSegments(n) }} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 6px' }}><ArrowUp size={12} /></button>
                  <button type="button" aria-label={`Move piece ${i + 1} later`} data-testid={`footage-cut-down-${i}`} disabled={i === segments.length - 1} onClick={() => { const n = [...segments]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; writeSegments(n) }} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 6px' }}><ArrowDown size={12} /></button>
                  <button type="button" aria-label={`Delete piece ${i + 1}`} data-testid={`footage-cut-delete-${i}`} onClick={() => writeSegments(segments.filter((_, j) => j !== i))} style={{ ...secondaryButtonStyle, minHeight: 28, padding: '0 6px' }}><Trash2 size={12} /></button>
                </span>
              </div>
            ))}
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                data-testid="footage-cut-add"
                disabled={segments.length >= MAX_VIDEO_SEGMENTS}
                onClick={() => {
                  const total = sourceSeconds ?? previewSettings.durationInFrames / fps
                  const last = segments[segments.length - 1]
                  const start = segments.length ? Math.min(last.end, Math.max(0, total - 1)) : 0
                  writeSegments([...segments, { start: round2(start), end: round2(segments.length ? Math.min(total, start + 2) : total) }])
                }}
                style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px' }}
              >
                {segments.length ? 'Add a piece' : 'Start cutting'}
              </button>
              {segments.length > 0 && <button type="button" data-testid="footage-cut-clear" onClick={() => writeSegments([])} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px' }}>Remove all cuts</button>}
            </div>
            {segments.length > 0 && <p style={{ ...hintStyle, margin: '4px 0 0' }}>Total length {round2(videoSegmentsTotalFrames({ videoSegments: segments, fps }) / fps)} s{sourceSeconds ? ` of a ${round2(sourceSeconds)} s clip` : ''}.</p>}
          </div>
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
