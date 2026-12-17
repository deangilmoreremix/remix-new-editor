/* eslint-disable @typescript-eslint/no-explicit-any */
import { useState } from 'react'
import type { PublicIntelResult } from '../../../lib/bizintel/content/publicIntelCore'
import { Btn, DEFAULT_ACCENT, inputStyle, muted, Tabs, surface } from '../reputation/ui'
import { ReportView } from '../reputation/ReportView'

export const PUBLIC_INTEL_ENDPOINT = '/api/bizintel/public-intel'

export interface PublicIntelPanelProps {
  accent?: string
  endpoint?: string
  /** Text describing the business (services, descriptions) used to find content gaps. */
  ownText?: string
  ownUrl?: string
  /** Injected for tests and demos; defaults to window.fetch. */
  fetcher?: typeof fetch
  /** Pre-rendered result, used by tests and demos. */
  initialResult?: PublicIntelResult | null
}

export function PublicIntelPanel({ accent = DEFAULT_ACCENT, endpoint = PUBLIC_INTEL_ENDPOINT, ownText = '', ownUrl = '', fetcher, initialResult = null }: PublicIntelPanelProps) {
  const [competitorUrl, setCompetitorUrl] = useState('')
  const [own, setOwn] = useState(ownUrl)
  const [bsky, setBsky] = useState('')
  const [ownBsky, setOwnBsky] = useState('')
  const [news, setNews] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState<PublicIntelResult | null>(initialResult)
  const [tab, setTab] = useState('')

  const run = async () => {
    setBusy(true); setError('')
    try {
      // The endpoint reads other sites for the signed-in customer, so it needs their existing SmartVideo (Clerk) session.
      let token = ''
      try { token = (await (window as any).Clerk?.session?.getToken?.()) || '' } catch { token = '' }
      const res = await (fetcher ?? fetch)(endpoint, {
        method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ competitorUrl, ownUrl: own, competitorBlueskyHandle: bsky, ownBlueskyHandle: ownBsky, gdeltQuery: news, ownText }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || `Request failed (${res.status})`)
      setResult(data); setTab(data.reports[0]?.id ?? '')
    } catch (e) { setError(e instanceof Error ? e.message : 'Request failed') } finally { setBusy(false) }
  }

  const field = (id: string, label: string, value: string, set: (v: string) => void, placeholder: string) => (
    <div><label htmlFor={id} style={muted}>{label}</label><input id={id} value={value} onChange={(e) => set(e.target.value)} placeholder={placeholder} style={inputStyle} autoComplete="off" /></div>
  )
  const current = result?.reports.find((r) => r.id === tab) ?? result?.reports[0]

  return (
    <section aria-label="Competitor and social intelligence" style={{ ...surface, display: 'grid', gap: 12 }} data-panel="public-intel">
      <p style={{ ...muted, margin: 0 }}>Reads only public pages, public feeds, Bluesky’s public data and the GDELT news index, respecting robots.txt. Private analytics (Instagram, TikTok and Meta insights) are not available, so figures show what is visible from outside. Findings are indicative.</p>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
        {field('pi-comp', 'Competitor or brand website', competitorUrl, setCompetitorUrl, 'https://competitor.example')}
        {field('pi-own', 'Your website (optional)', own, setOwn, 'https://your-site.example')}
        {field('pi-bsky', 'Competitor Bluesky handle (optional)', bsky, setBsky, 'name.bsky.social')}
        {field('pi-ownbsky', 'Your Bluesky handle (optional)', ownBsky, setOwnBsky, 'you.bsky.social')}
        {field('pi-news', 'News search (optional, brand name)', news, setNews, 'Brand name')}
      </div>
      <div><Btn accent={accent} active onClick={() => void run()} disabled={busy || !(competitorUrl || own || bsky || ownBsky || news)}>{busy ? 'Reading public sources…' : 'Run public intel'}</Btn></div>
      {error && <p role="alert" style={{ color: '#f87171', margin: 0, fontSize: 13 }}>{error}</p>}
      {result && (
        <>
          {result.notices.length > 0 && <ul style={{ ...muted, margin: 0, paddingLeft: 18 }}>{result.notices.map((n, i) => <li key={i}>{n}</li>)}</ul>}
          <Tabs accent={accent} label="Public intel reports" tabs={result.reports.map((r) => ({ id: r.id, label: r.label }))} value={current?.id ?? ''} onChange={setTab} />
          {current && <ReportView doc={current.doc} accent={accent} />}
          <p style={muted}>{result.limits.join(' ')}</p>
        </>
      )}
    </section>
  )
}
