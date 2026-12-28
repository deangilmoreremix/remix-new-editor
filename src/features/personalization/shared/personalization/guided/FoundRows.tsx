'use client'
/**
 * The two building blocks of the modern "What we found" card: a row (the value, a quiet "Found on host · page"
 * line, and a ghost Use button) and a group (one small label, then its rows). No boxes inside boxes.
 */
import { useState, type ReactNode } from 'react'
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

/** A correction the customer can make by hand to this row's words. `edited` shows it already differs from the website. */
export interface FoundRowEdit { value: string; label: string; edited?: boolean; onSave: (next: string) => void }

export function FoundRow({
  value, note, sourceUrl, actions = [], edit,
}: {
  value: ReactNode
  /** Quiet extra line: price as published, validity, intent… */
  note?: string
  sourceUrl?: string
  actions?: FoundRowAction[]
  edit?: FoundRowEdit
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const save = () => { edit?.onSave(draft); setEditing(false) }
  return (
    <li style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: `1px solid ${C.border}` }}>
      <div style={{ minWidth: 0 }}>
        {editing && edit ? (
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              autoFocus
              aria-label={`Edit ${edit.label}`}
              data-testid="found-row-edit-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false) }}
              style={{ flex: '1 1 220px', minWidth: 0, fontSize: 13, padding: '4px 8px', borderRadius: 8, border: `1px solid ${C.cyanBorder}`, background: 'transparent', color: C.text }}
            />
            <button type="button" data-testid="found-row-edit-save" onClick={save} style={ghost(true)}>Save</button>
            <button type="button" onClick={() => setEditing(false)} style={ghost(false)}>Cancel</button>
          </div>
        ) : (
          <div style={{ color: C.text, fontSize: 13, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{value}</div>
        )}
        {(note || sourceUrl || edit?.edited) && (
          <div style={{ color: C.muted2, fontSize: 11, marginTop: 2, overflowWrap: 'anywhere' }}>
            {edit?.edited ? <strong style={{ color: C.cyan, fontWeight: 700 }}>edited by you{note || sourceUrl ? ' · ' : ''}</strong> : null}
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
      {(actions.length > 0 || (edit && !editing)) && (
        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
          {edit && !editing && (
            <button type="button" data-testid="found-row-edit" aria-label={`Edit ${edit.label}`} onClick={() => { setDraft(edit.value); setEditing(true) }} style={ghost(false)}>Edit</button>
          )}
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
