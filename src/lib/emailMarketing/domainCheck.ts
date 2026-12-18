// Domain health and email-sending readiness. All network access goes through the injected `DomainIo`
// so the logic is testable with fixtures; domainCheckNode.ts supplies the real DNS / TLS / RDAP.
//
// Wording rule: this reports configuration READINESS. It never promises inbox placement, and it
// does not send mail.
import { parsePublicHostname, isPrivateAddress } from './hostname';
import {
  DKIM_SELECTORS, SPF_LOOKUP_LIMIT, countSpfLookups, parseDkim, parseDmarc, parseSpf, selectDmarc, selectSpf,
  type DkimProbe, type DmarcParsed, type Finding, type SpfParsed,
} from './dnsRecords';

export type Mx = { exchange: string; priority: number }
export type TlsInfo = {
  protocol: string; authorized: boolean; authorizationError: string
  issuer: string; subject: string; validFrom: string; validTo: string; daysLeft: number | null; altNames: string[]
}
export type RdapInfo = { registrar: string; registered: string; expires: string; lastChanged: string; ageDays: number | null; statuses: string[] }

export interface DomainIo {
  /** TXT strings of a name (each record's chunks joined). Empty when none; throws only when every resolver failed. */
  txt(name: string): Promise<string[]>
  mx(name: string): Promise<Mx[]>
  /** A and AAAA addresses. */
  addresses(name: string): Promise<string[]>
  tls(ip: string, hostname: string): Promise<TlsInfo>
  rdap(domain: string): Promise<RdapInfo | null>
}

export type Section<T> = { status: 'ok' | 'unavailable'; error?: string; data?: T }

export type DomainReport = {
  domain: string
  checkedAt: string
  spf: Section<{ status: 'missing' | 'multiple' | 'ok'; records: string[]; parsed?: SpfParsed; lookups?: number; lookupLimit: number; lookupsExceeded?: boolean; lookupNotes: string[]; findings: Finding[] }>
  dmarc: Section<{ status: 'missing' | 'multiple' | 'ok'; records: string[]; parsed?: DmarcParsed; findings: Finding[] }>
  dkim: Section<{ probes: DkimProbe[]; anyFound: boolean; note: string }>
  mx: Section<{ records: Mx[]; findings: Finding[] }>
  certificate: Section<TlsInfo & { findings: Finding[]; connectedTo: string }>
  registration: Section<(RdapInfo & { findings: Finding[] }) | null>
  readiness: { score: number; level: 'strong' | 'fair' | 'needs-work'; summary: string; strengths: string[]; actions: string[] }
  limitations: string[]
}

export const LIMITATIONS = [
  'This is a readiness check of published DNS and certificate settings. It cannot show where your mail lands, and it does not send any mail.',
  'DKIM selectors are guessed from a short list of common names. "Not found" means those names are not published, not that DKIM is missing: your sender may use another selector.',
  'Domain age and registrar come from public registration (RDAP) data, which some registries redact or omit.',
];

export class DomainCheckError extends Error {
  constructor(public code: 'invalid-domain' | 'private-address' | 'unresolvable', message: string) { super(message); }
}

const wrap = async <T>(fn: () => Promise<T>): Promise<Section<T>> => {
  try { return { status: 'ok', data: await fn() }; } catch (e) { return { status: 'unavailable', error: e instanceof Error ? e.message.split('\n')[0].slice(0, 200) : 'failed' }; }
};

/** Resolves the name and refuses it when ANY address is non-public (so a mixed answer cannot slip through). */
export async function resolvePublicAddresses(io: Pick<DomainIo, 'addresses'>, hostname: string): Promise<string[]> {
  let addrs: string[] = [];
  try { addrs = await io.addresses(hostname); } catch { addrs = []; }
  if (!addrs.length) throw new DomainCheckError('unresolvable', 'That domain has no web address (A or AAAA record), so its certificate cannot be checked.');
  if (addrs.some(isPrivateAddress)) throw new DomainCheckError('private-address', 'That name points at a private or internal address and is not checked.');
  return addrs;
}

function certFindings(t: TlsInfo, hostname: string): Finding[] {
  const out: Finding[] = [];
  if (!t.authorized) out.push({ level: 'problem', message: `The certificate is not trusted${t.authorizationError ? ` (${t.authorizationError})` : ''}.` });
  if (t.daysLeft !== null) {
    if (t.daysLeft < 0) out.push({ level: 'problem', message: `The certificate expired ${-t.daysLeft} days ago.` });
    else if (t.daysLeft < 14) out.push({ level: 'warning', message: `The certificate expires in ${t.daysLeft} days.` });
    else out.push({ level: 'ok', message: `The certificate is valid for ${t.daysLeft} more days.` });
  }
  const covered = t.altNames.some((n) => n === hostname || (n.startsWith('*.') && hostname.endsWith(n.slice(1)) && hostname.split('.').length === n.split('.').length));
  if (t.altNames.length && !covered) out.push({ level: 'warning', message: 'The certificate names do not list this domain.' });
  if (/^TLSv1(\.0|\.1)?$/.test(t.protocol) || /^SSL/i.test(t.protocol)) out.push({ level: 'warning', message: `The site negotiated an outdated protocol (${t.protocol}).` });
  else if (t.protocol) out.push({ level: 'ok', message: `The site negotiated ${t.protocol}.` });
  return out;
}

function regFindings(r: RdapInfo): Finding[] {
  const out: Finding[] = [];
  if (r.ageDays !== null) {
    out.push(r.ageDays < 90
      ? { level: 'warning', message: `The domain was registered only ${r.ageDays} days ago: brand-new domains usually need a gradual warm-up before bulk sending.` }
      : { level: 'ok', message: `The domain was registered about ${Math.round(r.ageDays / 365 * 10) / 10} years ago.` });
  }
  if (r.expires) {
    const left = Math.round((Date.parse(r.expires) - Date.now()) / 86_400_000);
    if (Number.isFinite(left) && left < 30) out.push({ level: left < 0 ? 'problem' : 'warning', message: left < 0 ? 'The registration has passed its expiry date.' : `The registration expires in ${left} days.` });
  }
  return out;
}

export async function runDomainCheck(input: unknown, io: DomainIo, now = new Date()): Promise<DomainReport> {
  const parsed = parsePublicHostname(input);
  if (!parsed.ok) throw new DomainCheckError('invalid-domain', parsed.reason);
  const domain = parsed.hostname;
  // Refuse before any TLS: the same addresses are what the certificate probe connects to.
  const addresses = await resolvePublicAddresses(io, domain).catch((e) => {
    if (e instanceof DomainCheckError && e.code === 'private-address') throw e;
    return null; // a domain with no website can still be checked for mail records
  });

  const txtRoot = await wrap(() => io.txt(domain));
  const spf: DomainReport['spf'] = txtRoot.status === 'ok' ? await wrap(async () => {
    const sel = selectSpf(txtRoot.data!);
    if (sel.status === 'missing') return { status: 'missing' as const, records: [], lookupLimit: SPF_LOOKUP_LIMIT, lookupNotes: [], findings: [{ level: 'problem' as const, message: 'No SPF record is published, so receivers cannot check which servers may send for this domain.' }] };
    if (sel.status === 'multiple') return { status: 'multiple' as const, records: sel.records, lookupLimit: SPF_LOOKUP_LIMIT, lookupNotes: [], findings: [{ level: 'problem' as const, message: `${sel.records.length} SPF records are published. Receivers treat more than one as a permanent error: merge them into a single record.` }] };
    const p = parseSpf(sel.record);
    const count = await countSpfLookups(domain, sel.record, (n) => io.txt(n));
    const findings = [...p.findings];
    if (count.exceeded) findings.push({ level: 'problem', message: `SPF needs ${count.lookups} DNS lookups; the limit is ${SPF_LOOKUP_LIMIT}. Receivers may treat it as a permanent error.` });
    else findings.push({ level: 'ok', message: `SPF needs ${count.lookups} of ${SPF_LOOKUP_LIMIT} allowed DNS lookups${count.truncated ? ' (at least; the check stopped following includes early)' : ''}.` });
    return { status: 'ok' as const, records: [sel.record], parsed: p, lookups: count.lookups, lookupLimit: SPF_LOOKUP_LIMIT, lookupsExceeded: count.exceeded, lookupNotes: count.problems, findings };
  }) : { status: 'unavailable', error: txtRoot.error };

  const dmarc: DomainReport['dmarc'] = await wrap(async () => {
    const sel = selectDmarc(await io.txt(`_dmarc.${domain}`));
    if (sel.status === 'missing') return { status: 'missing' as const, records: [], findings: [{ level: 'problem' as const, message: 'No DMARC record is published at _dmarc. Major mailbox providers expect bulk senders to have one.' }] };
    if (sel.status === 'multiple') return { status: 'multiple' as const, records: sel.records, findings: [{ level: 'problem' as const, message: 'More than one DMARC record is published, so receivers ignore DMARC.' }] };
    const p = parseDmarc(sel.record);
    return { status: 'ok' as const, records: [sel.record], parsed: p, findings: p.findings };
  });

  const dkim: DomainReport['dkim'] = await wrap(async () => {
    const probes = await Promise.all(DKIM_SELECTORS.map(async (s) => {
      try { return parseDkim(s, await io.txt(`${s}._domainkey.${domain}`)); } catch { return parseDkim(s, []); }
    }));
    const anyFound = probes.some((p) => p.found && !p.revoked);
    return {
      probes, anyFound,
      note: anyFound
        ? 'At least one common DKIM selector is published.'
        : `Selector not found at: ${DKIM_SELECTORS.join(', ')}. Your mail provider may sign with a different selector, so this does not prove DKIM is missing.`,
    };
  });

  const mx: DomainReport['mx'] = await wrap(async () => {
    const records = (await io.mx(domain)).sort((a, b) => a.priority - b.priority);
    const findings: Finding[] = records.length
      ? [{ level: 'ok', message: `${records.length} mail server record${records.length > 1 ? 's' : ''} (MX) published.` }]
      : [{ level: 'warning', message: 'No MX record: this domain cannot receive replies or bounces by itself.' }];
    return { records, findings };
  });

  const certificate: DomainReport['certificate'] = !addresses
    ? { status: 'unavailable', error: 'No web address (A/AAAA) is published for this domain.' }
    : await wrap(async () => {
      const t = await io.tls(addresses[0], domain);
      return { ...t, connectedTo: 'port 443', findings: certFindings(t, domain) };
    });

  const registration: DomainReport['registration'] = await wrap(async () => {
    const r = await io.rdap(domain);
    return r ? { ...r, findings: regFindings(r) } : null;
  });

  return { domain, checkedAt: now.toISOString(), spf, dmarc, dkim, mx, certificate, registration, readiness: assessReadiness({ spf, dmarc, dkim, mx, certificate, registration }), limitations: LIMITATIONS };
}

type Parts = Pick<DomainReport, 'spf' | 'dmarc' | 'dkim' | 'mx' | 'certificate' | 'registration'>

/** Scores the setup out of 100. A score describes configuration, not delivery. */
export function assessReadiness(r: Parts): DomainReport['readiness'] {
  let score = 0;
  const strengths: string[] = [];
  const actions: string[] = [];
  const s = r.spf.data;
  if (s?.status === 'ok') {
    const all = s.parsed?.all;
    if (s.lookupsExceeded) { score += 10; actions.push('Reduce SPF to 10 or fewer DNS lookups (drop unused includes).'); }
    else if (all === '-' || all === '~') { score += 25; strengths.push('SPF is published with a soft or hard fail policy.'); }
    else if (all === '+') actions.push('Replace "+all" in SPF: it allows anyone to send as you.');
    else { score += 10; actions.push('End the SPF record with "~all" or "-all".'); }
  } else if (s?.status === 'multiple') actions.push('Merge the multiple SPF records into one.');
  else if (r.spf.status === 'ok') actions.push('Publish an SPF record listing the services that send your mail.');
  const d = r.dmarc.data;
  if (d?.status === 'ok') {
    const p = d.parsed?.policy;
    if (p === 'reject' || p === 'quarantine') { score += 30; strengths.push(`DMARC is published with policy "${p}".`); }
    else if (p === 'none') { score += 15; actions.push('Move DMARC from "none" to "quarantine" once your reports look clean.'); }
    else actions.push('Fix the DMARC record: it needs a valid p= policy.');
    if (!d.parsed?.rua.length) actions.push('Add a DMARC rua= address to receive aggregate reports.');
  } else if (d?.status === 'multiple') actions.push('Keep only one DMARC record.');
  else if (r.dmarc.status === 'ok') actions.push('Publish a DMARC record at _dmarc (start with p=none and a rua= address).');
  if (r.dkim.data?.anyFound) { score += 20; strengths.push('A common DKIM selector is published.'); }
  else if (r.dkim.status === 'ok') actions.push('Confirm in your mail provider that DKIM signing is on (its selector was not among the common names checked).');
  if (r.mx.data?.records.length) { score += 10; strengths.push('MX records are published.'); } else if (r.mx.status === 'ok') actions.push('Publish MX records so replies and bounces reach you.');
  const c = r.certificate.data;
  if (c && c.authorized && (c.daysLeft ?? 1) > 0) { score += 10; strengths.push('The website certificate is trusted and current.'); }
  else if (c) actions.push('Fix the website certificate (trust, expiry or name mismatch).');
  const age = r.registration.data?.ageDays;
  if (typeof age === 'number') { if (age >= 365) { score += 5; strengths.push('The domain is more than a year old.'); } else if (age < 90) actions.push('The domain is new: warm it up gradually before bulk sending.'); }
  // Checks that could not run do not count as passed; score is out of the points that were reachable.
  const reachable = 25 + 30 + 20 + 10 + (r.certificate.status === 'ok' || c ? 10 : 0) + (typeof age === 'number' ? 5 : 0);
  const pct = Math.round((score / reachable) * 100);
  const level = pct >= 80 ? 'strong' : pct >= 50 ? 'fair' : 'needs-work';
  const summary = level === 'strong'
    ? 'The published settings look ready for sending. Inbox placement still depends on list quality, content and sender reputation.'
    : level === 'fair'
      ? 'Some email-authentication settings are in place and others need attention before you send at volume.'
      : 'Key email-authentication settings are missing or weak. Fix these before sending campaigns from this domain.';
  return { score: pct, level, summary, strengths, actions };
}

// ---------- DNS-over-HTTPS JSON (dns.google and cloudflare-dns.com share this shape) ----------

export const DOH_TYPES = { A: 1, MX: 15, TXT: 16, AAAA: 28 } as const;

type DohAnswer = { name?: string; type: number; data: string }
export type DohJson = { Status?: number; Answer?: DohAnswer[] }

/** TXT chunks in a DoH answer arrive as one quoted string per record, possibly several "a" "b" segments. */
export function parseDohTxt(json: DohJson): string[] {
  return (json.Answer || []).filter((a) => a.type === DOH_TYPES.TXT).map((a) => {
    const parts = [...String(a.data).matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
    return parts.length ? parts.join('') : String(a.data);
  });
}
export function parseDohMx(json: DohJson): Mx[] {
  return (json.Answer || []).filter((a) => a.type === DOH_TYPES.MX).map((a) => {
    const [pri, ...host] = String(a.data).trim().split(/\s+/);
    return { priority: Number(pri) || 0, exchange: host.join(' ').replace(/\.$/, '').toLowerCase() };
  }).filter((m) => m.exchange && m.exchange !== '');
}
export function parseDohAddresses(json: DohJson): string[] {
  return (json.Answer || []).filter((a) => a.type === DOH_TYPES.A || a.type === DOH_TYPES.AAAA).map((a) => String(a.data).trim());
}

// ---------- RDAP ----------

type RdapJson = {
  events?: { eventAction?: string; eventDate?: string }[]
  status?: string[]
  entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[]
}

export function parseRdap(json: RdapJson, now = Date.now()): RdapInfo {
  const ev = (a: string) => json.events?.find((e) => e.eventAction === a)?.eventDate || '';
  const registered = ev('registration');
  const reg = json.entities?.find((e) => e.roles?.includes('registrar'));
  const fn = reg?.vcardArray?.[1]?.find((f) => f[0] === 'fn')?.[3];
  const t = Date.parse(registered);
  return {
    registrar: typeof fn === 'string' ? fn : '', registered, expires: ev('expiration'), lastChanged: ev('last changed'),
    ageDays: Number.isFinite(t) ? Math.max(0, Math.floor((now - t) / 86_400_000)) : null, statuses: json.status || [],
  };
}

// ---------- Readable reports ----------

export type ReportSection = { title: string; lines: string[] }

/** The five reports the studio shows: email marketing audit, SPF/DKIM/DMARC, readiness, domain background, website security. */
export function buildReports(r: DomainReport): ReportSection[] {
  const f = (list: Finding[] | undefined) => (list || []).map((x) => `${{ ok: 'OK', info: 'Note', warning: 'Check', problem: 'Fix' }[x.level]}: ${x.message}`);
  const na = (s: Section<unknown>) => (s.status === 'unavailable' ? [`Could not be checked (${s.error || 'no answer'}).`] : null);
  const spfLines = na(r.spf) || [r.spf.data!.parsed ? `SPF record: ${r.spf.data!.records[0]}` : `SPF: ${r.spf.data!.status}`, ...f(r.spf.data!.findings), ...r.spf.data!.lookupNotes];
  const dmarcLines = na(r.dmarc) || [r.dmarc.data!.records[0] ? `DMARC record: ${r.dmarc.data!.records[0]}` : 'DMARC: none published', ...f(r.dmarc.data!.findings)];
  const dkimLines = na(r.dkim) || [r.dkim.data!.note, ...r.dkim.data!.probes.filter((p) => p.found).map((p) => `Selector "${p.selector}": ${p.revoked ? 'revoked (empty key)' : `published (${p.keyType}${p.weakKey ? ', short key, 2048-bit is recommended' : ''})`}`)];
  const mxLines = na(r.mx) || [...r.mx.data!.records.map((m) => `MX ${m.priority} ${m.exchange}`), ...f(r.mx.data!.findings)];
  const cert = r.certificate.data;
  const reg = r.registration.data;
  return [
    { title: 'Email marketing audit', lines: [r.readiness.summary, ...r.readiness.strengths.map((s) => `Good: ${s}`), ...r.readiness.actions.map((a) => `To do: ${a}`)] },
    { title: 'SPF, DKIM and DMARC report', lines: ['SPF', ...spfLines, 'DKIM', ...dkimLines, 'DMARC', ...dmarcLines, 'MX', ...mxLines] },
    { title: 'Deliverability readiness assessment', lines: [`Readiness: ${r.readiness.score}/100 (${r.readiness.level.replace('-', ' ')}).`, r.readiness.summary, ...r.limitations] },
    { title: 'Domain background report', lines: na(r.registration) || (reg ? [`Registrar: ${reg.registrar || 'not published'}`, `Registered: ${reg.registered || 'not published'}`, `Expires: ${reg.expires || 'not published'}`, ...f(reg.findings)] : ['No public registration data was returned for this domain.']) },
    { title: 'Website security (certificate) report', lines: na(r.certificate) || (cert ? [`Issuer: ${cert.issuer || 'unknown'}`, `Valid until: ${cert.validTo}`, `Names: ${cert.altNames.slice(0, 8).join(', ') || 'none listed'}`, `Protocol: ${cert.protocol || 'unknown'}`, ...f(cert.findings)] : ['No certificate information.']) },
  ];
}
