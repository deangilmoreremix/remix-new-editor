/** Small shared bits for the visual asset panels: dark surface, outline-only buttons, accent from a prop. */
import React from 'react'

export const surface: React.CSSProperties = { background: '#0b0f14', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: 16, font: '14px/1.45 system-ui, sans-serif' }
export const input: React.CSSProperties = { background: '#111827', color: '#e5e7eb', border: '1px solid rgba(255,255,255,0.18)', borderRadius: 8, padding: '6px 10px', font: 'inherit', width: '100%', boxSizing: 'border-box' }
export const labelStyle: React.CSSProperties = { display: 'block', fontSize: 12, color: '#9ca3af', margin: '10px 0 4px' }

export function OutlineButton({ accent, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { accent: string }) {
  return <button type="button" {...rest} style={{ background: 'transparent', color: accent, border: `1px solid ${accent}`, borderRadius: 8, padding: '6px 14px', font: 'inherit', cursor: rest.disabled ? 'not-allowed' : 'pointer', opacity: rest.disabled ? 0.45 : 1, ...rest.style }}>{children}</button>
}

export function Notice({ tone, children }: { tone: 'warn' | 'info' | 'ok'; children: React.ReactNode }) {
  const c = tone === 'warn' ? '#fbbf24' : tone === 'ok' ? '#34d399' : '#9ca3af'
  return <div style={{ borderLeft: `3px solid ${c}`, padding: '4px 10px', margin: '6px 0', color: '#d1d5db' }}>{children}</div>
}

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url; a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export const kb = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${(n / 1024).toFixed(1)} KB`)
