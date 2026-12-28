/** Image metadata report (exifreader), resize/compress recommendation, canvas re-encode and a before/after export. */
import React, { useState } from 'react'
import { buildImageReport, readImageFacts, type ImageReport } from '../../../lib/bizintel/visual/imageReport'
import { beforeAfterRecord, clampPlan, optimizeImage, planFromReport, renderBeforeAfterSheet, type OptimizeResult } from '../../../lib/bizintel/visual/imageOptimize'
import { Notice, OutlineButton, download, kb, surface } from './ui'

interface Item { file: File; report: ImageReport; result?: OptimizeResult; sheet?: Blob; error?: string }

export function ImageOptimizerPanel({ accent = '#22d3ee' }: { accent?: string }) {
  const [items, setItems] = useState<Item[]>([])
  const [busy, setBusy] = useState(false)
  const patch = (i: number, p: Partial<Item>) => setItems((a) => a.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const onFiles = async (files: FileList | null) => {
    if (!files) return
    setBusy(true)
    const next: Item[] = []
    for (const file of [...files]) next.push({ file, report: buildImageReport(await readImageFacts(file)) })
    setItems(next); setBusy(false)
  }
  const optimise = async (i: number) => {
    const it = items[i]!
    try {
      const result = await optimizeImage(it.file, clampPlan(planFromReport(it.report)))
      patch(i, { result, sheet: await renderBeforeAfterSheet(it.file, result.blob, result, accent), error: undefined })
    } catch (e) { patch(i, { error: e instanceof Error ? e.message : 'Could not optimise this image' }) }
  }
  return (
    <div style={surface}>
      <strong>Image check and optimiser</strong>
      <div style={{ color: '#9ca3af' }}>Everything runs in your browser; images are not uploaded. Sizes marked "estimate" are guesses; the optimised size is measured.</div>
      <input type="file" accept="image/*" multiple onChange={(e) => onFiles(e.target.files)} style={{ margin: '10px 0' }} />
      {busy && <div>Reading...</div>}
      {items.map((it, i) => {
        const r = it.report, f = r.facts, rec = r.recommendation
        return (
          <div key={i} style={{ borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 10, marginTop: 10 }}>
            <div><strong>{f.name}</strong> &middot; {f.format.toUpperCase()} &middot; {r.displayWidth} x {r.displayHeight}px ({r.megapixels} MP) &middot; {kb(f.bytes)}</div>
            {r.notes.map((n) => <Notice key={n.code} tone={n.severity === 'warn' ? 'warn' : 'info'}>{n.message}</Notice>)}
            <div style={{ marginTop: 6 }}>
              Recommendation: <strong>{rec.action === 'none' ? 'leave as is' : rec.action}</strong>
              {rec.action !== 'none' && <> to {rec.targetWidth} x {rec.targetHeight}px {rec.targetFormat.toUpperCase()}, about {kb(rec.estimatedBytes)} <em>(estimate, about {rec.estimatedSavingsPct}% smaller)</em></>}
            </div>
            {rec.reasons.map((x) => <div key={x} style={{ fontSize: 12, color: '#9ca3af' }}>{x}</div>)}
            <div style={{ marginTop: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <OutlineButton accent={accent} onClick={() => optimise(i)}>Re-encode now</OutlineButton>
              {it.result && !it.result.largerThanOriginal && <OutlineButton accent={accent} onClick={() => download(it.result!.blob, f.name.replace(/\.[^.]+$/, '') + '-optimised.' + (it.result!.format === 'jpeg' ? 'jpg' : it.result!.format))}>Download optimised</OutlineButton>}
              {it.sheet && <OutlineButton accent={accent} onClick={() => download(it.sheet!, f.name.replace(/\.[^.]+$/, '') + '-before-after.png')}>Before / after sheet</OutlineButton>}
              {it.result && <OutlineButton accent={accent} onClick={() => download(new Blob([JSON.stringify(beforeAfterRecord(it.report, it.result!), null, 2)], { type: 'application/json' }), f.name.replace(/\.[^.]+$/, '') + '-report.json')}>Report (JSON)</OutlineButton>}
            </div>
            {it.result && <Notice tone={it.result.largerThanOriginal ? 'warn' : 'ok'}>Measured: {kb(it.result.bytesBefore)} to {kb(it.result.bytesAfter)} ({it.result.savedPct >= 0 ? `${it.result.savedPct}% smaller` : `${Math.abs(it.result.savedPct)}% larger, keep the original`}). Location and camera metadata removed.</Notice>}
            {it.error && <Notice tone="warn">{it.error}</Notice>}
          </div>
        )
      })}
    </div>
  )
}
