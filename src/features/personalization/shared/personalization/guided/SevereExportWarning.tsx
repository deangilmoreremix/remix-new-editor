'use client'

import { useState } from 'react'
import type { QualityIssue } from '../preview/placement'
import type { LayoutQualityState } from './useLayoutQuality'
import { C, hintStyle, secondaryButtonStyle } from './tokens'

/** True when "Apply all safe corrections" has something it can do for this issue. */
export function issueHasSafeFix(issue: QualityIssue, quality: Pick<LayoutQualityState, 'canFixIssue'>): boolean {
  if (!issue.layerId) return false
  return Boolean(issue.fixable || quality.canFixIssue?.(issue))
}

/**
 * The pre-export warning for severe layout problems. "Apply all safe corrections" does NOT close it: the warning stays for as long as a
 * severe issue is left (the parent renders it only while `severe` is not empty), and after the click it names every issue that has no safe
 * correction, so the customer knows what only they can fix (or confirm with "Render anyway").
 */
export function SevereExportWarning({ severe, quality, onRenderAnyway, testIdPrefix }: {
  severe: QualityIssue[]
  quality: Pick<LayoutQualityState, 'applyAllSafe' | 'canFixIssue'>
  onRenderAnyway: () => void
  testIdPrefix: string
}): React.JSX.Element {
  const [tried, setTried] = useState(false)
  const unfixable = severe.filter((i) => !issueHasSafeFix(i, quality))
  return (
    <div data-testid={`${testIdPrefix}-severe-warning`} role="alert" style={{ ...hintStyle, color: '#fcd34d', border: `1px solid ${C.border}`, borderRadius: 8, padding: 10, display: 'flex', flexDirection: 'column', gap: 6, marginTop: 8 }}>
      <strong style={{ fontWeight: 800 }}>{severe.length} layout problem{severe.length === 1 ? '' : 's'} may show in the finished video:</strong>
      <ul style={{ margin: 0, paddingLeft: 16 }}>
        {severe.slice(0, 5).map((i, n) => (
          <li key={`${i.code}-${n}`} data-testid={`${testIdPrefix}-severe-issue`} data-unfixable={issueHasSafeFix(i, quality) ? undefined : 'true'}>
            {i.message}{!issueHasSafeFix(i, quality) ? ' (no safe automatic correction)' : ''}
          </li>
        ))}
      </ul>
      {tried && unfixable.length > 0 && (
        <p data-testid={`${testIdPrefix}-severe-unfixable`} style={{ ...hintStyle, margin: 0, color: C.danger }}>
          {unfixable.length} of {severe.length} could not be fixed automatically: {unfixable.slice(0, 3).map((i) => i.message).join(' ')} Change it by hand, or choose Render anyway.
        </p>
      )}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {quality.applyAllSafe && (
          <button type="button" data-testid={`${testIdPrefix}-severe-fix`} onClick={() => { quality.applyAllSafe?.(); setTried(true) }} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Apply all safe corrections</button>
        )}
        <button type="button" data-testid={`${testIdPrefix}-severe-anyway`} onClick={onRenderAnyway} style={{ ...secondaryButtonStyle, minHeight: 30, fontSize: 11 }}>Render anyway</button>
      </div>
    </div>
  )
}
