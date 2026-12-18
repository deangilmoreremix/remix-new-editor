// Real network access for runDomainCheck (server only: node:dns, node:tls, fetch).
// DNS goes to the system resolver first; if it fails (not "no such record"), dns.google and then
// cloudflare-dns.com answer over DNS-over-HTTPS. TLS connects to port 443 of an address that was
// already checked as public, with SNI set to the hostname. RDAP comes from rdap.org.
import dns from 'node:dns/promises';
import tls from 'node:tls';
import {
  DOH_TYPES, parseDohAddresses, parseDohMx, parseDohTxt, parseRdap,
  type DohJson, type DomainIo, type Mx, type RdapInfo, type TlsInfo,
} from './domainCheck';

const DOH_ENDPOINTS = ['https://dns.google/resolve', 'https://cloudflare-dns.com/dns-query'];
const TIMEOUT_MS = 5000;

const isEmptyAnswer = (e: unknown) => ['ENODATA', 'ENOTFOUND', 'NXDOMAIN'].includes((e as { code?: string })?.code || '');

async function doh(name: string, type: keyof typeof DOH_TYPES, f: typeof fetch): Promise<DohJson> {
  let last: unknown = new Error('DNS lookup failed');
  for (const base of DOH_ENDPOINTS) {
    try {
      const res = await f(`${base}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`DoH ${res.status}`);
      const json = (await res.json()) as DohJson;
      if (json.Status === 0 || json.Status === 3) return json; // 3 = NXDOMAIN: a real answer
      throw new Error(`DoH status ${json.Status}`);
    } catch (e) { last = e; }
  }
  throw last;
}

const withTimeout = <T>(p: Promise<T>, ms = TIMEOUT_MS): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('timed out')), ms))]);

export function createNodeIo(f: typeof fetch = fetch): DomainIo {
  return {
    async txt(name) {
      try { return (await withTimeout(dns.resolveTxt(name))).map((c) => c.join('')); } catch (e) { if (isEmptyAnswer(e)) return []; }
      return parseDohTxt(await doh(name, 'TXT', f));
    },
    async mx(name) {
      try { return (await withTimeout(dns.resolveMx(name))).map((m): Mx => ({ exchange: m.exchange.toLowerCase(), priority: m.priority })); } catch (e) { if (isEmptyAnswer(e)) return []; }
      return parseDohMx(await doh(name, 'MX', f));
    },
    async addresses(name) {
      const out: string[] = [];
      let failed = 0;
      for (const fn of [dns.resolve4, dns.resolve6]) {
        try { out.push(...(await withTimeout(fn(name)))); } catch (e) { if (!isEmptyAnswer(e)) failed += 1; }
      }
      if (failed === 2 && !out.length) {
        for (const t of ['A', 'AAAA'] as const) { try { out.push(...parseDohAddresses(await doh(name, t, f))); } catch { /* next */ } }
      }
      return out;
    },
    tls(ip, hostname) {
      return new Promise<TlsInfo>((resolve, reject) => {
        const socket = tls.connect({ host: ip, port: 443, servername: hostname, rejectUnauthorized: false, timeout: TIMEOUT_MS, ALPNProtocols: ['http/1.1'] }, () => {
          const c = socket.getPeerCertificate();
          const validTo = c?.valid_to ? new Date(c.valid_to) : null;
          const info: TlsInfo = {
            protocol: socket.getProtocol() || '',
            authorized: socket.authorized,
            authorizationError: socket.authorized ? '' : String(socket.authorizationError || ''),
            issuer: [c?.issuer?.O, c?.issuer?.CN].filter(Boolean).join(' / '),
            subject: String(c?.subject?.CN || ''),
            validFrom: c?.valid_from ? new Date(c.valid_from).toISOString() : '',
            validTo: validTo ? validTo.toISOString() : '',
            daysLeft: validTo ? Math.floor((validTo.getTime() - Date.now()) / 86_400_000) : null,
            altNames: String(c?.subjectaltname || '').split(',').map((s) => s.trim().replace(/^DNS:/i, '').toLowerCase()).filter((s) => s && !s.includes(':')),
          };
          socket.end();
          resolve(info);
        });
        socket.on('timeout', () => { socket.destroy(); reject(new Error('TLS connection timed out')); });
        socket.on('error', (e) => reject(e));
      });
    },
    async rdap(domain): Promise<RdapInfo | null> {
      const res = await f(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: 'application/rdap+json, application/json' }, signal: AbortSignal.timeout(6000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`RDAP ${res.status}`);
      return parseRdap((await res.json()) as Parameters<typeof parseRdap>[0]);
    },
  };
}
