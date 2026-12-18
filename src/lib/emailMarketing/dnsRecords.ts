// Parsers for the email-authentication records a domain publishes (SPF, DMARC, DKIM).
// Pure functions over TXT strings so they can be tested with fixtures. They describe what is
// published; they do not prove that mail reaches an inbox.

export type Finding = { level: 'ok' | 'info' | 'warning' | 'problem'; message: string }

export const DKIM_SELECTORS = ['google', 'default', 'selector1', 'selector2', 'k1', 's1', 'mail'] as const;

// ---------- SPF ----------

export type SpfMechanism = { qualifier: '+' | '-' | '~' | '?'; type: string; value: string }
export type SpfParsed = {
  raw: string
  mechanisms: SpfMechanism[]
  includes: string[]
  redirect: string
  all: '+' | '-' | '~' | '?' | ''
  findings: Finding[]
}

const SPF_TYPES = new Set(['all', 'include', 'a', 'mx', 'ptr', 'ip4', 'ip6', 'exists']);

export const isSpfRecord = (txt: string) => /^v=spf1(\s|$)/i.test(String(txt || '').trim());

export function parseSpf(record: string): SpfParsed {
  const raw = String(record || '').trim();
  const findings: Finding[] = [];
  const mechanisms: SpfMechanism[] = [];
  const includes: string[] = [];
  let redirect = '';
  let all: SpfParsed['all'] = '';
  for (const term of raw.split(/\s+/).slice(1).filter(Boolean)) {
    const mod = term.match(/^(redirect|exp)=(.+)$/i);
    if (mod) { if (mod[1].toLowerCase() === 'redirect') redirect = mod[2].toLowerCase(); continue; }
    const m = term.match(/^([+\-~?])?([a-z0-9]+)(?:[:=/](.*))?$/i);
    if (!m) { findings.push({ level: 'warning', message: `Unrecognised SPF term "${term}".` }); continue; }
    const qualifier = (m[1] || '+') as SpfMechanism['qualifier'];
    const type = m[2].toLowerCase();
    if (!SPF_TYPES.has(type)) { findings.push({ level: 'warning', message: `Unknown SPF mechanism "${term}".` }); continue; }
    const value = (m[3] || '').toLowerCase();
    mechanisms.push({ qualifier, type, value });
    if (type === 'include' && value) includes.push(value);
    if (type === 'all') all = qualifier;
    if (type === 'ptr') findings.push({ level: 'warning', message: 'The "ptr" mechanism is discouraged: it is slow and unreliable.' });
  }
  if (all === '+') findings.push({ level: 'problem', message: 'SPF ends in "+all", which authorises every server on the internet to send as this domain.' });
  else if (all === '?') findings.push({ level: 'warning', message: 'SPF ends in "?all" (neutral): it states no policy for other senders.' });
  else if (all === '~') findings.push({ level: 'ok', message: 'SPF ends in "~all" (soft fail): common and accepted, "-all" is stricter.' });
  else if (all === '-') findings.push({ level: 'ok', message: 'SPF ends in "-all" (hard fail): only the listed senders are authorised.' });
  else if (!redirect) findings.push({ level: 'warning', message: 'SPF has no "all" term or redirect, so receivers have no default policy for other senders.' });
  if (mechanisms.findIndex((x) => x.type === 'all') >= 0 && mechanisms.findIndex((x) => x.type === 'all') < mechanisms.length - 1) {
    findings.push({ level: 'info', message: 'Terms after "all" are ignored by receivers.' });
  }
  return { raw, mechanisms, includes, redirect, all, findings };
}

export type SpfSelection =
  | { status: 'missing' }
  | { status: 'multiple'; records: string[] }
  | { status: 'ok'; record: string }

/** A domain must publish exactly one SPF record: two is a permanent error for receivers. */
export function selectSpf(txts: string[]): SpfSelection {
  const records = txts.filter(isSpfRecord);
  if (!records.length) return { status: 'missing' };
  if (records.length > 1) return { status: 'multiple', records };
  return { status: 'ok', record: records[0] };
}

export const SPF_LOOKUP_LIMIT = 10;

/**
 * Counts the DNS lookups SPF evaluation would make (include, a, mx, ptr, exists, redirect), following
 * includes and redirects. `getTxt` returns the domain's TXT strings. Stops after `maxFetches` queries
 * and says so, so one odd record cannot make the endpoint fan out.
 */
export async function countSpfLookups(
  domain: string,
  firstRecord: string,
  getTxt: (name: string) => Promise<string[]>,
  maxFetches = 14,
): Promise<{ lookups: number; exceeded: boolean; truncated: boolean; problems: string[] }> {
  let lookups = 0;
  let fetches = 0;
  let truncated = false;
  const problems: string[] = [];
  const seen = new Set<string>([domain.toLowerCase()]);
  const walk = async (record: string, depth: number): Promise<void> => {
    const parsed = parseSpf(record);
    const next: string[] = [];
    for (const mech of parsed.mechanisms) {
      if (['include', 'a', 'mx', 'ptr', 'exists'].includes(mech.type)) lookups += 1;
      if (mech.type === 'include' && mech.value) next.push(mech.value);
    }
    if (parsed.redirect) { lookups += 1; next.push(parsed.redirect); }
    for (const target of next) {
      if (seen.has(target)) { problems.push(`SPF loops back to ${target}.`); continue; }
      seen.add(target);
      if (depth >= 6 || fetches >= maxFetches) { truncated = true; continue; }
      fetches += 1;
      let txts: string[] = [];
      try { txts = await getTxt(target); } catch { problems.push(`Could not read the SPF record of ${target}.`); continue; }
      const sel = selectSpf(txts);
      if (sel.status === 'ok') await walk(sel.record, depth + 1);
      else problems.push(sel.status === 'missing' ? `${target} has no SPF record (included but empty).` : `${target} publishes more than one SPF record.`);
    }
  };
  await walk(firstRecord, 0);
  return { lookups, exceeded: lookups > SPF_LOOKUP_LIMIT, truncated, problems };
}

// ---------- DMARC ----------

export type DmarcParsed = {
  raw: string
  policy: 'none' | 'quarantine' | 'reject' | ''
  subdomainPolicy: 'none' | 'quarantine' | 'reject' | ''
  pct: number
  rua: string[]
  ruf: string[]
  adkim: string
  aspf: string
  findings: Finding[]
}

export const isDmarcRecord = (txt: string) => /^v=DMARC1\s*(;|$)/i.test(String(txt || '').trim());

const POLICIES = ['none', 'quarantine', 'reject'] as const;
const pol = (v: string): DmarcParsed['policy'] => (POLICIES as readonly string[]).includes(v.toLowerCase()) ? (v.toLowerCase() as DmarcParsed['policy']) : '';

export function parseDmarc(record: string): DmarcParsed {
  const raw = String(record || '').trim();
  const tags = new Map<string, string>();
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > 0) tags.set(part.slice(0, i).trim().toLowerCase(), part.slice(i + 1).trim());
  }
  const policy = pol(tags.get('p') || '');
  const subdomainPolicy = pol(tags.get('sp') || '');
  const pctRaw = tags.get('pct');
  const pctNum = pctRaw === undefined ? 100 : Number(pctRaw);
  const pct = Number.isFinite(pctNum) ? Math.min(100, Math.max(0, Math.round(pctNum))) : 100;
  const list = (k: string) => (tags.get(k) || '').split(',').map((s) => s.trim()).filter(Boolean);
  const rua = list('rua');
  const ruf = list('ruf');
  const findings: Finding[] = [];
  if (!policy) findings.push({ level: 'problem', message: 'The DMARC record has no valid "p=" policy (none, quarantine or reject), so receivers ignore it.' });
  else if (policy === 'none') findings.push({ level: 'warning', message: 'DMARC policy is "none": it monitors only and does not ask receivers to act on failures.' });
  else if (policy === 'quarantine') findings.push({ level: 'ok', message: 'DMARC policy is "quarantine".' });
  else findings.push({ level: 'ok', message: 'DMARC policy is "reject".' });
  if (policy && policy !== 'none' && pct < 100) findings.push({ level: 'info', message: `Only ${pct}% of failing mail is subject to the policy (pct=${pct}).` });
  if (subdomainPolicy === 'none' && policy && policy !== 'none') findings.push({ level: 'warning', message: 'The subdomain policy (sp=none) is weaker than the main policy.' });
  if (!rua.length) findings.push({ level: 'info', message: 'No aggregate report address (rua=), so you will not receive DMARC reports.' });
  for (const r of rua) if (!/^mailto:/i.test(r)) findings.push({ level: 'warning', message: `Report address "${r}" is not a mailto: address.` });
  return { raw, policy, subdomainPolicy, pct, rua, ruf, adkim: tags.get('adkim') || 'r', aspf: tags.get('aspf') || 'r', findings };
}

export type DmarcSelection =
  | { status: 'missing' }
  | { status: 'multiple'; records: string[] }
  | { status: 'ok'; record: string }

export function selectDmarc(txts: string[]): DmarcSelection {
  const records = txts.filter(isDmarcRecord);
  if (!records.length) return { status: 'missing' };
  if (records.length > 1) return { status: 'multiple', records };
  return { status: 'ok', record: records[0] };
}

// ---------- DKIM ----------

export type DkimProbe = { selector: string; found: boolean; keyType: string; revoked: boolean; weakKey: boolean }

/** A DKIM key record: v=DKIM1 and/or a p= public key. An empty p= means the key was revoked. */
export function parseDkim(selector: string, txts: string[]): DkimProbe {
  const rec = txts.find((t) => /(^|;)\s*(v=DKIM1|p=)/i.test(t));
  if (!rec) return { selector, found: false, keyType: '', revoked: false, weakKey: false };
  const tag = (k: string) => (rec.match(new RegExp(`(?:^|;)\\s*${k}=([^;]*)`, 'i'))?.[1] || '').replace(/\s+/g, '');
  const p = tag('p');
  const keyType = (tag('k') || 'rsa').toLowerCase();
  // 1024-bit RSA keys base64 to about 216 characters, 2048-bit to about 392.
  const weakKey = keyType === 'rsa' && p.length > 0 && p.length < 300;
  return { selector, found: true, keyType, revoked: p === '', weakKey };
}
