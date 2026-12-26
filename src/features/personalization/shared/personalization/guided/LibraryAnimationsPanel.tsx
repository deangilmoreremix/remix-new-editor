'use client'

import { useEffect, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { MAX_LIBRARY_ANIMATIONS, placementOf, resolveLibraryItem } from '../preview/libraryAnimations'
import type { LibraryPlacement } from '../preview/libraryAnimations'
import { libraryCompat, libraryCompatText } from '../preview/libraryCompat'
import { C, hintStyle, inputStyle, labelStyle, secondaryButtonStyle } from './tokens'
import groupLabels from '../../../../../data/libraryGroupLabels.json'

interface PickItem {
  id: string
  name: string
  group: string
  /** `overlay` sits over the video; `standalone` is full-frame and plays before or after it. */
  mode: 'overlay' | 'standalone'
  poster: string
}

interface TextKey {
  key: string
  label: string
}

const PAGE = 48
const labelFor = (group: string): string => (groupLabels as Record<string, string>)[group] ?? group
const PLACEMENT_LABEL: Record<LibraryPlacement, string> = { overlay: 'Over your video', intro: 'Intro: plays before your video', outro: 'Outro: plays after your video' }

/**
 * The whole animation library, by category, for the personalized video. Items made to sit over a video (lower thirds, headlines,
 * callouts...) are drawn over it; full-frame ones (scenes, charts, code, backgrounds...) are added as an intro or outro, so they
 * never cover it. They run in the browser, so adding and exporting them is free: no server, sign-in or credits.
 */
export function LibraryAnimationsPanel(): React.JSX.Element | null {
  const { previewSettings, addLibraryAnimation, removeLibraryAnimation, updateLibraryAnimation } = useDemoPersonalize()
  const [items, setItems] = useState<PickItem[] | null>(null)
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState('all')
  const [limit, setLimit] = useState(PAGE)
  // An add downloads the item first: only one at a time, and a failure is shown, never swallowed.
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState<string | null>(null)
  const addItem = async (id: string, placement: 'overlay' | 'intro' | 'outro') => {
    if (adding) return
    setAdding(true)
    setAddError(null)
    try {
      await addLibraryAnimation(id, placement)
    } catch {
      setAddError('That animation could not be loaded. Check your connection and try again.')
    } finally {
      setAdding(false)
    }
  }
  const [textKeys, setTextKeys] = useState<Record<string, TextKey[]>>({})

  // The library list is large, so it is only loaded when this panel opens.
  const [loadFailed, setLoadFailed] = useState(false)
  const [loadTry, setLoadTry] = useState(0)
  useEffect(() => {
    let cancelled = false
    setLoadFailed(false)
    void import('../../../../../data/libraryDesigns.json').then((m) => {
      if (cancelled) return
      setItems((m.default as PickItem[]).map(({ id, name, group: g, mode, poster }) => ({ id, name, group: g, mode, poster })))
    }).catch(() => {
      // A failed chunk (stale deploy, flaky network) must not leave the panel on "Loading…" for ever.
      if (!cancelled) setLoadFailed(true)
    })
    return () => {
      cancelled = true
    }
  }, [loadTry])

  const added = previewSettings.libraryAnimations ?? []

  // The editable text fields of what is already added come from the library item itself.
  const addedIds = added.map((a) => a.blockId).join('|')
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const next: Record<string, TextKey[]> = {}
      for (const blockId of new Set(addedIds.split('|').filter(Boolean))) {
        // One item that cannot be resolved must not take the others' text fields with it.
        const item = await resolveLibraryItem(blockId).catch(() => null)
        if (item) next[blockId] = item.editables.filter((e) => e.type === 'text').map((e) => ({ key: e.key, label: e.label || e.key }))
      }
      if (!cancelled) setTextKeys(next)
    })()
    return () => {
      cancelled = true
    }
  }, [addedIds])

  const groups = useMemo(() => {
    const counts = new Map<string, number>()
    for (const i of items ?? []) counts.set(i.group, (counts.get(i.group) ?? 0) + 1)
    return [...counts.entries()].map(([id, n]) => ({ id, n, label: labelFor(id) }))
  }, [items])

  const matching = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (items ?? []).filter((i) => (group === 'all' || i.group === group) && (!q || i.name.toLowerCase().includes(q) || i.id.toLowerCase().includes(q)))
  }, [items, query, group])
  const shown = matching.slice(0, limit)

  const full = added.length >= MAX_LIBRARY_ANIMATIONS
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30

  return (
    <section aria-label="Library animations" data-testid="library-animations-panel" style={{ marginTop: 12 }}>
      <h4 style={{ ...labelStyle, margin: 0 }}>Animation library</h4>
      <p style={{ ...hintStyle, margin: '2px 0 8px' }}>
        Animations for your video, by category. Most are drawn over your video; full-frame ones play before or after it. Free: rendered in your browser.
      </p>

      {added.length > 0 ? (
        <ul style={{ listStyle: 'none', margin: '0 0 8px', padding: 0, display: 'grid', gap: 6 }}>
          {added.map((a) => {
            const placement = placementOf(a)
            return (
              <li key={a.id} data-testid="library-animation-added" style={{ border: `1px solid ${C.border ?? '#e4e4e7'}`, borderRadius: 8, padding: 8, display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <strong style={{ fontSize: 13 }}>{a.title}</strong>
                  <button type="button" aria-label={`Remove ${a.title}`} style={{ ...secondaryButtonStyle, padding: '2px 6px' }} onClick={() => removeLibraryAnimation(a.id)}>
                    <Trash2 size={14} />
                  </button>
                </div>
                <p style={{ ...hintStyle, margin: 0 }}>{PLACEMENT_LABEL[placement]}</p>
                {libraryCompatText(libraryCompat(a.blockId)) ? <p data-testid="library-added-compat" role="status" style={{ ...hintStyle, margin: 0, color: '#f59e0b' }}>{libraryCompatText(libraryCompat(a.blockId))}</p> : null}
                {(textKeys[a.blockId] ?? []).map(({ key, label }) => (
                  <label key={key} style={{ display: 'grid', gap: 2, fontSize: 12 }}>
                    {label}
                    <input
                      type="text"
                      style={inputStyle}
                      value={String(a.props[key] ?? '')}
                      onChange={(e) => updateLibraryAnimation(a.id, { props: { [key]: e.target.value } })}
                    />
                  </label>
                ))}
                {placement === 'overlay' ? (
                  <label style={{ display: 'grid', gap: 2, fontSize: 12 }}>
                    Starts at (seconds)
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      style={inputStyle}
                      value={Math.round((a.startFrame / fps) * 10) / 10}
                      onChange={(e) => updateLibraryAnimation(a.id, { startFrame: Math.max(0, Math.round((Number(e.target.value) || 0) * fps)) })}
                    />
                  </label>
                ) : (
                  <label style={{ display: 'grid', gap: 2, fontSize: 12 }}>
                    Plays
                    <select aria-label="Animation placement" style={inputStyle} value={placement} onChange={(e) => updateLibraryAnimation(a.id, { placement: e.target.value as LibraryPlacement })}>
                      <option value="intro">Before your video</option>
                      <option value="outro">After your video</option>
                    </select>
                  </label>
                )}
              </li>
            )
          })}
        </ul>
      ) : null}

      <input
        type="search"
        aria-label="Search library animations"
        placeholder="Search animations"
        style={{ ...inputStyle, marginBottom: 6 }}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value)
          setLimit(PAGE)
        }}
      />
      <div role="group" aria-label="Animation categories" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
        {[{ id: 'all', label: 'All', n: items?.length ?? 0 }, ...groups].map((g) => (
          <button
            key={g.id}
            type="button"
            data-testid="library-group"
            aria-pressed={group === g.id}
            style={{ ...secondaryButtonStyle, fontWeight: group === g.id ? 700 : 400 }}
            onClick={() => {
              setGroup(g.id)
              setLimit(PAGE)
            }}
          >
            {g.label} ({g.n})
          </button>
        ))}
      </div>
      {items === null && !loadFailed ? <p style={hintStyle}>Loading the library…</p> : null}
      {items === null && loadFailed ? (
        <p role="alert" data-testid="library-load-failed" style={{ ...hintStyle, color: C.danger }}>
          The animation library could not be loaded.{' '}
          <button type="button" onClick={() => setLoadTry((n) => n + 1)} style={{ ...secondaryButtonStyle, minHeight: 24, fontSize: 10, padding: '0 8px' }}>Try again</button>
        </p>
      ) : null}
      {full ? <p style={hintStyle}>You can add up to {MAX_LIBRARY_ANIMATIONS} library animations.</p> : null}
      {addError ? <p role="alert" data-testid="library-add-error" style={{ ...hintStyle, color: C.danger }}>{addError}</p> : null}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
        {shown.map((i) => {
          const compat = libraryCompat(i.id)
          const compatText = libraryCompatText(compat)
          const blocked = compat.status === 'fail'
          return (
          <div key={i.id} data-testid="library-card" data-compat={compat.status} style={{ border: `1px solid ${C.border ?? '#e4e4e7'}`, borderRadius: 8, overflow: 'hidden', display: 'grid' }}>
            <img src={i.poster} alt="" loading="lazy" decoding="async" style={{ width: '100%', aspectRatio: '16 / 9', objectFit: 'cover', background: '#000' }} />
            <div style={{ padding: 6, display: 'grid', gap: 4 }}>
              <strong style={{ fontSize: 12 }}>{i.name}</strong>
              <span style={{ ...hintStyle, margin: 0 }}>
                {labelFor(i.group)}
                {i.mode === 'standalone' ? ' · full frame' : ''}
              </span>
              {compatText ? <span data-testid="library-card-compat" role="note" style={{ ...hintStyle, margin: 0, color: blocked ? C.danger : '#f59e0b' }}>{compatText}</span> : null}
              {i.mode === 'overlay' ? (
                <button type="button" data-testid="library-animation-add" data-help="add animation" disabled={full || adding || blocked} style={secondaryButtonStyle} onClick={() => void addItem(i.id, 'overlay')}>
                  + Add
                </button>
              ) : (
                <div style={{ display: 'flex', gap: 4 }}>
                  <button type="button" data-testid="library-animation-add-intro" data-help="add as intro" disabled={full || adding || blocked} style={secondaryButtonStyle} onClick={() => void addItem(i.id, 'intro')}>
                    + Intro
                  </button>
                  <button type="button" data-testid="library-animation-add-outro" data-help="add as outro" disabled={full || adding || blocked} style={secondaryButtonStyle} onClick={() => void addItem(i.id, 'outro')}>
                    + Outro
                  </button>
                </div>
              )}
            </div>
          </div>
          )
        })}
      </div>
      {matching.length > shown.length ? (
        <button type="button" data-testid="library-show-more" data-help="show more animations" style={{ ...secondaryButtonStyle, marginTop: 8 }} onClick={() => setLimit((n) => n + PAGE)}>
          Show more ({matching.length - shown.length} left)
        </button>
      ) : null}
    </section>
  )
}
