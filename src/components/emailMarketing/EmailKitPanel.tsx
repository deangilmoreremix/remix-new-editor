/**
 * Email kit: branded email templates (copy HTML, .html download, mail-merge CSV), a domain health / sending readiness
 * check, and a contact data quality report. Nothing here sends mail: the output is for the person's own email tool.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DEFAULT_BRAND, EMAIL_TEMPLATES, contactTokenValues, copyHtml, downloadText, mailMergeCsvFor, renderEmail,
  type BrandKit, type MergeContact, type RenderedEmail,
} from '../../lib/emailMarketing/emailTemplates';
import { buildReports, type DomainReport, type ReportSection } from '../../lib/emailMarketing/domainCheck';
import { auditContactData, type QualityReport } from '../../lib/emailMarketing/contactQuality';

export type EmailKitProps = {
  accent?: string
  /** The campaign's contacts (firstName, lastName, company, email, link, thumbnailUrl). */
  contacts?: MergeContact[]
  brand?: Partial<BrandKit>
  /** Where the domain check lives. */
  domainEndpoint?: string
  /** Bearer token for the domain check, when the host app signs requests. */
  getToken?: () => Promise<string | undefined | null>
}

const field: CSSProperties = { width: '100%', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.14)', borderRadius: 8, color: 'inherit', padding: '8px 10px', fontSize: 13 };
type Tab = 'templates' | 'domain' | 'contacts'

export function EmailKitPanel({ accent = '#d9ff00', contacts = [], brand: brandIn = {}, domainEndpoint = '/api/bizintel/domain-check', getToken }: EmailKitProps) {
  const [tab, setTab] = useState<Tab>('templates');
  const accentBtn: CSSProperties = { background: 'transparent', border: `1px solid ${accent}`, color: accent, borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' };
  const quietBtn: CSSProperties = { background: 'transparent', border: '1px solid rgba(255,255,255,0.25)', color: 'inherit', borderRadius: 8, padding: '6px 12px', fontSize: 13, cursor: 'pointer' };
  const Btn = ({ children, onClick, disabled, quiet }: { children: ReactNode; onClick: () => void; disabled?: boolean; quiet?: boolean }) => (
    <button type="button" onClick={onClick} disabled={disabled} style={{ ...(quiet ? quietBtn : accentBtn), opacity: disabled ? 0.5 : 1 }}>{children}</button>
  );

  // ----- templates -----
  const [tplId, setTplId] = useState(EMAIL_TEMPLATES[0].id);
  const [stepIdx, setStepIdx] = useState(0);
  const [brand, setBrand] = useState<BrandKit>({ ...DEFAULT_BRAND, primary: accent, ...brandIn } as BrandKit);
  const [sample, setSample] = useState({ firstName: 'Alex', company: 'Globex', sender: '', link: 'https://example.com/your-page', thumbnailUrl: '' });
  const [rendered, setRendered] = useState<RenderedEmail | null>(null);
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const tpl = EMAIL_TEMPLATES.find((t) => t.id === tplId) || EMAIL_TEMPLATES[0];
  const step = tpl.steps[Math.min(stepIdx, tpl.steps.length - 1)];
  const first = contacts[0];
  const values = useMemo(() => ({ ...contactTokenValues(first ? (first as Record<string, unknown>) : sample), sender: sample.sender, business: brand.businessName }), [first, sample, brand.businessName]);
  const link = (first?.link as string) || sample.link;
  const thumb = (first?.thumbnailUrl as string) || sample.thumbnailUrl;

  useEffect(() => {
    let live = true;
    setErr('');
    renderEmail(step, brand, { values, link, thumbnailUrl: thumb }).then((r) => { if (live) setRendered(r); }).catch((e) => { if (live) setErr((e as Error).message); });
    return () => { live = false; };
  }, [step, brand, values, link, thumb]);

  const warnings = rendered?.warnings || [];
  async function csv() {
    const rows: MergeContact[] = contacts.length ? contacts : [{ email: '', firstName: sample.firstName, company: sample.company, link: sample.link, thumbnailUrl: sample.thumbnailUrl }];
    downloadText(`${tpl.id}-mail-merge.csv`, await mailMergeCsvFor(tpl, brand, rows, { fallbacks: { sender: sample.sender || 'The team' } }), 'text/csv;charset=utf-8');
  }

  // ----- domain -----
  const [domain, setDomain] = useState('');
  const [dBusy, setDBusy] = useState(false);
  const [dErr, setDErr] = useState('');
  const [report, setReport] = useState<DomainReport | null>(null);
  const [sections, setSections] = useState<ReportSection[]>([]);
  async function check() {
    setDBusy(true); setDErr(''); setReport(null);
    try {
      const token = await getToken?.();
      const res = await fetch(domainEndpoint, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ domain }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.report) throw new Error(json.error || (res.status === 401 ? 'Sign in to run a domain check.' : `The check failed (${res.status}).`));
      setReport(json.report); setSections(buildReports(json.report));
    } catch (e) { setDErr((e as Error).message); } finally { setDBusy(false); }
  }

  // ----- contacts -----
  const [pasted, setPasted] = useState('');
  const quality: QualityReport | null = useMemo(() => {
    const rows = contacts.length ? contacts : pasted.split(/[\s,;]+/).filter(Boolean).map((email) => ({ email }));
    return rows.length ? auditContactData(rows) : null;
  }, [contacts, pasted]);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  const tabs: [Tab, string][] = [['templates', 'Email templates'], ['domain', 'Domain health'], ['contacts', 'Contact data quality']];
  return (
    <section data-email-kit style={{ border: '1px solid rgba(255,255,255,0.12)', borderRadius: 12, padding: 14, fontSize: 13, display: 'flex', flexDirection: 'column', gap: 10 }}>
      <header>
        <strong style={{ fontSize: 14 }}>Email kit</strong>
        <p style={{ margin: '4px 0 0', opacity: 0.7 }}>Nothing here sends mail from our servers. Copy the finished email or the mail-merge file into your own email tool.</p>
      </header>
      <div role="tablist" style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {tabs.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} type="button" onClick={() => setTab(id)} style={{ ...(tab === id ? accentBtn : quietBtn), padding: '4px 10px' }}>{label}</button>)}
      </div>

      {tab === 'templates' && (
        <div style={{ display: 'grid', gap: 8 }}>
          <select aria-label="Template" style={field} value={tplId} onChange={(e) => { setTplId(e.target.value); setStepIdx(0); }}>{EMAIL_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
          <div style={{ opacity: 0.7 }}>{tpl.description}</div>
          {tpl.steps.length > 1 && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {tpl.steps.map((s, i) => <button key={i} type="button" onClick={() => setStepIdx(i)} style={{ ...(i === stepIdx ? accentBtn : quietBtn), padding: '4px 10px' }}>Step {i + 1}{i ? ` (+${s.delayDays} days)` : ''}</button>)}
            </div>
          )}
          <details>
            <summary style={{ cursor: 'pointer' }}>Brand and sample contact</summary>
            <div style={{ display: 'grid', gap: 6, gridTemplateColumns: '1fr 1fr', marginTop: 8 }}>
              <input aria-label="Business name" style={field} value={brand.businessName} onChange={(e) => setBrand({ ...brand, businessName: e.target.value })} placeholder="Business name" />
              <input aria-label="Logo URL" style={field} value={brand.logoUrl} onChange={(e) => setBrand({ ...brand, logoUrl: e.target.value })} placeholder="Logo URL (https)" />
              <label>Main colour <input aria-label="Main colour" type="color" value={brand.primary} onChange={(e) => setBrand({ ...brand, primary: e.target.value })} /></label>
              <label>Background <input aria-label="Background colour" type="color" value={brand.background} onChange={(e) => setBrand({ ...brand, background: e.target.value })} /></label>
              <input aria-label="Footer text" style={{ ...field, gridColumn: '1 / 3' }} value={brand.footerText} onChange={(e) => setBrand({ ...brand, footerText: e.target.value })} placeholder="Footer: address or sign-off" />
              {!first && <>
                <input aria-label="Sample first name" style={field} value={sample.firstName} onChange={(e) => setSample({ ...sample, firstName: e.target.value })} placeholder="Sample first name" />
                <input aria-label="Sample company" style={field} value={sample.company} onChange={(e) => setSample({ ...sample, company: e.target.value })} placeholder="Sample company" />
                <input aria-label="Page link" style={field} value={sample.link} onChange={(e) => setSample({ ...sample, link: e.target.value })} placeholder="Link" />
                <input aria-label="Thumbnail URL" style={field} value={sample.thumbnailUrl} onChange={(e) => setSample({ ...sample, thumbnailUrl: e.target.value })} placeholder="Thumbnail URL" />
              </>}
              <input aria-label="Your name" style={field} value={sample.sender} onChange={(e) => setSample({ ...sample, sender: e.target.value })} placeholder="Your name (signs the email)" />
            </div>
          </details>
          {err && <div role="alert" style={{ color: '#fca5a5' }}>{err}</div>}
          {rendered && (
            <>
              <div><strong>Subject:</strong> {rendered.subject}</div>
              {warnings.map((w) => <div key={w} style={{ opacity: 0.75 }}>Note: {w}</div>)}
              {/* sandbox with no permissions: the preview cannot run scripts or navigate */}
              <iframe title="Email preview" sandbox="" srcDoc={rendered.html} style={{ width: '100%', height: 420, border: '1px solid rgba(255,255,255,0.12)', borderRadius: 8, background: '#fff' }} />
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Btn onClick={async () => setMsg((await copyHtml(rendered.html)) ? 'HTML copied.' : 'Could not copy: use Download .html.')}>Copy HTML</Btn>
                <Btn quiet onClick={() => downloadText(`${tpl.id}-step-${stepIdx + 1}.html`, rendered.html)}>Download .html</Btn>
                <Btn quiet onClick={() => void csv()}>Download mail-merge .csv{tpl.steps.length > 1 ? ` (all ${tpl.steps.length} steps)` : ''}</Btn>
              </div>
              {msg && <div role="status" style={{ opacity: 0.8 }}>{msg}</div>}
            </>
          )}
        </div>
      )}

      {tab === 'domain' && (
        <div style={{ display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, opacity: 0.75 }}>Checks the sending domain&apos;s SPF, DKIM, DMARC and MX records, its website certificate and its registration. It reports readiness from public settings: it cannot say where mail will land.</p>
          <div style={{ display: 'flex', gap: 8 }}>
            <input aria-label="Domain" style={field} value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourcompany.com" onKeyDown={(e) => { if (e.key === 'Enter' && domain.trim() && !dBusy) void check(); }} />
            <Btn onClick={() => void check()} disabled={dBusy || !domain.trim()}>{dBusy ? 'Checking…' : 'Check'}</Btn>
          </div>
          {dErr && <div role="alert" style={{ color: '#fca5a5' }}>{dErr}</div>}
          {report && (
            <div data-domain-report style={{ display: 'grid', gap: 10 }}>
              <div><strong>{report.domain}</strong>: readiness {report.readiness.score}/100 ({report.readiness.level.replace('-', ' ')})</div>
              {sections.map((s) => (
                <div key={s.title}><div style={{ fontWeight: 600, color: accent }}>{s.title}</div>{s.lines.map((l, i) => <div key={i} style={{ opacity: 0.85, wordBreak: 'break-word' }}>{l}</div>)}</div>
              ))}
              <div style={{ opacity: 0.65, fontSize: 12 }}>Checked {new Date(report.checkedAt).toLocaleString()}</div>
            </div>
          )}
        </div>
      )}

      {tab === 'contacts' && (
        <div style={{ display: 'grid', gap: 8 }}>
          {!contacts.length && <textarea aria-label="Email addresses" style={{ ...field, minHeight: 90 }} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste email addresses, separated by spaces, commas or new lines" />}
          {quality ? (
            <div data-quality-report style={{ display: 'grid', gap: 6 }}>
              <div><strong>{quality.cleanCount}</strong> of {quality.total} look clean ({quality.score}%)</div>
              {Object.entries(quality.counts).filter(([, n]) => n > 0).map(([k, n]) => <div key={k} style={{ opacity: 0.85 }}>{k.replace('-', ' ')}: {n}</div>)}
              <div style={{ maxHeight: 160, overflow: 'auto' }}>{quality.issues.slice(0, 50).map((i, n) => <div key={n} style={{ opacity: 0.75 }}>Row {i.index + 1} {i.email}: {i.message}</div>)}</div>
              <div style={{ opacity: 0.65, fontSize: 12 }}>{quality.note}</div>
            </div>
          ) : <div style={{ opacity: 0.7 }}>No contacts yet.</div>}
        </div>
      )}
    </section>
  );
}

export default EmailKitPanel;
