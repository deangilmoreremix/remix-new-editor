'use client'
import { useEffect, useState, type CSSProperties } from 'react'
import { AuditReportView } from './AuditReportView'

/* eslint-disable @typescript-eslint/no-explicit-any */
interface Props { website?: string; accent?: string }

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const token = await (window as any).Clerk?.session?.getToken?.()
    return token ? { authorization: `Bearer ${token}` } : {}
  } catch { return {} }
}

/** "Audit a prospect's site": runs /api/bizintel/site-audit for the website above and shows the report. */
export function SiteAuditPanel({ website = '', accent = '#22d3ee' }: Props) {
  const [url, setUrl] = useState(website)
  const [pages, setPages] = useState(6)
  const [withShots, setWithShots] = useState(false)
  const [state, setState] = useState<'idle' | 'running' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')
  const [data, setData] = useState<any>(null)
  useEffect(() => { setUrl(website) }, [website])

  async function run() {
    setState('running'); setError('')
    try {
      const res = await fetch('/api/bizintel/site-audit', { method: 'POST', headers: { 'content-type': 'application/json', ...(await authHeaders()) }, body: JSON.stringify({ url, maxPages: pages, screenshots: withShots }) })
      const body = await res.json().catch(() => ({}))
      if (!res.ok || !body.ok) throw new Error(res.status === 401 ? 'Sign in to run a site audit.' : res.status === 429 ? 'Too many audits just now. Wait a few minutes and try again.' : body.error || 'The audit could not be run.')
      setData(body); setState('done')
    } catch (e) { setError(e instanceof Error ? e.message : 'The audit could not be run.'); setState('error') }
  }
  const btn: CSSProperties = { background: 'transparent', color: accent, border: `1px solid ${accent}`, borderRadius: 8, padding: '7px 14px', fontSize: 13, cursor: 'pointer' }
  return (
    <section aria-label="Audit a prospect's site" data-testid="site-audit-panel" style={{ marginTop: 14, padding: 12, border: '1px solid rgba(255,255,255,.12)', borderRadius: 10 }}>
      <h3 style={{ margin: '0 0 6px', fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '.04em' }}>Audit a prospect's site</h3>
      <p style={{ margin: '0 0 8px', fontSize: 12, color: '#9ca3af' }}>Reads a few public pages (robots.txt respected) and lists SEO, accessibility and conversion suggestions. It does not measure speed, rankings or search volumes.</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <label style={{ flex: '1 1 240px' }}><span style={{ position: 'absolute', left: -9999 }}>Website to audit</span>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://prospect.example" style={{ width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid rgba(255,255,255,.2)', background: 'rgba(0,0,0,.25)', color: 'inherit' }} />
        </label>
        <label style={{ fontSize: 12 }}>Pages <select value={pages} onChange={(e) => setPages(Number(e.target.value))} style={{ background: 'transparent', color: 'inherit', border: '1px solid rgba(255,255,255,.2)', borderRadius: 6 }}>{[3, 6, 8, 12].map((n) => <option key={n} value={n} style={{ color: '#000' }}>{n}</option>)}</select></label>
        <label style={{ fontSize: 12 }}><input type="checkbox" checked={withShots} onChange={(e) => setWithShots(e.target.checked)} /> Include screenshots</label>
        <button type="button" onClick={run} disabled={!url.trim() || state === 'running'} style={{ ...btn, opacity: !url.trim() || state === 'running' ? 0.5 : 1 }}>{state === 'running' ? 'Auditing…' : 'Run audit'}</button>
      </div>
      {state === 'error' && <p role="alert" style={{ color: '#fca5a5', fontSize: 12 }}>{error}</p>}
      {state === 'done' && data?.report && <div style={{ marginTop: 12 }}><AuditReportView report={data.report} shots={data.shots} accent={accent} />{data.shotsNote && <p style={{ fontSize: 12, color: '#fbbf24' }}>{data.shotsNote}</p>}</div>}
    </section>
  )
}
