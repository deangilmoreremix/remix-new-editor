import { useEffect, useMemo, useState } from 'react'
import * as Icons from 'lucide-react'
import { C, badgeStyle, chipStyle, hintStyle, inputStyle, labelStyle, panelStyle, secondaryButtonStyle } from './tokens'
import { PERSONALIZATION_CATEGORIES, featureAvailability, searchFeatures, type DeviceCaps, type PersonalizationFeature } from '../registry/personalizationTypes'
import { toggleFeature, useSelectedFeatures } from '../registry/selectionStore'
import { probeEnvironment } from '../../../../../cinegen/lib/local-ai/capabilities'

const iconFor = (name: string) => (Icons as unknown as Record<string, React.ComponentType<{ size?: number; color?: string; 'aria-hidden'?: boolean }>>)[name] ?? Icons.Sparkles

/** Probe once per page load, only when a picker is actually opened (never when the modal merely opens). */
let probe: Promise<DeviceCaps> | null = null
function probeDevice(): Promise<DeviceCaps> {
  probe ??= probeEnvironment().then((p) => ({ hasWasm: p.hasWasm, hasWebGpu: p.hasWebGpu, hasIndexedDb: p.hasIndexedDb })).catch(() => ({ hasWasm: false, hasWebGpu: false, hasIndexedDb: false }))
  return probe
}

const PROCESSING_LABEL = { local: 'Free · local', premium: 'Premium AI', both: 'Local or premium' } as const

/**
 * "What do you want to personalize?" Searchable, expandable categories (the 13 from the registry). Several can be ticked at once; the choice is
 * shared by Simple and Advanced mode. Each feature says where it runs (free in this browser vs your existing premium provider) and, when it
 * cannot be turned on here, why. Premium features only show a badge: choosing one never spends credits by itself.
 */
export function PersonalizationTypePicker({ sourceKey }: { sourceKey: string }): React.JSX.Element {
  const selected = useSelectedFeatures(sourceKey)
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['voice']))
  const [device, setDevice] = useState<DeviceCaps | null>(null)

  useEffect(() => { if (open && !device) void probeDevice().then(setDevice) }, [open, device])

  const results = useMemo(() => searchFeatures(query), [query])
  const matching = useMemo(() => new Set(results.map((r) => r.feature.id)), [results])
  const searching = query.trim().length > 0

  const toggleCat = (id: string) => setExpanded((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })

  const row = (f: PersonalizationFeature) => {
    const a = device ? featureAvailability(f, device) : { selectable: f.status !== 'planned' }
    const on = selected.includes(f.id)
    const tone = f.processing === 'premium' ? 'cyan' : f.processing === 'local' ? 'green' : 'muted'
    return (
      <li key={f.id} data-testid={`ptype-${f.id}`} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '4px 0', opacity: a.selectable ? 1 : 0.6 }}>
        <input type="checkbox" id={`ptype-cb-${f.id}`} data-testid={`ptype-cb-${f.id}`} checked={on} disabled={!a.selectable} onChange={() => { if (a.selectable) toggleFeature(sourceKey, f.id) }} style={{ marginTop: 3, accentColor: C.cyan }} />
        <label htmlFor={`ptype-cb-${f.id}`} title={f.tooltip} style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 1, cursor: a.selectable ? 'pointer' : 'not-allowed' }}>
          <span style={{ fontSize: 12, color: C.text, fontWeight: 600, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
            {f.label}
            {f.status !== 'planned' && <span style={badgeStyle(tone)}>{PROCESSING_LABEL[f.processing]}</span>}
            {f.status === 'experimental' && <span style={badgeStyle('muted')}>Experimental</span>}
            {f.status === 'planned' && <span style={badgeStyle('muted')}>Coming later</span>}
          </span>
          <span style={hintStyle}>{f.tooltip}</span>
          {!a.selectable && a.reason && <span data-testid={`ptype-why-${f.id}`} style={{ ...hintStyle, color: '#fcd34d' }}>{a.reason}</span>}
        </label>
      </li>
    )
  }

  return (
    <div data-testid="ptype-picker" style={{ ...panelStyle, padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <Icons.SlidersHorizontal size={14} color={C.cyan} aria-hidden />
        <button type="button" data-testid="ptype-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)} style={{ ...secondaryButtonStyle, minHeight: 28, fontSize: 11, padding: '0 10px', flex: 1, textAlign: 'left' }}>
          What to personalize {selected.length ? `· ${selected.length} selected` : ''}
        </button>
      </div>
      {open && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label style={labelStyle} htmlFor="ptype-search">Search features</label>
          <input id="ptype-search" data-testid="ptype-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="logo, spoken name, lip sync…" style={{ ...inputStyle, minHeight: 28, fontSize: 12 }} />
          {PERSONALIZATION_CATEGORIES.map((cat) => {
            const feats = cat.features.filter((f) => !searching || matching.has(f.id))
            if (!feats.length) return null
            const isOpen = searching || expanded.has(cat.id)
            const count = cat.features.filter((f) => selected.includes(f.id)).length
            const Icon = iconFor(cat.icon)
            return (
              <section key={cat.id} data-testid={`pcat-${cat.id}`} style={{ border: `1px solid ${C.border}`, borderRadius: 8, padding: '4px 8px' }}>
                <button type="button" data-testid={`pcat-toggle-${cat.id}`} aria-expanded={isOpen} onClick={() => toggleCat(cat.id)} style={{ ...chipStyle(count > 0), display: 'flex', alignItems: 'center', gap: 8, width: '100%', minHeight: 30, background: 'transparent', border: 'none', textAlign: 'left' }}>
                  <Icon size={14} color={C.cyan} aria-hidden />
                  <span style={{ flex: 1, fontSize: 12, fontWeight: 700 }}>{cat.label}</span>
                  {count > 0 && <span style={badgeStyle('cyan')}>{count}</span>}
                </button>
                {isOpen && <><div style={{ ...hintStyle, marginLeft: 22 }}>{cat.summary}</div><ul style={{ listStyle: 'none', margin: '4px 0 4px 22px', padding: 0 }}>{feats.map(row)}</ul></>}
              </section>
            )
          })}
          {searching && results.length === 0 && <div style={hintStyle}>Nothing matches “{query}”.</div>}
          {!device && <div style={hintStyle}>Checking what this browser can run…</div>}
        </div>
      )}
    </div>
  )
}
