/** Technical report for a video file using MediaInfo (WebAssembly, in the browser). */
import React, { useState } from 'react'
import { analyzeVideoFile, type VideoReport } from '../../../lib/bizintel/video/videoReport'
import { Notice, kb, surface } from './ui'

export function VideoReportPanel({ load, locateFile }: { accent?: string; /** `() => import('mediainfo.js')` where the app has the package. */ load?: () => Promise<any>; locateFile?: (path: string, prefix: string) => string }) {
  const [report, setReport] = useState<VideoReport | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const onFile = async (f?: File | null) => {
    if (!f) return
    setBusy(true); setError(''); setReport(null)
    try { setReport(await analyzeVideoFile(f, { load, locateFile })) } catch (e) { setError(e instanceof Error ? e.message : 'Could not read this file') } finally { setBusy(false) }
  }
  const v = report?.video[0], a = report?.audio[0]
  return (
    <div style={surface}>
      <strong>Video technical report</strong>
      <div style={{ color: '#9ca3af' }}>Read by MediaInfo in your browser; the file is not uploaded.</div>
      {!load && <Notice tone="info">MediaInfo is not bundled in this app yet, so the report is unavailable here.</Notice>}
      <input type="file" accept="video/*,audio/*" disabled={!load} onChange={(e) => onFile(e.target.files?.[0])} style={{ margin: '10px 0' }} />
      {busy && <div>Reading...</div>}
      {error && <Notice tone="warn">{error}</Notice>}
      {report && (
        <div>
          <div>{report.container} &middot; {report.durationSeconds?.toFixed(1)} s &middot; {report.fileBytes ? kb(report.fileBytes) : ''} {report.overallBitrate ? `\u00b7 ${(report.overallBitrate / 1e6).toFixed(2)} Mbps` : ''}</div>
          {v && <div>Video: {v.codec} {v.profile ?? ''} {v.width}x{v.height} {v.fps ? `${v.fps} fps` : ''} {v.fpsMode ?? ''} {v.bitDepth ? `${v.bitDepth}-bit` : ''} {v.chroma ?? ''}</div>}
          {a && <div>Audio: {a.codec} {a.channels ? `${a.channels} ch` : ''} {a.sampleRate ? `${a.sampleRate} Hz` : ''}</div>}
          {report.checks.map((c) => <Notice key={c.code} tone={c.severity === 'warn' ? 'warn' : c.severity === 'ok' ? 'ok' : 'info'}>{c.message}</Notice>)}
        </div>
      )}
    </div>
  )
}
