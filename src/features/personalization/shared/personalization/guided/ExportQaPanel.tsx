import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { QaList, summaryText } from './QaList'
import { useQaActions } from './qaActions'
import { C, hintStyle, labelStyle } from './tokens'
import type { QaCheck } from '../localAI/qa/speechQa'
import { listenCheck, expectedInScript, LISTEN_MODEL_MB } from '../localAI/qa/listenCheck'
import { useExpectedSpoken } from './useProjectQa'

/**
 * What the finished file really contains, read back from the exported MP4: container, streams, codecs, length against the plan and
 * the preview, black frames at the start / middle / end, and silent or clipped audio from the decoded samples.
 */
export function ExportQaPanel({ renderAgain }: { renderAgain?: () => void }): React.JSX.Element | null {
  const { exportQa: fileChecks, exportListen } = useDemoPersonalize()
  const expectedSpoken = useExpectedSpoken()
  const run = useQaActions({ probes: {}, renderAgain })
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState('')
  /** What the recogniser heard in the finished file, for this exact file only. */
  const [heard, setHeard] = useState<{ url: string; checks: QaCheck[] } | null>(null)
  if (!fileChecks) return null
  const mine = heard && exportListen && heard.url === exportListen.url ? heard.checks : null
  // the rows the file itself gave, then the listening row: a button before it is run, the verdicts after
  const exportQa: QaCheck[] = [
    ...fileChecks,
    ...(mine ?? (exportListen ? [{ id: 'exportHeard', label: 'Spoken words in the finished video', status: 'not-checked', detail: 'Nobody has listened to the finished file yet, so the spoken name, business, price, web address and call to action in it are not confirmed.', fix: 'Listen to the exported file and compare it with the script.', action: { kind: 'verify', op: 'listenExport', label: `Listen and check the video (downloads Whisper if needed, ${LISTEN_MODEL_MB} MB)`, sizeMB: LISTEN_MODEL_MB } } as QaCheck] : [])),
  ]
  const onAction = async (c: QaCheck) => {
    setBusy(c.id)
    try {
      if (c.action?.op === 'listenExport' && exportListen) {
        // pressing this button is the consent: its label named the size before the click
        const res = await listenCheck({ url: exportListen.url, script: exportListen.script, language: exportListen.language, expected: expectedInScript(exportListen.script, expectedSpoken), label: 'Finished video', idSuffix: 'export', confirmDownload: async () => true })
        if (!res) setNote('Nothing was checked: the speech recogniser was not downloaded.')
        else { setHeard({ url: exportListen.url, checks: res.checks }); setNote(`The recogniser heard: "${res.heard.slice(0, 120)}${res.heard.length > 120 ? '…' : ''}"`) }
      } else setNote(await run(c))
    } catch (e) { setNote(`Could not do that: ${e instanceof Error ? e.message : String(e)}`) } finally { setBusy(null) }
  }
  const bad = exportQa.some((c) => c.status === 'fail')
  return (
    <div data-testid="export-qa" data-ok={bad ? 'false' : 'true'} style={{ display: 'flex', flexDirection: 'column', gap: 5, border: `1px solid ${bad ? '#ff6b6b' : C.border}`, borderRadius: 10, padding: 10 }}>
      <div style={{ ...labelStyle, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
        <ShieldCheck size={13} color={C.cyan} aria-hidden />
        Checked the finished video
        <span data-testid="export-qa-summary" style={{ ...hintStyle, margin: 0 }}>{summaryText(exportQa)}</span>
      </div>
      <div style={{ ...hintStyle, margin: 0 }}>Read back from the exported file itself, not from the plan.</div>
      <QaList checks={exportQa} onAction={onAction} busyId={busy} idPrefix="export-qa" />
      {note ? <div role="status" style={{ ...hintStyle, margin: 0, color: C.text }}>{note}</div> : null}
    </div>
  )
}
