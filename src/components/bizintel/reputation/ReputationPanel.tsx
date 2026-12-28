import { useMemo, useState } from 'react'
import { importCsvReviews, importPastedReviews } from '../../../lib/bizintel/reputation/importReviews'
import { analyseReputation, reviewItemsFromSite, type ReviewItem, type SiteReviewLike } from '../../../lib/bizintel/reputation/reputationIntel'
import { allReputationOutputs } from '../../../lib/bizintel/reputation/reputationOutputs'
import { Badge, Btn, DEFAULT_ACCENT, inputStyle, muted, surface, Tabs } from './ui'
import { ReportView } from './ReportView'

export interface ReputationPanelProps {
  /** Reviews the business published on its own site (reviewIntel records). */
  siteReviews?: readonly SiteReviewLike[]
  businessName?: string
  accent?: string
  /** Starting text, used by tests and demos. */
  initialPaste?: string
}

const toneOf = (l: string): 'good' | 'bad' | 'warn' | 'plain' => (l === 'positive' ? 'good' : l === 'negative' ? 'bad' : l === 'mixed' ? 'warn' : 'plain')

export function ReputationPanel({ siteReviews = [], businessName, accent = DEFAULT_ACCENT, initialPaste = '' }: ReputationPanelProps) {
  const [paste, setPaste] = useState(initialPaste)
  const [imported, setImported] = useState<ReviewItem[]>(() => (initialPaste ? importPastedReviews(initialPaste).reviews : []))
  const [notes, setNotes] = useState<string[]>([])
  const [permitted, setPermitted] = useState<ReadonlySet<string>>(new Set())
  const [tab, setTab] = useState('reputation-report')
  const [showReviews, setShowReviews] = useState(false)

  const items = useMemo(() => [...reviewItemsFromSite(siteReviews), ...imported].map((r) => ({ ...r, permissionToQuote: permitted.has(r.id) })), [siteReviews, imported, permitted])
  const analysis = useMemo(() => analyseReputation(items), [items])
  const outputs = useMemo(() => allReputationOutputs(analysis, businessName), [analysis, businessName])
  const current = outputs.find((o) => o.id === tab) ?? outputs[0]

  const doPaste = () => { const r = importPastedReviews(paste); setImported(r.reviews); setNotes([`${r.reviews.length} review(s) read from the pasted text.`, ...r.notes]) }
  const doFile = async (f: File | undefined) => {
    if (!f) return
    const r = importCsvReviews(await f.text()) // read in this browser tab; the file is never uploaded
    setImported(r.reviews); setNotes([`${r.reviews.length} review(s) read from ${f.name}${r.skipped ? `, ${r.skipped} blank or duplicate skipped` : ''}.`, ...r.notes])
  }
  const toggle = (id: string) => setPermitted((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n })

  return (
    <section aria-label="Customer reputation" style={{ ...surface, display: 'grid', gap: 12 }} data-panel="reputation">
      <div>
        <h2 style={{ margin: 0, fontSize: 18, color: '#fff' }}>Customer reputation and sentiment</h2>
        <p style={muted}>Reads reviews published on the business’s own site and reviews you paste or load from a CSV. Nothing is fetched from Google, Yelp or Trustpilot, and imported text stays in this browser. Scores are indicative: the model reads English only and can misread sarcasm.</p>
      </div>

      <div style={{ display: 'grid', gap: 8 }}>
        <label style={muted} htmlFor="bi-paste">Paste reviews (separate them with a blank line, or one per line)</label>
        <textarea id="bi-paste" value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} style={{ ...inputStyle, fontFamily: 'inherit' }} placeholder="5 stars - Loved the haircut and the friendly staff." />
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <Btn accent={accent} onClick={doPaste} disabled={!paste.trim()}>Analyse pasted reviews</Btn>
          <label style={{ ...muted, display: 'inline-flex', gap: 6, alignItems: 'center' }}>or CSV file
            <input type="file" accept=".csv,text/csv,.txt" onChange={(e) => void doFile(e.target.files?.[0])} aria-label="Import reviews CSV" /></label>
          {imported.length > 0 && <Btn accent={accent} onClick={() => { setImported([]); setNotes([]); setPaste('') }}>Clear imported</Btn>}
        </div>
        {notes.map((n, i) => <p key={i} style={{ ...muted, margin: 0 }}>{n}</p>)}
      </div>

      <div role="note" style={{ border: '1px solid #fbbf24', color: '#fbbf24', borderRadius: 8, padding: '8px 12px', fontSize: 13 }}>
        Indicative findings. {analysis.caveats.slice(1).join(' ')}
      </div>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} data-testid="rep-summary">
        <Badge accent={accent}>{analysis.total} reviews</Badge>
        <Badge tone="good">{analysis.counts.positive} positive</Badge><Badge>{analysis.counts.neutral} neutral</Badge><Badge tone="warn">{analysis.counts.mixed} mixed</Badge><Badge tone="bad">{analysis.counts.negative} negative</Badge>
        {analysis.indicativeScore !== null && <Badge accent={accent}>indicative score {analysis.indicativeScore}/100 ({analysis.satisfactionBand})</Badge>}
      </div>

      <div>
        <Btn accent={accent} onClick={() => setShowReviews((v) => !v)} active={showReviews}>{showReviews ? 'Hide' : 'Show'} reviews and permission to quote</Btn>
        {showReviews && (
          <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0, display: 'grid', gap: 6 }}>
            {analysis.reviews.map((r) => (
              <li key={r.item.id} style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 8, fontSize: 13 }}>
                <Badge tone={toneOf(r.sentiment.label)}>{r.sentiment.label}</Badge>
                <Badge>{r.item.source === 'site' ? 'own site' : 'imported'}</Badge>
                {r.sentiment.reliability === 'low' && <Badge tone="warn">check by hand: {[...r.sentiment.sarcasmReasons, ...(r.sentiment.likelyNonEnglish ? ['may not be English'] : [])].join('; ')}</Badge>}
                <div style={{ margin: '6px 0' }}>“{r.item.text}” {r.item.author && <span style={muted}>{r.item.author}</span>}</div>
                <label style={muted}><input type="checkbox" checked={permitted.has(r.item.id)} onChange={() => toggle(r.item.id)} disabled={!r.item.author} /> I have permission to quote this{!r.item.author ? ' (needs a named author)' : ''}</label>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Tabs accent={accent} label="Reputation outputs" tabs={outputs.map((o) => ({ id: o.id, label: o.label }))} value={current.id} onChange={setTab} />
      <ReportView doc={current.doc} accent={accent} />
    </section>
  )
}
