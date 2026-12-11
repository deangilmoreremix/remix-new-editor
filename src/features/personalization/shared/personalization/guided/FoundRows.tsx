'use client'
/**
 * The two building blocks of the modern "What we found" card: a row (the value, a quiet "Found on host · page"
 * line, and a ghost Use button) and a group (one small label, then its rows). No boxes inside boxes.
 */
import type { ReactNode } from 'react'
import { C, labelStyle } from './tokens'
import { displayHost, displayUrl } from '../displayUrl'

export function FoundGroup({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <section style={{ marginTop: 18 }}>
      <div style={{ ...labelStyle, marginBottom: 4 }}>
        {title}
        {typeof count === 'number' ? <span style={{ color: C.muted2, fontWeight: 600 }}> · {count}</span> : null}
      </div>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{children}</ul>
    </section>
  )
}

const ghost = (on: boolean) => ({
  border: `1px solid ${on ? C.cyanBorder : C.border}`,
  borderRadius: 9,
  padding: '4px 12px',
  minHeight: 30,
  fontSize: 12,
  fontWeight: 700,
  background: on ? C.cyanSoft : 'transparent',
  color: on ? C.cyan : C.text,
  cursor: 'pointer',
  flexShrink: 0,
} as const)

export interface FoundRowAction { label: string; doneLabel?: string; done?: boolean; onClick: () => void; ariaLabel: string; testId?: string }

export function FoundRow({
  value, note, sourceUrl, actions = [],
}: {
  value: ReactNode
  /** Quiet extra line: price as published, validity, intent… */
  note?: string
  sourceUrl?: string
  actions?: FoundRowAction[]
}) {
  return (
    <li style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ color: C.text, fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{value}</div>
        {(note || sourceUrl) && (
          <div style={{ color: C.muted2, fontSize: 11, marginTop: 2, overflowWrap: 'anywhere' }}>
            {note}
            {note && sourceUrl ? ' · ' : ''}
            {sourceUrl && (
              <a href={sourceUrl} target="_blank" rel="noopener noreferrer" title={sourceUrl} style={{ color: C.muted2, textDecoration: 'underline', textUnderlineOffset: 2 }}>
                Found on {displayHost(sourceUrl)}{displayUrl(sourceUrl).includes('/') ? ` · ${displayUrl(sourceUrl).split('/').slice(1).join('/')}` : ''}
              </a>
            )}
          </div>
        )}
      </div>
      {actions.length > 0 && (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {actions.map((a) => (
            <button key={a.ariaLabel} type="button" data-testid={a.testId} aria-label={a.ariaLabel} aria-pressed={a.doneLabel ? Boolean(a.done) : undefined} onClick={a.onClick} style={ghost(Boolean(a.done))}>
              {a.done && a.doneLabel ? a.doneLabel : a.label}
            </button>
          ))}
        </div>
      )}
    </li>
  )
}

/** A plain "nothing here" line: calm, never an error. */
export function FoundEmpty({ children }: { children: ReactNode }) {
  return <p style={{ margin: '14px 0 0', color: C.muted, fontSize: 12, lineHeight: 1.55 }}>{children}</p>
}
