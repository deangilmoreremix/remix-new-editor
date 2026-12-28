import { useMemo, useState } from 'react'
import { generateContentPlan, type BusinessProfileInput, type ContentPlan } from '../../../lib/bizintel/content/contentPlan'
import { REGIONS, type Region } from '../../../lib/bizintel/content/occasions'
import { Badge, Btn, DEFAULT_ACCENT, inputStyle, muted, surface, Tabs } from '../reputation/ui'
import { PublicIntelPanel } from './PublicIntelPanel'

export interface ContentPlanPanelProps {
  profile: BusinessProfileInput
  accent?: string
  /** ISO date; defaults to today (in the browser). Pass one for a reproducible render. */
  startDate?: string
  region?: Region
  publicIntelEndpoint?: string
}

type TabId = 'calendar' | 'promos' | 'seasonal' | 'ideas' | 'blog' | 'campaigns' | 'intel'
const TABS: Array<{ id: TabId; label: string }> = [
  { id: 'calendar', label: 'Calendar' }, { id: 'promos', label: 'Promo calendar' }, { id: 'seasonal', label: 'Seasonal campaigns' }, { id: 'ideas', label: 'Post ideas and captions' },
  { id: 'blog', label: 'Blog ideas' }, { id: 'campaigns', label: 'Campaigns' }, { id: 'intel', label: 'Competitor and social intel' },
]

const todayIso = (): string => new Date().toISOString().slice(0, 10)

function planText(plan: ContentPlan): string {
  return plan.calendar.map((c) => `${c.date} ${c.platform} (${c.format})\n${c.caption} ${c.hashtags.join(' ')}`).join('\n\n')
}

export function ContentPlanPanel({ profile, accent = DEFAULT_ACCENT, startDate, region: regionProp = 'GLOBAL', publicIntelEndpoint }: ContentPlanPanelProps) {
  const [horizon, setHorizon] = useState<30 | 60 | 90>(30)
  const [region, setRegion] = useState<Region>(regionProp)
  const [ppw, setPpw] = useState(3)
  const [start, setStart] = useState(startDate ?? todayIso())
  const [tab, setTab] = useState<TabId>('calendar')
  const [copied, setCopied] = useState(false)

  const { plan, error } = useMemo(() => {
    try { return { plan: generateContentPlan(profile, { startDate: start, horizonDays: horizon, region, postsPerWeek: ppw }), error: '' } } catch (e) { return { plan: null, error: e instanceof Error ? e.message : 'Could not build a plan' } }
  }, [profile, start, horizon, region, ppw])

  const ownText = [profile.industry, profile.valueProposition, ...(profile.services ?? []), ...(profile.products ?? [])].filter(Boolean).join('. ')
  const copy = async () => { if (!plan) return; try { await navigator.clipboard.writeText(planText(plan)); setCopied(true); setTimeout(() => setCopied(false), 1500) } catch { /* clipboard unavailable */ } }

  return (
    <section aria-label="Content plan" style={{ ...surface, display: 'grid', gap: 12 }} data-panel="content-plan">
      <div>
        <h2 style={{ margin: 0, fontSize: 18, color: '#fff' }}>Content plan <Badge accent={accent} tone="warn">Suggestions</Badge></h2>
        <p style={muted}>Built from your business profile with no outside calls. {plan?.notice}</p>
      </div>
      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))' }}>
        <div><label style={muted} htmlFor="cp-h">Length</label><select id="cp-h" value={horizon} onChange={(e) => setHorizon(Number(e.target.value) as 30 | 60 | 90)} style={inputStyle}><option value={30}>30 days</option><option value={60}>60 days</option><option value={90}>90 days</option></select></div>
        <div><label style={muted} htmlFor="cp-r">Region (for holidays)</label><select id="cp-r" value={region} onChange={(e) => setRegion(e.target.value as Region)} style={inputStyle}>{REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></div>
        <div><label style={muted} htmlFor="cp-p">Posts per week</label><input id="cp-p" type="number" min={1} max={7} value={ppw} onChange={(e) => setPpw(Math.min(7, Math.max(1, Number(e.target.value) || 1)))} style={inputStyle} /></div>
        <div><label style={muted} htmlFor="cp-s">Start date</label><input id="cp-s" type="date" value={start} onChange={(e) => setStart(e.target.value)} style={inputStyle} /></div>
      </div>
      {error && <p role="alert" style={{ color: '#f87171', margin: 0 }}>{error}</p>}
      <Tabs accent={accent} label="Content plan sections" tabs={TABS} value={tab} onChange={(id) => setTab(id as TabId)} />
      {tab === 'intel' && <PublicIntelPanel accent={accent} ownText={ownText} endpoint={publicIntelEndpoint} />}
      {plan && tab !== 'intel' && (
        <div style={{ display: 'grid', gap: 10 }}>
          {tab === 'calendar' && (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={muted}>{plan.startDate} to {plan.endDate}: {plan.calendar.length} posts on {plan.platforms.join(', ')}</span>
                <Btn accent={accent} onClick={copy}>{copied ? 'Copied' : 'Copy captions'}</Btn>
              </div>
              {plan.phases.map((p) => <p key={p.name} style={{ ...muted, margin: 0 }}><strong style={{ color: accent }}>{p.name}:</strong> {p.focus} Watch: {p.watch.join(', ')}.</p>)}
              <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6, maxHeight: 420, overflow: 'auto' }}>
                {plan.calendar.map((c) => (
                  <li key={c.date} style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 8, fontSize: 13 }}>
                    <strong>{c.date}</strong> <span style={muted}>{c.weekday}</span> <Badge accent={accent}>{c.platform}</Badge><Badge tone="plain">{c.format}</Badge>{c.occasion && <Badge tone="warn">{c.occasion}</Badge>}
                    <div style={{ margin: '4px 0' }}>{c.idea}</div>
                    <div style={muted}>{c.caption} {c.hashtags.join(' ')}</div>
                  </li>
                ))}
              </ul>
            </>
          )}
          {tab === 'promos' && (plan.promoCalendar.length
            ? <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>{plan.promoCalendar.map((p) => <li key={p.occasionId}><strong>{p.name}</strong> on {p.date}; start {p.promoStart}. {p.idea} Offer: {p.offerPlaceholder}</li>)}</ul>
            : <p style={muted}>No holidays or shopping dates fall in this window for the chosen region.</p>)}
          {tab === 'seasonal' && plan.seasonalCampaigns.map((s) => (
            <div key={s.name + s.window.start} style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 10, fontSize: 13 }}>
              <strong style={{ color: accent }}>{s.name}</strong> <span style={muted}>{s.window.start} to {s.window.end}</span>
              <div>{s.hook}</div><ul style={{ margin: '4px 0', paddingLeft: 18 }}>{s.posts.map((p) => <li key={p}>{p}</li>)}</ul><div style={muted}>CTA: {s.cta}</div>
            </div>
          ))}
          {tab === 'ideas' && (
            <><h4 style={{ margin: 0, color: accent }}>Post ideas</h4><ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{plan.postIdeas.map((i) => <li key={i}>{i}</li>)}</ul>
              <h4 style={{ margin: 0, color: accent }}>Caption drafts</h4><ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>{plan.captions.map((c, i) => <li key={i}>{c}</li>)}</ul></>
          )}
          {tab === 'blog' && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, lineHeight: 1.6 }}>{plan.blogIdeas.map((b) => <li key={b}>{b}</li>)}</ul>}
          {tab === 'campaigns' && plan.campaigns.map((c) => (
            <div key={c.id} style={{ border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8, padding: 10, fontSize: 13 }}>
              <strong style={{ color: accent }}>{c.title}</strong>
              <div>{c.objective}</div><div style={muted}>Message: {c.message}</div>
              <ol style={{ margin: '4px 0', paddingLeft: 18 }}>{c.outline.map((o) => <li key={o}>{o}</li>)}</ol>
              <div style={muted}>CTA: {c.cta}. Measure: {c.measure.join('; ')}.</div>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
