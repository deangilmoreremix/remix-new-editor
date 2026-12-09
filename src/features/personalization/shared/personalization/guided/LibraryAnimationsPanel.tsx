'use client'

import { useEffect, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useDemoPersonalize } from '../DemoPersonalizeProvider'
import { LIBRARY_ANIMATION_GROUPS, MAX_LIBRARY_ANIMATIONS } from '../preview/libraryAnimations'
import { C, hintStyle, inputStyle, labelStyle, secondaryButtonStyle } from './tokens'

interface PickItem {
  id: string
  title: string
  group: string
  textKeys: Array<{ key: string; label: string }>
}

/**
 * Animations from the Timeline Editor library (lower thirds first), added over the personalized video. They run in the
 * timeline's own sandboxed frames in the browser, so adding and exporting them is free: no server, sign-in or credits.
 */
export function LibraryAnimationsPanel(): React.JSX.Element | null {
  const { previewSettings, addLibraryAnimation, removeLibraryAnimation, updateLibraryAnimation } = useDemoPersonalize()
  const [items, setItems] = useState<PickItem[] | null>(null)
  const [query, setQuery] = useState('')

  // The library catalog is large, so it is only loaded when this panel opens.
  useEffect(() => {
    let cancelled = false
    void import('../../../../../cinegen/lib/hyperframes/overlay').then(({ hyperframesItems, hfGroupOf }) => {
      if (cancelled) return
      setItems(
        hyperframesItems()
          .filter((i) => LIBRARY_ANIMATION_GROUPS.includes(hfGroupOf(i)))
          .map((i) => ({
            id: i.id,
            title: i.title,
            group: hfGroupOf(i),
            textKeys: i.editables.filter((e) => e.type === 'text').map((e) => ({ key: e.key, label: e.label || e.key })),
          })),
      )
    })
    return () => {
      cancelled = true
    }
  }, [])

  const added = previewSettings.libraryAnimations ?? []
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (items ?? []).filter((i) => !q || i.title.toLowerCase().includes(q) || i.id.toLowerCase().includes(q))
  }, [items, query])
  const keysFor = (blockId: string) => items?.find((i) => i.id === blockId)?.textKeys ?? []
  const full = added.length >= MAX_LIBRARY_ANIMATIONS
  const fps = previewSettings.fps > 0 ? previewSettings.fps : 30

  return (
    <section aria-label="Library animations" data-testid="library-animations-panel" style={{ marginTop: 12 }}>
      <h4 style={{ ...labelStyle, margin: 0 }}>Animation library</h4>
      <p style={{ ...hintStyle, margin: '2px 0 8px' }}>
        Lower thirds from the Timeline Editor library, drawn over your video. Free: rendered in your browser.
      </p>

      {added.length > 0 ? (
        <ul style={{ listStyle: 'none', margin: '0 0 8px', padding: 0, display: 'grid', gap: 6 }}>
          {added.map((a) => (
            <li key={a.id} data-testid="library-animation-added" style={{ border: `1px solid ${C.border ?? '#e4e4e7'}`, borderRadius: 8, padding: 8, display: 'grid', gap: 6 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{a.title}</strong>
                <button type="button" aria-label={`Remove ${a.title}`} style={{ ...secondaryButtonStyle, padding: '2px 6px' }} onClick={() => removeLibraryAnimation(a.id)}>
                  <Trash2 size={14} />
                </button>
              </div>
              {keysFor(a.blockId).map(({ key, label }) => (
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
            </li>
          ))}
        </ul>
      ) : null}

      <input type="search" aria-label="Search library animations" placeholder="Search lower thirds" style={{ ...inputStyle, marginBottom: 6 }} value={query} onChange={(e) => setQuery(e.target.value)} />
      {items === null ? <p style={hintStyle}>Loading the library…</p> : null}
      {full ? <p style={hintStyle}>You can add up to {MAX_LIBRARY_ANIMATIONS} library animations.</p> : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
        {shown.map((i) => (
          <button key={i.id} type="button" data-testid="library-animation-add" disabled={full} style={secondaryButtonStyle} onClick={() => void addLibraryAnimation(i.id)}>
            + {i.title}
          </button>
        ))}
      </div>
    </section>
  )
}
