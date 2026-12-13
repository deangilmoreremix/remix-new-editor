import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { QaList, summaryText } from './ProjectQaPanel'
import { useQaActions } from './qaActions'
import { C, hintStyle, labelStyle } from './tokens'
import type { QaCheck } from '../localAI/qa/speechQa'

/**
 * What the finished file really contains, read back from the exported MP4: container, streams, codecs, length against the plan and
 * the preview, black frames at the start / middle / end, and silent or clipped audio from the decoded samples.
 */
export function ExportQaPanel({ renderAgain }: { renderAgain?: () => void }): React.JSX.Element | null {
  const { exportQa } = useDemoPersonalize()
  const run = useQaActions({ probes: {}, renderAgain })
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState('')
  if (!exportQa) return null
  const onAction = async (c: QaCheck) => { setBusy(c.id); try { setNote(await run(c)) } finally { setBusy(null) } }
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
