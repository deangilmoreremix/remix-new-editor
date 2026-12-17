// Network probes the checks use besides plain page fetches: the TLS certificate, DNS, and the domain registration record (RDAP). All public, none
// needs a key. They are separate so tests can replace them.
import dns from 'node:dns';
import tls from 'node:tls';
import { resolveHost, safeFetch } from './safeFetch.mjs';

/** Reads the certificate and protocol a site presents on port 443. */
export async function probeTls(host, { allowPrivate = false, lookup, timeoutMs = 8000 } = {}) {
  const addr = await resolveHost(host, { allowPrivate, lookup });
  return new Promise((resolve) => {
    const s = tls.connect({ host: addr.address, port: 443, servername: host, rejectUnauthorized: false, timeout: timeoutMs }, () => {
      const c = s.getPeerCertificate();
      resolve({
        authorized: s.authorized, authError: s.authorizationError ? String(s.authorizationError) : null, protocol: s.getProtocol(),
        validTo: c && c.valid_to ? new Date(c.valid_to).toISOString() : null, issuer: (c && c.issuer && (c.issuer.O || c.issuer.CN)) || null,
      });
      s.end();
    });
    s.on('error', (e) => resolve({ error: e.code || e.message }));
    s.on('timeout', () => { s.destroy(); resolve({ error: 'TIMEOUT' }); });
  });
}

/** The registration and expiry dates of a domain, from the public RDAP service (no key). Resolves null when it has no record. */
export async function rdapLookup(domain, { fetchImpl = safeFetch } = {}) {
  const r = await fetchImpl(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: 'application/rdap+json, application/json' }, timeoutMs: 8000, maxBytes: 300_000 });
  if (r.status !== 200) return null;
  const events = JSON.parse(r.text).events || [];
  const at = (a) => (events.find((e) => e.eventAction === a) || {}).eventDate || null;
  return { registered: at('registration'), expires: at('expiration') };
}

export const dnsResolver = dns.promises;
