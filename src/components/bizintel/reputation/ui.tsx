import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react'

/** Dark-surface primitives shared by the reputation and content panels. Buttons are outline-only. */
export const DEFAULT_ACCENT = '#22d3ee'

export const surface: CSSProperties = { background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 12, padding: 16, color: '#e5e7eb' }
export const muted: CSSProperties = { color: 'rgba(229,231,235,0.65)', fontSize: 13 }

export function btnStyle(accent: string, active = false): CSSProperties {
  return { background: 'transparent', border: `1px solid ${active ? accent : 'rgba(255,255,255,0.25)'}`, color: active ? accent : '#e5e7eb', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' }
}

export function Btn({ accent = DEFAULT_ACCENT, active, children, ...rest }: { accent?: string; active?: boolean; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'style'>) {
  return <button type="button" {...rest} style={{ ...btnStyle(accent, active), ...(rest.disabled ? { opacity: 0.5, cursor: 'not-allowed' } : null) }}>{children}</button>
}

export function Tabs<T extends string>({ tabs, value, onChange, accent = DEFAULT_ACCENT, label }: { tabs: Array<{ id: T; label: string }>; value: T; onChange: (id: T) => void; accent?: string; label: string }) {
  return (
    <div role="tablist" aria-label={label} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
      {tabs.map((t) => (
        <button key={t.id} type="button" role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)} style={btnStyle(accent, value === t.id)}>{t.label}</button>
      ))}
    </div>
  )
}

export function Badge({ children, accent = DEFAULT_ACCENT, tone }: { children: ReactNode; accent?: string; tone?: 'good' | 'bad' | 'warn' | 'plain' }) {
  const color = tone === 'good' ? '#4ade80' : tone === 'bad' ? '#f87171' : tone === 'warn' ? '#fbbf24' : accent
  return <span style={{ display: 'inline-block', border: `1px solid ${color}`, color, borderRadius: 999, padding: '1px 8px', fontSize: 11, marginRight: 6 }}>{children}</span>
}

export const inputStyle: CSSProperties = { background: 'rgba(0,0,0,0.35)', border: '1px solid rgba(255,255,255,0.18)', color: '#f3f4f6', borderRadius: 8, padding: '6px 10px', fontSize: 13, width: '100%', boxSizing: 'border-box' }
