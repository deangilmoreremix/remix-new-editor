import { createContext, useCallback, useEffect, useRef, useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import type { QaCheck } from '../localAI/qa/speechQa'
import { QaList, summaryText } from './QaList'
import { renderBlockers } from '../localAI/qa/projectQa'
import { useProjectQa, type ProjectQa } from './useProjectQa'
import { QA_OPEN_EVENT, useQaActions } from './qaActions'
import { C, hintStyle, labelStyle, primaryButtonStyle, secondaryButtonStyle } from './tokens'

export { QaList, summaryText }

/** True where the whole-project quality check is already on screen, so the audio mix does not show a second copy of it. */
export const QaShownAbove = createContext(false)

/**
 * The quality check for the whole project: what the video says and shows, the files it plays, how the speech lines up with the
 * captions and pictures, the language, and whether any paid service was used. It recalculates itself after every change.
 */
export function ProjectQaPanel({ qa, title = 'Quality check', renderAgain }: { qa?: ProjectQa; title?: string; renderAgain?: () => void }): React.JSX.Element {
  const own = useProjectQa()
  const q = qa ?? own
  const run = useQaActions({ probes: q.probes, refreshTiming: q.refreshTiming, renderAgain, setHeard: q.setHeard })
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rechecking, setRechecking] = useState(false)
  const [note, setNote] = useState('')
  const onAction = useCallback(async (c: QaCheck) => { setBusyId(c.id); setNote(''); try { setNote(await run(c)) } catch (e) { setNote(`Could not do that: ${e instanceof Error ? e.message : String(e)}`) } finally { setBusyId(null) } }, [run])
  return (
    <div data-testid="project-qa" data-computing={q.computing ? 'true' : 'false'} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <div style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <ShieldCheck size={13} color={C.cyan} aria-hidden />
        {title}
        {q.computing ? <Loader2 size={11} aria-label="Checking" className="spin" /> : null}
        <span data-testid="project-qa-summary" style={{ ...hintStyle, margin: 0 }}>{summaryText(q.checks)}</span>
        <button type="button" data-testid="project-qa-recheck" disabled={rechecking} onClick={() => { setRechecking(true); void q.recheck().finally(() => setRechecking(false)) }} style={{ ...secondaryButtonStyle, minHeight: 22, fontSize: 10, padding: '0 8px', marginLeft: 'auto' }}>{rechecking ? 'Checking…' : 'Check again'}</button>
      </div>
      <QaList checks={q.checks} onAction={onAction} busyId={busyId} />
      {note ? <div data-testid="project-qa-note" role="status" style={{ ...hintStyle, margin: 0, color: C.text }}>{note}</div> : null}
    </div>
  )
}

/**
 * Blocks the render until the list is clear. Hard errors (a raw placeholder, a file that cannot be read) cannot be overridden; the
 * rest can, after the person has read them. `request(run)` re-reads every file first, so a file removed a moment ago is caught.
 */
export function useQaRenderGate(renderAgain?: () => void) {
  const qa = useProjectQa()
  const run = useQaActions({ probes: qa.probes, refreshTiming: qa.refreshTiming, renderAgain, setHeard: qa.setHeard })
  const pending = useRef<null | (() => void | Promise<void>)>(null)
  const [list, setList] = useState<QaCheck[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [ack, setAck] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [note, setNote] = useState('')

  const request = useCallback(async (go: () => void | Promise<void>) => {
    setChecking(true)
    try {
      const fresh = await qa.recheck()
      const b = renderBlockers(fresh)
      if (!b.hard.length && !b.soft.length) { await go(); return }
      pending.current = go; setAck(false); setNote(''); setList(fresh)
    } finally { setChecking(false) }
  }, [qa])

  const close = useCallback(() => { pending.current = null; setList(null) }, [])
  const onAction = useCallback(async (c: QaCheck) => {
    setBusyId(c.id); setNote('')
    try { setNote(await run(c)) } catch (e) { setNote(`Could not do that: ${e instanceof Error ? e.message : String(e)}`) } finally { setBusyId(null) }
    await new Promise((r) => setTimeout(r, 500))
    setList(await qa.recheck())
  }, [run, qa])

  const b = list ? renderBlockers(list) : { hard: [], soft: [] }
  const clear = !!list && !b.hard.length && !b.soft.length
  useEffect(() => { const h = () => setList(null); window.addEventListener(QA_OPEN_EVENT, h); return () => window.removeEventListener(QA_OPEN_EVENT, h) }, [])

  const dialog = list ? (
    <div role="alertdialog" aria-modal="true" aria-label="Fix these before rendering" data-testid="qa-gate" style={{ position: 'fixed', inset: 0, zIndex: 2147483000, background: 'rgba(0,0,0,.6)', display: 'grid', placeItems: 'center', padding: 16 }}>
      <div style={{ background: C.panel, border: `1px solid ${C.border}`, borderRadius: 14, padding: 16, maxWidth: 680, width: '100%', maxHeight: '88vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 10, color: C.text }}>
        <strong style={{ fontSize: 14 }}>{clear ? 'Everything is fixed' : b.hard.length ? 'Fix these before rendering' : 'Look at these before rendering'}</strong>
        <p style={{ ...hintStyle, margin: 0 }}>{b.hard.length ? 'Something here would put a broken result in the video, so the render is blocked until it is fixed.' : 'These can be rendered as they are, but read them first.'}</p>
        <QaList checks={[...b.hard, ...b.soft]} onAction={onAction} busyId={busyId} idPrefix="qa-gate" />
        {note ? <div data-testid="qa-gate-note" role="status" style={{ ...hintStyle, margin: 0, color: C.text }}>{note}</div> : null}
        {!b.hard.length && !clear && (
          <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12 }}>
            <input type="checkbox" data-testid="qa-gate-ack" checked={ack} onChange={(e) => setAck(e.target.checked)} /> I have read these and want to render anyway.
          </label>
        )}
        <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" data-testid="qa-gate-close" onClick={close} style={secondaryButtonStyle}>{b.hard.length ? 'Close' : clear ? 'Close' : 'Go back and fix'}</button>
          {!b.hard.length && <button type="button" data-testid="qa-gate-go" disabled={!clear && !ack} onClick={() => { const go = pending.current; close(); void go?.() }} style={primaryButtonStyle}>{clear ? 'Render' : 'Render anyway'}</button>}
        </div>
      </div>
    </div>
  ) : null
  return { qa, request, checking, dialog, hardCount: renderBlockers(qa.checks).hard.length }
}
