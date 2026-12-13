import { useMemo } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { qaSummary, runSpeechQa, type QaCheck } from '../localAI/qa/speechQa'
import { C, hintStyle, labelStyle } from './tokens'

const ICON: Record<QaCheck['status'], string> = { pass: '✓', warn: '!', fail: '✕', review: '?', 'not-checked': '–' }
const COLOR: Record<QaCheck['status'], string> = { pass: '#5fd38d', warn: '#ffb84d', fail: '#ff6b6b', review: '#6bb7ff', 'not-checked': C.muted2 }

/**
 * Smart Speech quality check: runs over the project as it is now (voiceovers, their word timing, the captions, the length of the
 * video) and over the last exported file once there is one. It recalculates whenever the project changes. Pronunciation is only
 * ever a "listen to it" item, never a pass.
 */
export function SpeechQaPanel(): React.JSX.Element | null {
  const { previewSettings, exportQa } = useDemoPersonalize()
  const tracks = previewSettings.audioTracks ?? []
  const fps = Math.max(1, previewSettings.fps)
  const videoSec = previewSettings.durationInFrames / fps
  const cues = previewSettings.captions?.cues

  const project = useMemo<QaCheck[]>(() => {
    const voiced = tracks.filter((t) => t.kind === 'voiceover' && t.speech)
    return voiced.flatMap((t, i) => {
      const sp = t.speech!
      const others = tracks.filter((o) => o.id !== t.id && o.kind === 'voiceover' && o.length !== undefined).map((o) => ({ startSec: o.start, endSec: o.start + (o.length ?? 0) }))
      const checks = runSpeechQa({ script: sp.script, timing: sp, startSec: t.start, sceneSec: videoSec, captions: cues, videoSec, otherWindows: others })
        .filter((c) => c.id !== 'silent')
      return voiced.length > 1 ? checks.map((c) => ({ ...c, label: `Voiceover ${i + 1}: ${c.label}` })) : checks
    })
  }, [tracks, cues, videoSec])

  if (!project.length && !exportQa) return null
  const all = [...project, ...(exportQa ?? [])]
  const s = qaSummary(all)
  return (
    <div data-testid="speech-qa" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
        <ShieldCheck size={13} color={C.cyan} aria-hidden />
        Speech quality check
        <span data-testid="speech-qa-summary" style={{ ...hintStyle, margin: 0 }}>{s.pass} passed{s.fail ? ` · ${s.fail} to fix` : ''}{s.warn ? ` · ${s.warn} to look at` : ''}{s.review ? ` · ${s.review} to listen to` : ''}</span>
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 3 }}>
        {all.filter((c) => c.status !== 'pass').map((c, i) => (
          <li key={`${c.id}-${i}`} data-testid={`speech-qa-${c.id}`} data-status={c.status} style={{ display: 'flex', gap: 6, fontSize: 11, lineHeight: 1.35 }}>
            <b aria-hidden style={{ color: COLOR[c.status], width: 14, textAlign: 'center', flex: 'none' }}>{ICON[c.status]}</b>
            <span><strong>{c.label}.</strong> {c.detail}{c.fix ? <em style={{ display: 'block', opacity: 0.75, fontStyle: 'normal' }}>{c.fix}</em> : null}</span>
          </li>
        ))}
        {!all.some((c) => c.status !== 'pass') && <li style={{ fontSize: 11, color: COLOR.pass }}>✓ Every check passed.</li>}
      </ul>
      {exportQa ? <div style={{ ...hintStyle, margin: 0 }}>The checks marked with the finished video were read back from the exported file.</div> : null}
    </div>
  )
}
