import React, { useEffect, useMemo, useRef, useState } from 'react'
import { X, Search } from 'lucide-react'
import { C } from './guided/tokens'
// The feature inventory: the same rows that write the hover cards, so the drawer and the tooltips cannot drift apart.
import { MODAL_FEATURES } from '../../help/modalFeatures.js'

interface FeatureRow {
  key: string
  area: string
  group: string
  label: string
  summary: string
  what: string
}

/** Drawer sections in the order a person works through the window. */
const SECTIONS: { area: string; title: string; step?: 1 | 2 | 3 | 4; advanced?: boolean }[] = [
  { area: 'step1', title: 'Step 1: Find your business', step: 1 },
  { area: 'step2', title: 'Step 2: Choose and check your video', step: 2 },
  { area: 'step3', title: 'Step 3: Personalize', step: 3 },
  { area: 'step4', title: 'Step 4: Preview and approve', step: 4 },
  { area: 'result', title: 'After you create your video' },
  { area: 'advanced', title: 'Advanced Editing', advanced: true },
  { area: 'editor', title: 'Layer editor' },
  { area: 'header', title: 'Window controls' },
]

/** "Free" or "Uses credits", read from the copy so a feature's cost is stated once, where its description is written. */
export function costOf(row: Pick<FeatureRow, 'summary' | 'what'>): 'credits' | 'free' | null {
  const text = `${row.summary} ${row.what}`
  if (/uses? (your )?(account )?credits?|costs? credits?|spends? credits?/i.test(text)) return 'credits'
  if (/\bfree\b/i.test(text)) return 'free'
  return null
}

/** Rows that match a search, grouped into the drawer's sections. Exported so it can be tested without rendering. */
export function groupFeatures(rows: FeatureRow[], query: string) {
  const q = query.trim().toLowerCase()
  const match = (r: FeatureRow) => !q || `${r.label} ${r.summary} ${r.what}`.toLowerCase().includes(q)
  return SECTIONS.map((s) => ({ ...s, rows: rows.filter((r) => r.area === s.area && match(r)) })).filter((s) => s.rows.length > 0)
}

export interface HelpDrawerProps {
  open: boolean
  onClose: () => void
  /** The step the person is on, so its section opens first. */
  currentStep: number
  inAdvanced: boolean
  /** Jump to a step (Simple Mode) or to Advanced Editing. */
  onShow: (target: { step?: 1 | 2 | 3 | 4; advanced?: boolean }) => void
}

/** A side panel listing everything the personalization window can do, in plain words, with where to find each thing. */
export function HelpDrawer({ open, onClose, currentStep, inAdvanced, onShow }: HelpDrawerProps): React.JSX.Element | null {
  const [query, setQuery] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)
  const rows = MODAL_FEATURES as FeatureRow[]
  const sections = useMemo(() => {
    const grouped = groupFeatures(rows, query)
    if (query.trim()) return grouped
    // Open on the part of the window the person is in.
    const here = inAdvanced ? 'advanced' : `step${Math.min(4, Math.max(1, currentStep))}`
    return [...grouped].sort((a, b) => Number(b.area === here) - Number(a.area === here))
  }, [rows, query, currentStep, inAdvanced])

  useEffect(() => {
    if (!open) return
    searchRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose() }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  if (!open) return null
  return (
    <aside
      role="complementary"
      aria-label="What this window can do"
      data-testid="pz-help-drawer"
      className="fixed top-0 right-0 bottom-0 z-[260] flex flex-col"
      style={{ width: 'min(420px, 100vw)', background: '#0e0e0e', borderLeft: `1px solid ${C.border}`, boxShadow: '-12px 0 40px rgba(0,0,0,.5)' }}
    >
      <div className="flex items-center gap-2" style={{ padding: '14px 16px', borderBottom: `1px solid ${C.border}` }}>
        <div className="flex-1 min-w-0">
          <div style={{ color: C.text, fontSize: 14, fontWeight: 800 }}>What this window can do</div>
          <div style={{ color: C.muted, fontSize: 11 }}>Every feature, in the order you use it.</div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close help" data-help="close help" className="w-[34px] h-[34px] rounded-[10px] flex items-center justify-center" style={{ background: 'transparent', border: 0, color: C.muted, cursor: 'pointer' }}>
          <X size={16} />
        </button>
      </div>
      <label className="flex items-center gap-2" style={{ margin: '10px 16px', padding: '0 10px', border: `1px solid ${C.border}`, borderRadius: 10, minHeight: 36 }}>
        <Search size={14} color={C.muted} aria-hidden />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search features, e.g. captions"
          aria-label="Search features"
          style={{ flex: 1, background: 'transparent', border: 0, outline: 0, color: C.text, fontSize: 12 }}
        />
      </label>
      <div className="flex-1 overflow-y-auto" style={{ padding: '0 16px 20px' }}>
        {sections.length === 0 && <p style={{ color: C.muted, fontSize: 12 }}>Nothing matches “{query}”.</p>}
        {sections.map((s) => (
          <section key={s.area} data-testid={`pz-help-section-${s.area}`} style={{ marginTop: 14 }}>
            <div className="flex items-center gap-2" style={{ marginBottom: 6 }}>
              <h3 style={{ margin: 0, flex: 1, color: C.cyan, fontSize: 11, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.05em' }}>{s.title}</h3>
              {(s.step || s.advanced) && (
                <button
                  type="button"
                  data-testid={`pz-help-show-${s.area}`}
                  onClick={() => onShow({ step: s.step, advanced: s.advanced })}
                  style={{ background: 'transparent', border: `1px solid ${C.border}`, borderRadius: 8, color: C.text, fontSize: 10, fontWeight: 700, padding: '3px 8px', cursor: 'pointer' }}
                >
                  Show me
                </button>
              )}
            </div>
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {s.rows.map((r) => {
                const cost = costOf(r)
                return (
                  <li key={r.key} data-testid="pz-help-feature" style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,.03)', border: `1px solid ${C.border}` }}>
                    <div className="flex items-center gap-2">
                      <span style={{ color: C.text, fontSize: 12, fontWeight: 700, flex: 1 }}>{r.label}</span>
                      {cost && (
                        <span style={{ fontSize: 9, fontWeight: 800, textTransform: 'uppercase', color: cost === 'credits' ? '#fcd34d' : C.cyan }}>
                          {cost === 'credits' ? 'Uses credits' : 'Free'}
                        </span>
                      )}
                    </div>
                    <div style={{ color: C.text, fontSize: 11, marginTop: 2 }}>{r.summary}</div>
                    {r.what && <div style={{ color: C.muted, fontSize: 11, marginTop: 2 }}>{r.what}</div>}
                  </li>
                )
              })}
            </ul>
          </section>
        ))}
      </div>
    </aside>
  )
}
