'use client'
import { useState, type CSSProperties } from 'react'
import { reportToCsv, reportToMarkdown } from '../../../lib/bizintel/audit/reportExport.js'
import { reportToPrintHtml } from '../../../lib/bizintel/audit/reportHtml.js'
import { AnnotatedShot, type ShotData } from './AnnotatedShot'

/* eslint-disable @typescript-eslint/no-explicit-any */
type Report = any
const SEV_COLOR: Record<string, string> = { high: '#f87171', medium: '#fbbf24', low: '#94a3b8' }
const TABS = [['checklist', 'Checklist'], ['links', 'Links'], ['speed', 'Speed plan'], ['keywords', 'Keywords & topics'], ['access', 'Accessibility'], ['conversion', 'Conversion ideas'], ['shots', 'Screenshots']] as const

function download(name: string, mime: string, text: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: mime })); a.download = name; a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

export function AuditReportView({ report, shots, accent }: { report: Report; shots?: { desktop?: ShotData; mobile?: ShotData }; accent: string }) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('checklist')
  const [filter, setFilter] = useState<'all' | 'high' | 'medium' | 'low'>('all')
  const [annotated, setAnnotated] = useState<Record<string, string>>({})
  const btn: CSSProperties = { background: 'transparent', color: accent, border: `1px solid ${accent}`, borderRadius: 8, padding: '5px 12px', fontSize: 12, cursor: 'pointer' }
  const host = report.site.origin.replace(/^https?:\/\//, '').replace(/[^a-z0-9.-]/gi, '_')
  const list = (report.checklist as any[]).filter((i) => filter === 'all' || i.severity === filter)
  const print = () => {
    const w = window.open('', '_blank')
    if (!w) return
    w.document.write(reportToPrintHtml(report, { images: Object.entries(annotated).map(([label, src]) => ({ label, src })) }))
    w.document.close(); w.focus(); setTimeout(() => w.print(), 300)
  }
  return (
    <section aria-label="Website audit report" data-testid="audit-report" style={{ color: '#e5e7eb', fontSize: 13 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <strong style={{ fontSize: 14 }}>{report.site.origin}</strong>
        <span>{report.site.pagesCrawled} page(s) read</span>
        {(['high', 'medium', 'low'] as const).map((s) => <span key={s} style={{ color: SEV_COLOR[s] }}>{report.summary[s]} {s}</span>)}
        <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button type="button" style={btn} onClick={() => download(`site-audit-${host}.md`, 'text/markdown', reportToMarkdown(report))}>Markdown</button>
          <button type="button" style={btn} onClick={() => download(`site-audit-${host}.csv`, 'text/csv', reportToCsv(report))}>CSV</button>
          <button type="button" style={btn} onClick={print}>Print / PDF</button>
        </span>
      </div>
      {report.truncated && <p role="status" style={{ color: '#fbbf24', margin: '4px 0' }}>Partial result: {report.truncatedReason}. Run again, or audit a specific page, for more.</p>}
      <p style={{ margin: '4px 0 10px', color: '#9ca3af', fontSize: 12 }}>{report.disclaimers[0]}</p>
      <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
        {TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)} style={{ ...btn, background: tab === id ? `${accent}22` : 'transparent', color: tab === id ? '#fff' : accent }}>{label}</button>)}
      </div>
      {tab === 'checklist' && (
        <div>
          <div style={{ display: 'flex', gap: 6, marginBottom: 8 }}>{(['all', 'high', 'medium', 'low'] as const).map((f) => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} style={{ ...btn, padding: '2px 10px', opacity: filter === f ? 1 : 0.6 }}>{f}</button>)}</div>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'grid', gap: 8 }}>
            {list.map((i, n) => (
              <li key={`${i.id}-${n}`} style={{ border: '1px solid rgba(255,255,255,.12)', borderLeft: `3px solid ${SEV_COLOR[i.severity]}`, borderRadius: 6, padding: '8px 10px' }}>
                <div><b style={{ color: SEV_COLOR[i.severity], textTransform: 'uppercase', fontSize: 11 }}>{i.severity}</b> <b>{i.title}</b> <span style={{ color: '#9ca3af' }}>({i.area})</span></div>
                <div style={{ color: '#cbd5e1' }}>{i.detail}</div>
                <div><i>Suggested fix:</i> {i.fix}</div>
                {i.url && <div style={{ color: '#94a3b8', fontSize: 11, overflowWrap: 'anywhere' }}>{i.url}</div>}
                {(i.evidence || []).slice(0, 3).map((x: string, k: number) => <code key={k} style={{ display: 'block', background: 'rgba(255,255,255,.06)', padding: '1px 6px', marginTop: 3, fontSize: 11, overflowWrap: 'anywhere' }}>{x}</code>)}
              </li>
            ))}
            {!list.length && <li>Nothing in this group.</li>}
          </ul>
        </div>
      )}
      {tab === 'links' && (
        <div>
          <p>{report.linkReport.checked} link(s) checked; {report.linkReport.broken.length} broken; {report.linkReport.skipped.length} not checked (blocked, restricted or disallowed by robots.txt).</p>
          <ul style={{ paddingLeft: 18 }}>{report.linkReport.broken.map((l: any) => <li key={l.url}>[{l.status || 'no response'}] <span style={{ overflowWrap: 'anywhere' }}>{l.url}</span> <small>from {l.parents[0]}</small></li>)}</ul>
          <p style={{ color: '#9ca3af' }}>robots.txt: {report.crawlability.robots.status}. Sitemap: {report.crawlability.sitemap.found ? `found (${report.crawlability.sitemap.urls} URLs)` : 'not found'}.</p>
        </div>
      )}
      {tab === 'speed' && (<div><p style={{ color: '#fbbf24' }}>{report.speedPlan.label}</p><ul style={{ paddingLeft: 18 }}>{report.speedPlan.items.map((i: any, n: number) => <li key={n}><b>{i.title}.</b> {i.fix}</li>)}{!report.speedPlan.items.length && <li>Nothing notable in the HTML signals.</li>}</ul></div>)}
      {tab === 'keywords' && (
        <div>
          <h4 style={{ margin: '0 0 4px' }}>{report.keywords.label}</h4>
          <p style={{ color: '#fbbf24', margin: '0 0 8px' }}>{report.keywords.limitation}</p>
          <p><b>Terms:</b> {report.keywords.topTerms.map((t: any) => `${t.term} (${t.count})`).join(', ') || 'none found'}</p>
          <p><b>Phrases:</b> {[...report.keywords.bigrams.slice(0, 8), ...report.keywords.trigrams.slice(0, 4)].map((t: any) => `${t.term} (${t.count})`).join(', ') || 'none found'}</p>
          <h5 style={{ margin: '8px 0 2px' }}>Suggested topics and pages</h5>
          <ul style={{ paddingLeft: 18 }}>{report.keywords.topicSuggestions.map((t: string, n: number) => <li key={n}>{t}</li>)}</ul>
          <h5 style={{ margin: '8px 0 2px' }}>Internal linking</h5>
          <ul style={{ paddingLeft: 18 }}>{report.internalLinking.map((s: any, n: number) => <li key={n}>{s.reason} Suggested link text: "{s.anchor}".</li>)}{!report.internalLinking.length && <li>No obvious gaps found.</li>}</ul>
        </div>
      )}
      {tab === 'access' && (
        <div>
          {report.accessibility.notes.map((n: string, i: number) => <p key={i} style={{ color: '#fbbf24', margin: '2px 0' }}>{n}</p>)}
          <ul style={{ paddingLeft: 18 }}>{report.accessibility.items.map((i: any) => <li key={i.id}><b style={{ color: SEV_COLOR[i.severity] }}>{i.severity}</b> {i.title}<div style={{ color: '#9ca3af' }}>{i.fix}</div></li>)}{!report.accessibility.items.length && <li>No automated findings. Automated tools find only part of the accessibility problems.</li>}</ul>
        </div>
      )}
      {tab === 'conversion' && (
        <div>
          <p style={{ color: '#fbbf24' }}>{report.conversion.disclaimer}</p>
          <ul style={{ paddingLeft: 18 }}>{report.conversion.items.map((i: any) => <li key={i.id}><b style={{ color: SEV_COLOR[i.severity] }}>{i.severity}</b> {i.title}. <span style={{ color: '#9ca3af' }}>{i.fix}</span></li>)}</ul>
        </div>
      )}
      {tab === 'shots' && (
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          {shots?.desktop ? <AnnotatedShot label="Desktop" shot={shots.desktop} accent={accent} onCanvas={(l, d) => setAnnotated((a) => (a[l] === d ? a : { ...a, [l]: d }))} /> : null}
          {shots?.mobile ? <AnnotatedShot label="Mobile" shot={shots.mobile} accent={accent} onCanvas={(l, d) => setAnnotated((a) => (a[l] === d ? a : { ...a, [l]: d }))} /> : <p>No screenshots in this run. Tick "Include screenshots" and run again.</p>}
        </div>
      )}
    </section>
  )
}
