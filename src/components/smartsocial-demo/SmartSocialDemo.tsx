'use client';

// The public SmartSocial demo: four small, working samples of the Social workspace (calendar, composer, Bulk Create, approvals).
// Everything is made-up sample data in this page's own state. Nothing is saved, generated, sent or posted, and there is no sign-in
// and no network call. This file is identical in remix-new-editor and OpenHiggsBolt (it uses no framework code); each app mounts it
// from its own route and passes its own links. The styles are scoped (ssd- prefix) so no Tailwind setup is needed.
import React, { useMemo, useState } from 'react';

export interface SmartSocialDemoProps {
  /** Where "Open SmartSocial" goes (the app's own /social page). */
  openUrl?: string;
  /** Where "About SmartSocial" goes (the public SmartSocial page). */
  aboutUrl?: string;
  /** The app icon shown in the header. */
  iconSrc?: string;
  /** The host app's own name (for example "SmartVideo AI" or "SmartVideo GO AI"). */
  hostName?: string;
  /** Where "Back to <host>" goes. Omit to hide the link. */
  homeUrl?: string;
  /** The host app's own Terms, Privacy and support links. A link that is not given is not shown. */
  legal?: { termsUrl?: string; privacyUrl?: string; supportUrl?: string };
}

type TabId = 'calendar' | 'composer' | 'bulk' | 'approvals';
const TABS: { id: TabId; label: string }[] = [
  { id: 'calendar', label: 'Calendar' },
  { id: 'composer', label: 'Composer' },
  { id: 'bulk', label: 'Bulk Create' },
  { id: 'approvals', label: 'Approvals' },
];

const STEPS = [
  { title: '1. Plan', body: 'Put ideas on the calendar. A date is a plan, never a trigger.' },
  { title: '2. Write', body: 'One composer, a preview for each channel, limits shown as you type.' },
  { title: '3. Make videos', body: 'Bulk Create turns a spreadsheet into one editable video per row.' },
  { title: '4. Approve, then publish', body: 'Nothing is posted until someone approves it and you choose to publish.' },
];

// ---- Calendar -------------------------------------------------------------------------------------------------------------------
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
type Status = 'Draft' | 'Needs approval' | 'Approved';
interface PlannedPost { id: string; title: string; channel: string; status: Status; day: number }
export const SAMPLE_POSTS: PlannedPost[] = [
  { id: 'p1', title: 'Spring offer teaser', channel: 'Instagram', status: 'Approved', day: 0 },
  { id: 'p2', title: 'Customer story: Nair Dental', channel: 'LinkedIn', status: 'Needs approval', day: 1 },
  { id: 'p3', title: 'Behind the scenes', channel: 'TikTok', status: 'Draft', day: 2 },
  { id: 'p4', title: 'Free valuation reel', channel: 'Instagram', status: 'Needs approval', day: 3 },
  { id: 'p5', title: 'Week recap', channel: 'X', status: 'Draft', day: 4 },
];

function CalendarDemo() {
  const [posts, setPosts] = useState(SAMPLE_POSTS);
  const [note, setNote] = useState('Pick a day from a post\u2019s menu to move it. Nothing is sent.');
  const move = (id: string, day: number) => {
    setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, day } : p)));
    const p = posts.find((x) => x.id === id);
    if (p) setNote(`Planned \u201c${p.title}\u201d for ${DAYS[day]}. This only changes the plan: it was not posted.`);
  };
  return (
    <section data-testid="demo-calendar" aria-labelledby="ssd-h-calendar">
      <h2 id="ssd-h-calendar">A week of planned posts</h2>
      <p className="ssd-sub">Plan the week, move things around and see what still needs approval.</p>
      <div className="ssd-week" role="list">
        {DAYS.map((d, i) => (
          <div className="ssd-day" role="listitem" key={d} aria-label={d}>
            <h3>{d}</h3>
            {posts.filter((p) => p.day === i).map((p) => (
              <article className="ssd-post" key={p.id} data-testid={`post-${p.id}`}>
                <strong>{p.title}</strong>
                <span className="ssd-chip">{p.channel}</span>
                <span className={`ssd-chip ssd-st-${p.status === 'Approved' ? 'ok' : p.status === 'Draft' ? 'draft' : 'wait'}`}>{p.status}</span>
                <label className="ssd-move">Move to
                  <select value={p.day} aria-label={`Move ${p.title} to another day`} onChange={(e) => move(p.id, Number(e.target.value))}>
                    {DAYS.map((x, j) => <option key={x} value={j}>{x}</option>)}
                  </select>
                </label>
              </article>
            ))}
          </div>
        ))}
      </div>
      <p className="ssd-note" role="status" data-testid="calendar-note">{note}</p>
      <p className="ssd-fine">A date on the calendar is only a plan. In SmartSocial nothing is posted automatically, whatever the calendar says.</p>
    </section>
  );
}

// ---- Composer -------------------------------------------------------------------------------------------------------------------
interface Channel { id: string; label: string; limit: number }
// Sample limits for the demo. The real composer takes each channel's rules from its publishing connection.
export const CHANNELS: Channel[] = [
  { id: 'x', label: 'X', limit: 280 },
  { id: 'linkedin', label: 'LinkedIn', limit: 3000 },
  { id: 'instagram', label: 'Instagram', limit: 2200 },
  { id: 'tiktok', label: 'TikTok', limit: 2200 },
];

function ComposerDemo() {
  const [text, setText] = useState('Hi from Nair Dental! Book a free first consult this week and see your new smile plan.');
  const [on, setOn] = useState<Record<string, boolean>>({ x: true, linkedin: true, instagram: false, tiktok: false });
  const [saved, setSaved] = useState(false);
  const chosen = CHANNELS.filter((c) => on[c.id]);
  return (
    <section data-testid="demo-composer" aria-labelledby="ssd-h-composer">
      <h2 id="ssd-h-composer">One post, every channel</h2>
      <p className="ssd-sub">Write once, switch channels on and off and watch each limit.</p>
      <label className="ssd-field">Post text
        <textarea value={text} rows={4} onChange={(e) => { setText(e.target.value); setSaved(false); }} data-testid="composer-text" />
      </label>
      <div className="ssd-row" role="group" aria-label="Channels">
        {CHANNELS.map((c) => (
          <label className="ssd-check" key={c.id}>
            <input type="checkbox" checked={!!on[c.id]} onChange={(e) => { setOn({ ...on, [c.id]: e.target.checked }); setSaved(false); }} />
            {c.label}
          </label>
        ))}
      </div>
      <div className="ssd-previews">
        {chosen.length === 0 && <p className="ssd-note">Choose at least one channel to see its preview.</p>}
        {chosen.map((c) => {
          const over = text.length > c.limit;
          return (
            <article className={`ssd-preview${over ? ' ssd-over' : ''}`} key={c.id} data-testid={`preview-${c.id}`}>
              <h3>{c.label}</h3>
              <p>{over ? text.slice(0, c.limit) : text}</p>
              <span className="ssd-count" data-testid={`count-${c.id}`}>{text.length} / {c.limit}</span>
              {over && <span role="alert" className="ssd-warn">{text.length - c.limit} characters over: trim before this channel can take it.</span>}
            </article>
          );
        })}
      </div>
      <button type="button" className="ssd-btn" disabled={chosen.length === 0} onClick={() => setSaved(true)} data-testid="save-draft">Save as draft</button>
      {saved && <p className="ssd-note" role="status" data-testid="draft-note">Saved as a draft in this demo only. Nothing was posted or stored.</p>}
    </section>
  );
}

// ---- Bulk Create ----------------------------------------------------------------------------------------------------------------
interface Row { name: string; business: string; offer: string; color: string; logo: boolean }
/** Made-up sample contacts, shown as such on the page. */
export const SAMPLE_ROWS: Row[] = [
  { name: 'Priya', business: 'Nair Dental', offer: 'Free first consult', color: '#0e7490', logo: true },
  { name: 'Marcus', business: 'Keystone Realty', offer: 'Free home valuation', color: '#b45309', logo: true },
  { name: 'Elena', business: 'Casa Verde', offer: 'Free dessert this week', color: '#15803d', logo: false },
  { name: 'Dev', business: 'Brightside Fitness', offer: 'First week free', color: '#be123c', logo: true },
  { name: 'Sofia', business: 'Luma Studio', offer: '', color: '#7c3aed', logo: true },
  { name: 'Tom', business: 'Hartley Accounting', offer: 'Free tax check-up', color: '#1d4ed8', logo: false },
];
type TextColumn = 'name' | 'business' | 'offer';
const MODES = [
  { id: 'free', label: 'Free', body: 'Your own media and templates, drawn in your browser. No paid AI generation.' },
  { id: 'hybrid', label: 'Hybrid', body: 'Generate one approved clip once and reuse it in every video. Needs your approval first.' },
  { id: 'full', label: 'Full AI', body: 'A unique generated clip per row. Needs your approval and a spending limit first.' },
] as const;

function BulkDemo() {
  const [headline, setHeadline] = useState<TextColumn>('business');
  const [sub, setSub] = useState<TextColumn>('offer');
  const [mode, setMode] = useState<(typeof MODES)[number]['id']>('free');
  const missing = useMemo(() => SAMPLE_ROWS.filter((r) => !r[sub]).length, [sub]);
  return (
    <section data-testid="demo-bulk" aria-labelledby="ssd-h-bulk">
      <h2 id="ssd-h-bulk">A spreadsheet in, one video project per row</h2>
      <p className="ssd-sub">Sample spreadsheet with six made-up contacts. Choose which column fills each layer.</p>
      <div className="ssd-row">
        <label className="ssd-field">Headline layer
          <select value={headline} onChange={(e) => setHeadline(e.target.value as TextColumn)} data-testid="map-headline">
            <option value="name">name</option><option value="business">business</option><option value="offer">offer</option>
          </select>
        </label>
        <label className="ssd-field">Subtitle layer
          <select value={sub} onChange={(e) => setSub(e.target.value as TextColumn)} data-testid="map-sub">
            <option value="name">name</option><option value="business">business</option><option value="offer">offer</option>
          </select>
        </label>
      </div>
      <div className="ssd-modes" role="radiogroup" aria-label="Creation mode">
        {MODES.map((m) => (
          <label key={m.id} className={`ssd-mode${mode === m.id ? ' ssd-on' : ''}`}>
            <input type="radio" name="ssd-mode" checked={mode === m.id} onChange={() => setMode(m.id)} />
            <strong>{m.label}</strong><span>{m.body}</span>
          </label>
        ))}
      </div>
      <div className="ssd-cards" data-testid="bulk-cards">
        {SAMPLE_ROWS.map((r) => (
          <article className="ssd-card" key={r.business} style={{ background: r.color }} data-testid={`card-${r.name.toLowerCase()}`}>
            {r.logo ? <span className="ssd-logo" aria-hidden="true">{r.business.charAt(0)}</span> : <span className="ssd-nologo">no logo: left off</span>}
            <strong data-testid={`headline-${r.name.toLowerCase()}`}>{r[headline] || '\u2014'}</strong>
            {r[sub] ? <span>{r[sub]}</span> : <em data-testid={`omitted-${r.name.toLowerCase()}`}>no value: layer left off</em>}
          </article>
        ))}
      </div>
      <ul className="ssd-facts" data-testid="bulk-facts">
        <li><strong>{SAMPLE_ROWS.length}</strong> rows become <strong>{SAMPLE_ROWS.length}</strong> editable video projects</li>
        <li>Paid AI generation requests in this demo: <strong data-testid="paid-count">0</strong></li>
        <li>{missing === 0 ? 'Every row has a value for the subtitle.' : `${missing} row has no value for the subtitle, so that layer is left off instead of invented.`}</li>
      </ul>
      {mode !== 'free' && (
        <p className="ssd-note" role="status" data-testid="mode-note">
          {mode === 'hybrid' ? 'In SmartSocial, Hybrid asks you to approve one generation and its cost before anything is spent.' : 'In SmartSocial, Full AI shows an estimate and stops at the spending limit you set.'} This demo generates nothing.
        </p>
      )}
      <p className="ssd-fine">In the real app each project opens in the editor, and videos render in your own browser, one at a time. This demo draws previews only and renders no video.</p>
    </section>
  );
}

// ---- Approvals ------------------------------------------------------------------------------------------------------------------
const FLOW = ['Draft', 'Sent for approval', 'Approved by client', 'Ready to publish', 'Published (demo)'] as const;

function ApprovalsDemo() {
  const [step, setStep] = useState(0);
  const [confirm, setConfirm] = useState(false);
  return (
    <section data-testid="demo-approvals" aria-labelledby="ssd-h-approvals">
      <h2 id="ssd-h-approvals">Approved first, published on purpose</h2>
      <p className="ssd-sub">Follow one post from draft to the publish step.</p>
      <ol className="ssd-flow" aria-label="Post status">
        {FLOW.map((f, i) => <li key={f} className={i < step ? 'ssd-done' : i === step ? 'ssd-now' : ''} aria-current={i === step ? 'step' : undefined}>{f}</li>)}
      </ol>
      <div className="ssd-row">
        {step === 0 && <button type="button" className="ssd-btn" onClick={() => setStep(1)}>Send for approval</button>}
        {step === 1 && <button type="button" className="ssd-btn" onClick={() => setStep(2)}>Approve as the client</button>}
        {step === 2 && <button type="button" className="ssd-btn" onClick={() => setStep(3)}>Mark ready to publish</button>}
        {step === 3 && (
          <>
            <label className="ssd-check"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} data-testid="confirm-publish" />I approve publishing this post</label>
            <button type="button" className="ssd-btn" disabled={!confirm} onClick={() => setStep(4)} data-testid="publish">Publish</button>
          </>
        )}
        {step > 0 && <button type="button" className="ssd-btn ssd-ghost" onClick={() => { setStep(0); setConfirm(false); }}>Start over</button>}
      </div>
      <p className="ssd-note" role="status" data-testid="approval-note">
        {step === 4
          ? 'Demo: nothing was sent anywhere. In SmartSocial this step goes through the publishing connection you set up, and only after your explicit approval.'
          : step === 3
            ? 'Publishing needs your explicit approval each time. Nothing happens until you tick the box and press Publish.'
            : 'Nothing is published at this stage.'}
      </p>
    </section>
  );
}

const CSS = `
.ssd{background:#0b0d12;color:#e7e9ee;min-height:100%;font:15px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.ssd *{box-sizing:border-box}
.ssd-wrap{max-width:1080px;margin:0 auto;padding:28px 20px 64px}
.ssd-top{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding-bottom:18px;border-bottom:1px solid #232734}
.ssd-brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:20px}
.ssd-brand img{width:32px;height:32px;border-radius:8px}
.ssd a.ssd-btn{text-decoration:none;display:inline-block}
.ssd h1{font-size:clamp(26px,4vw,38px);line-height:1.15;margin:28px 0 8px;letter-spacing:-.02em}
.ssd h2{font-size:22px;margin:24px 0 4px}.ssd h3{font-size:14px;margin:0 0 6px;color:#aab1c2}
.ssd-lead{color:#aab1c2;max-width:64ch;margin:0 0 6px}
.ssd-banner{margin:16px 0;padding:10px 14px;border:1px solid #2c3550;background:#121829;border-radius:10px;color:#c9d2ee;font-size:14px}
.ssd-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;list-style:none;padding:0;margin:20px 0}
.ssd-steps li{border:1px solid #232734;border-radius:12px;padding:12px 14px;background:#10131b}.ssd-steps strong{display:block;margin-bottom:2px}.ssd-steps span{color:#aab1c2;font-size:14px}
.ssd-tabs{display:flex;gap:6px;flex-wrap:wrap;margin:22px 0 8px}
.ssd-tab{background:#10131b;color:#c9d0e0;border:1px solid #232734;border-radius:999px;padding:8px 16px;cursor:pointer;font:inherit}
.ssd-tab[aria-selected=true]{background:#2563eb;border-color:#2563eb;color:#fff}
.ssd-tab:focus-visible,.ssd-btn:focus-visible,.ssd select:focus-visible,.ssd textarea:focus-visible,.ssd input:focus-visible{outline:2px solid #7aa2ff;outline-offset:2px}
.ssd-panel{border:1px solid #232734;border-radius:14px;background:#0f121a;padding:6px 18px 20px}
.ssd-sub{color:#aab1c2;margin:0 0 14px}.ssd-fine{color:#8b93a7;font-size:13px;margin:12px 0 0}
.ssd-note{margin:12px 0;color:#cfe3ff;font-size:14px}
.ssd-week{display:grid;grid-template-columns:repeat(auto-fit,minmax(118px,1fr));gap:10px}
.ssd-day{border:1px solid #232734;border-radius:10px;padding:8px;min-height:120px;background:#10131b}
.ssd-post{border:1px solid #2b3144;border-radius:8px;padding:8px;margin-top:6px;background:#161a25;display:flex;flex-direction:column;gap:5px;font-size:13px}
.ssd-chip{align-self:flex-start;border:1px solid #2f364b;border-radius:999px;padding:1px 8px;font-size:12px;color:#c9d0e0}
.ssd-st-ok{border-color:#1f7a4d;color:#7be0ad}.ssd-st-wait{border-color:#8a6a1c;color:#f0cf73}.ssd-st-draft{color:#9aa3b8}
.ssd-move{display:flex;flex-direction:column;gap:2px;font-size:12px;color:#8b93a7}
.ssd select,.ssd textarea{background:#0b0d12;color:#e7e9ee;border:1px solid #2f364b;border-radius:8px;padding:6px 8px;font:inherit;width:100%}
.ssd-field{display:flex;flex-direction:column;gap:4px;font-size:14px;color:#c9d0e0;margin:8px 0;flex:1 1 220px}
.ssd-row{display:flex;gap:14px;flex-wrap:wrap;align-items:center;margin:8px 0}
.ssd-check{display:flex;align-items:center;gap:6px;font-size:14px}
.ssd-previews{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:12px;margin:14px 0}
.ssd-preview{border:1px solid #2b3144;border-radius:10px;padding:12px;background:#141824;display:flex;flex-direction:column;gap:6px}
.ssd-preview p{margin:0;white-space:pre-wrap;word-break:break-word}.ssd-over{border-color:#a33}
.ssd-count{font-size:12px;color:#8b93a7}.ssd-warn{font-size:13px;color:#ff9b9b}
.ssd-btn{background:#2563eb;color:#fff;border:0;border-radius:10px;padding:9px 16px;font:inherit;font-weight:600;cursor:pointer}
.ssd-btn[disabled]{opacity:.45;cursor:not-allowed}.ssd-ghost{background:transparent;border:1px solid #2f364b;color:#c9d0e0}
.ssd-modes{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:10px;margin:12px 0}
.ssd-mode{border:1px solid #232734;border-radius:10px;padding:10px 12px;display:flex;flex-direction:column;gap:2px;cursor:pointer;background:#10131b;font-size:13px;color:#aab1c2}
.ssd-mode strong{color:#e7e9ee;font-size:14px}.ssd-on{border-color:#2563eb;background:#122042}.ssd-mode input{position:absolute;opacity:0;pointer-events:none}
.ssd-mode:focus-within{outline:2px solid #7aa2ff;outline-offset:2px}
.ssd-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;margin:14px 0}
.ssd-card{aspect-ratio:16/9;border-radius:10px;padding:12px;display:flex;flex-direction:column;justify-content:flex-end;gap:2px;color:#fff;position:relative;overflow:hidden}
.ssd-card strong{font-size:17px}.ssd-card span,.ssd-card em{font-size:13px;opacity:.92}
.ssd-logo{position:absolute;top:10px;left:10px;width:30px;height:30px;border-radius:8px;background:#fff;color:#111;display:grid;place-items:center;font-weight:800}
.ssd-nologo{position:absolute;top:10px;left:10px;font-size:11px;opacity:.75}
.ssd-facts{list-style:none;padding:0;margin:8px 0;display:grid;gap:4px;font-size:14px;color:#c9d0e0}
.ssd-flow{display:flex;flex-wrap:wrap;gap:8px;list-style:none;padding:0;margin:12px 0}
.ssd-flow li{border:1px solid #2b3144;border-radius:999px;padding:5px 12px;font-size:13px;color:#8b93a7}
.ssd-flow .ssd-done{color:#7be0ad;border-color:#1f7a4d}.ssd-flow .ssd-now{background:#2563eb;color:#fff;border-color:#2563eb}
.ssd-cta{margin-top:28px;display:flex;gap:12px;flex-wrap:wrap}
.ssd-top-actions{display:flex;align-items:center;gap:16px}.ssd-link{color:#8b93a7;font-size:14px;text-decoration:none}.ssd-link:hover{color:#fff}.ssd-legal{display:flex;gap:16px;margin-top:8px}.ssd-legal a{color:#9db4ff}.ssd-foot{margin-top:30px;color:#8b93a7;font-size:13px;border-top:1px solid #232734;padding-top:16px}
@media (prefers-reduced-motion:no-preference){.ssd-btn,.ssd-tab{transition:background .15s}}
`;

export default function SmartSocialDemo({ openUrl = '/social', aboutUrl = '/smartsocial/', iconSrc = '/smartsocial/icon-192.png', hostName = 'SmartVideo', homeUrl, legal }: SmartSocialDemoProps) {
  const [tab, setTab] = useState<TabId>('calendar');
  return (
    <div className="ssd" data-testid="smartsocial-demo">
      <style>{CSS}</style>
      <div className="ssd-wrap">
        <header className="ssd-top">
          <div className="ssd-brand"><img src={iconSrc} alt="" width={32} height={32} />SmartSocial</div>
          <span className="ssd-top-actions">
            {homeUrl && <a className="ssd-link" href={homeUrl} data-testid="demo-home-link">Back to {hostName}</a>}
            <a className="ssd-btn" href={openUrl}>Open SmartSocial</a>
          </span>
        </header>
        <h1>Try SmartSocial</h1>
        <p className="ssd-lead">Four small working samples of the social workspace: plan the week, write a post, turn a spreadsheet into videos and walk a post through approval.</p>
        <p className="ssd-banner" data-testid="demo-banner">This is a demo with made-up sample data. Nothing is saved, generated, sent or posted, and you do not need to sign in.</p>
        <ol className="ssd-steps">{STEPS.map((s) => <li key={s.title}><strong>{s.title}</strong><span>{s.body}</span></li>)}</ol>
        <div className="ssd-tabs" role="tablist" aria-label="Demos">
          {TABS.map((t) => (
            <button key={t.id} id={`ssd-tab-${t.id}`} role="tab" type="button" className="ssd-tab" aria-selected={tab === t.id} aria-controls="ssd-panel" onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="ssd-panel" id="ssd-panel" role="tabpanel" aria-labelledby={`ssd-tab-${tab}`}>
          {tab === 'calendar' && <CalendarDemo />}
          {tab === 'composer' && <ComposerDemo />}
          {tab === 'bulk' && <BulkDemo />}
          {tab === 'approvals' && <ApprovalsDemo />}
        </div>
        <div className="ssd-cta">
          <a className="ssd-btn" href={openUrl}>Open SmartSocial</a>
          <a className="ssd-btn ssd-ghost" href={aboutUrl}>About SmartSocial</a>
        </div>
        <p className="ssd-foot">
          SmartSocial is part of {hostName}. It is built on the open-source Postmill project (AGPL-3.0). Access comes with {hostName} full access.
          {(legal?.termsUrl || legal?.privacyUrl || legal?.supportUrl) && (
            <span className="ssd-legal" data-testid="demo-legal">
              {legal?.termsUrl && <a href={legal.termsUrl}>Terms</a>}
              {legal?.privacyUrl && <a href={legal.privacyUrl}>Privacy</a>}
              {legal?.supportUrl && <a href={legal.supportUrl}>Support</a>}
            </span>
          )}
        </p>
      </div>
    </div>
  );
}
