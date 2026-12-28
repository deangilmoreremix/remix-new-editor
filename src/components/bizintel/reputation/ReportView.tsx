import { useState } from 'react'
import { reportToMarkdown, type ReportDoc } from '../../../lib/bizintel/reputation/reportDoc'
import { Badge, Btn, DEFAULT_ACCENT, muted, surface } from './ui'

/** Renders any report document with its label (Indicative / Suggestions / Template), quoted evidence and footnotes. */
export function ReportView({ doc, accent = DEFAULT_ACCENT }: { doc: ReportDoc; accent?: string }) {
  const [copied, setCopied] = useState(false)
  const md = reportToMarkdown(doc)
  const copy = async () => { try { await navigator.clipboard.writeText(md); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* clipboard unavailable */ } }
  const download = () => {
    const url = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }))
    const a = document.createElement('a'); a.href = url; a.download = `${doc.id}.md`; a.click(); URL.revokeObjectURL(url)
  }
  return (
    <article style={surface} data-report={doc.id}>
      <header style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <h3 style={{ margin: 0, fontSize: 16, color: '#fff' }}>{doc.title}</h3>
        <span><Badge accent={accent} tone={doc.label === 'Indicative' ? 'warn' : 'plain'}>{doc.label}</Badge>
          <Btn accent={accent} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Btn> <Btn accent={accent} onClick={download}>Download .md</Btn></span>
      </header>
      {doc.sections.map((s, i) => (
        <section key={i} style={{ marginTop: 14 }}>
          <h4 style={{ margin: '0 0 6px', fontSize: 14, color: accent }}>{s.heading}</h4>
          {s.paragraphs?.map((p, j) => <p key={j} style={{ margin: '4px 0', fontSize: 13, lineHeight: 1.5 }}>{p}</p>)}
          {s.bullets && <ul style={{ margin: '4px 0', paddingLeft: 18, fontSize: 13, lineHeight: 1.55 }}>{s.bullets.map((b, j) => <li key={j} style={{ whiteSpace: 'pre-wrap' }}>{b}</li>)}</ul>}
          {s.quotes?.map((q, j) => (
            <blockquote key={j} style={{ margin: '6px 0', padding: '4px 10px', borderLeft: `3px solid ${accent}`, fontSize: 13, color: '#d1d5db' }}>
              “{q.text}” <span style={muted}>{[q.author, q.source].filter(Boolean).join(', ')}</span>
            </blockquote>
          ))}
        </section>
      ))}
      <footer style={{ marginTop: 14, borderTop: '1px solid rgba(255,255,255,0.1)', paddingTop: 8 }}>
        {doc.footnotes.map((f, i) => <p key={i} style={{ ...muted, margin: '3px 0' }}>{f}</p>)}
      </footer>
    </article>
  )
}
