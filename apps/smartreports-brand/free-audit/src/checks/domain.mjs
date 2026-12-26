import { finding as f, result } from '../util.mjs';

const DKIM_SELECTORS = ['default', 'google', 'selector1', 'selector2', 'k1', 's1', 's2', 'mail', 'dkim'];

// A name that has no such record answers "no data" or "not found": that is a fact about the domain. A lookup that times out or is refused says nothing about
// the domain, so it is reported as "could not be checked" and never scored as a missing record.
const NO_RECORD = new Set(['ENODATA', 'ENOTFOUND', 'NXDOMAIN', 'ENOENT']);
const look = async (fn) => { try { return { ok: true, value: await fn() }; } catch (e) { return { ok: NO_RECORD.has(e && e.code), value: [] }; } };
const txt = async (r, name) => { const x = await look(async () => (await r.resolveTxt(name)).map((c) => c.join(''))); return x; };

/** Email-domain health (MX, SPF, DMARC, DKIM) and how old the domain is. DNS lookups are public and need no key. */
export async function domain(ctx) {
  const out = [];
  let name = ctx.host;
  const r = ctx.resolver;
  const dns = `DNS records for ${name}`;
  const unchecked = [];
  const mxl = await look(() => r.resolveMx(name));
  let mx = mxl.value;
  // A site on a subdomain usually sends mail from the parent domain.
  if (mxl.ok && !mx.length && name.split('.').length > 2) {
    const parent = name.split('.').slice(1).join('.');
    const m = await look(() => r.resolveMx(parent));
    if (m.ok && m.value.length) { mx = m.value; name = parent; }
  }
  if (!mxl.ok) { unchecked.push('mail servers'); out.push(f('info', `The mail servers (MX records) for ${name} could not be looked up because the DNS lookup did not answer, so they were not scored.`, undefined, 1, dns)); }
  else out.push(mx.length ? f('pass', `Email is set up for ${name} (${mx.length} mail server${mx.length > 1 ? 's' : ''}).`, undefined, 2) : f('warn', `${name} has no mail servers (MX records), so it cannot receive email at this address.`, 'Add MX records from your email provider.', 2));

  const spfl = await txt(r, name);
  const spf = spfl.value.find((t) => /^v=spf1/i.test(t));
  // The qualifier on the "all" mechanism decides the policy, and an omitted qualifier means "+" (everyone is allowed). null: no "all" at all.
  const spfAll = spf ? ((spf.split(/\s+/).map((t) => /^([+?~-]?)all$/i.exec(t)).find(Boolean) || [])[1] ?? null) : null;
  if (!spfl.ok) { unchecked.push('SPF'); out.push(f('info', 'The SPF record could not be looked up because the DNS lookup did not answer, so it was not scored.', undefined, 1, dns)); }
  else if (!spf) out.push(f(mx.length ? 'fail' : 'info', 'No SPF record, so anyone can send email that claims to come from this domain and receivers cannot tell the difference.', 'Publish a TXT record such as "v=spf1 include:_spf.google.com ~all" for your email provider.', 2));
  else if (spfAll === '' || spfAll === '+' || spfAll === '?') out.push(f('fail', 'The SPF record allows anyone to send as this domain.', 'End the record with -all or ~all.', 2));
  else out.push(f('pass', `An SPF record is published (${spfAll === '-' ? 'strict' : 'soft'} policy).`, undefined, 2));

  const dmarcl = await txt(r, `_dmarc.${name}`);
  const dmarc = dmarcl.value.find((t) => /^v=DMARC1/i.test(t));
  // Only a recognized p= value counts; a record with no valid p= sets no policy at all.
  const policy = dmarc ? ((/;\s*p=\s*(none|quarantine|reject)\b/i.exec(dmarc) || [])[1] || '').toLowerCase() || null : null;
  if (!dmarcl.ok) { unchecked.push('DMARC'); out.push(f('info', 'The DMARC record could not be looked up because the DNS lookup did not answer, so it was not scored.', undefined, 1, dns)); }
  else if (!dmarc) out.push(f(mx.length ? 'fail' : 'info', 'No DMARC record, so spoofed email from this domain is not blocked and some providers now reject unauthenticated mail.', 'Publish a TXT record at _dmarc with "v=DMARC1; p=quarantine; rua=mailto:you@yourdomain".', 2));
  else if (!policy) out.push(f('warn', 'The DMARC record has no valid policy (p=), so it does not block spoofed mail.', 'Add p=quarantine (then p=reject) to the _dmarc record, for example "v=DMARC1; p=quarantine; rua=mailto:you@yourdomain".', 2));
  else if (policy === 'none') out.push(f('warn', 'DMARC is set to monitor only (p=none), so spoofed mail is still delivered.', 'Move to p=quarantine, then p=reject, once reports look clean.'));
  else out.push(f('pass', `DMARC is enforced (p=${policy}).`, undefined, 2));

  let dkim = null;
  for (const s of DKIM_SELECTORS) if ((await txt(r, `${s}._domainkey.${name}`)).value.some((t) => /v=DKIM1|k=rsa|p=/i.test(t))) { dkim = s; break; }
  out.push(dkim ? f('pass', `A DKIM key is published (selector “${dkim}”).`) : f('info', 'No DKIM key found at the common selectors. Providers use their own selector names, so this may only mean it is not one we try.'));

  let age = null;
  try {
    const info = await ctx.rdap(name);
    if (info) {
      const years = info.registered ? (ctx.now() - new Date(info.registered).getTime()) / 31_557_600_000 : null;
      const days = info.expires ? Math.floor((new Date(info.expires).getTime() - ctx.now()) / 86_400_000) : null;
      age = { registered: info.registered || null, expires: info.expires || null, years: years === null ? null : Math.round(years * 10) / 10 };
      if (years !== null) out.push(years >= 2 ? f('pass', `The domain has been registered for about ${Math.floor(years)} years.`) : f('info', `The domain was registered recently (about ${Math.max(0, Math.round(years * 12))} months ago), which gives it less search history.`));
      if (days !== null) out.push(days < 0 ? f('fail', 'The domain registration has expired.', 'Renew the domain immediately.', 3) : days < 30 ? f('warn', `The domain registration expires in ${days} days.`, 'Renew it, and turn on auto-renew.', 2) : f('pass', `The domain is paid up for another ${days} days.`));
    } else out.push(f('info', 'The domain registration record could not be looked up for this domain ending.'));
  } catch { out.push(f('info', 'The domain registration record could not be looked up right now.')); }

  out.push(f('info', 'These records show how the domain is set up to send authenticated email. They do not show inbox placement, deliverability or sender reputation.', undefined, 1, dns));

  return result('domain', 'Email and domain health', out, { domain: name, mx: mx.length, spf: Boolean(spf), dmarc: policy, dkimSelector: dkim, age, unchecked });
}
