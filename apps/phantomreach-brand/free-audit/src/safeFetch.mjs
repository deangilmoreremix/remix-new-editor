// The only way the free audit touches the network.
//
// The pod fetches addresses that people type in, so a careless fetch would let a signed-in user reach things only the pod can see: the
// Phantom Reach server on 127.0.0.1:3001, the host's metadata service on 169.254.169.254, other machines on the private network. This module
// refuses all of that:
//   - only http and https, no credentials in the address, only the usual web ports;
//   - the host name is resolved here, every address it resolves to must be public, and the connection is then made to that exact address, so a
//     second DNS answer cannot swap in a private one between the check and the connection;
//   - every redirect is checked again from the start;
//   - bounded time and size, whatever the site sends.
// Tests can pass allowPrivate (true, or a list of exact hosts) to reach a local fixture site; nothing in the product ever sets it.
import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import zlib from 'node:zlib';

export const USER_AGENT = 'PhantomReachSiteAudit/1.0 (public website audit)';
export const WEB_PORTS = new Set([80, 443, 8080, 8443]);
const REDIRECTS = new Set([301, 302, 303, 307, 308]);
const CERT_ERRORS = new Set([
  'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN', 'CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID', 'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'UNABLE_TO_GET_ISSUER_CERT_LOCALLY', 'ERR_TLS_CERT_ALTNAME_INVALID', 'HOSTNAME_MISMATCH', 'CERT_UNTRUSTED',
]);

export class FetchError extends Error {
  constructor(code, message) {
    super(message || code);
    this.code = code;
  }
}

const unbracket = (h) => String(h).replace(/^\[|\]$/g, '');

/** True for any address that is not an ordinary public internet address (or is not an address at all). */
export function isPrivateAddress(ip) {
  let v = String(ip).toLowerCase();
  if (v.startsWith('::ffff:')) { // an IPv4 address written the IPv6 way
    const rest = v.slice(7);
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (net.isIPv4(rest)) v = rest;
    else if (hex) { const a = parseInt(hex[1], 16); const b = parseInt(hex[2], 16); v = `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`; }
  }
  if (net.isIPv4(v)) {
    const [a, b, c] = v.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 0) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100)
      || (a === 203 && b === 0 && c === 113) || a >= 224;
  }
  if (net.isIPv6(v)) {
    return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff') || /^2001:(0?db8|0?:)/.test(v) || v.startsWith('64:ff9b');
  }
  return true;
}

/** Resolves a host name to one address and refuses it unless every address it resolves to is public. */
export async function resolveHost(host, { allowPrivate = false, lookup } = {}) {
  const h = unbracket(host);
  let addrs;
  if (net.isIP(h)) addrs = [{ address: h, family: net.isIP(h) }];
  else {
    try { addrs = await (lookup ? lookup(h, { all: true }) : dns.promises.lookup(h, { all: true })); } catch { throw new FetchError('DNS_FAILED', `Could not find ${h}.`); }
  }
  if (!addrs || !addrs.length) throw new FetchError('DNS_FAILED', `Could not find ${h}.`);
  if (allowPrivate !== true && addrs.some((a) => isPrivateAddress(a.address))) throw new FetchError('BLOCKED_ADDRESS', 'That address is not a public website.');
  return addrs.find((a) => a.family === 4) || addrs[0];
}

function check(u, allowPrivate) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new FetchError('BAD_URL', 'Only http and https addresses can be audited.');
  if (u.username || u.password) throw new FetchError('BAD_URL', 'Addresses with a user name or password are not allowed.');
  if (!u.hostname) throw new FetchError('BAD_URL', 'The address has no host name.');
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  if (!allowPrivate && !WEB_PORTS.has(port)) throw new FetchError('BLOCKED_PORT', 'Only ordinary web ports are allowed.');
}

/**
 * Decompresses a response body, never producing more than max bytes. Resolves { body, truncated }.
 * Output past the limit keeps the first max bytes and is marked truncated, as an oversized plain body is. A stream that is corrupt, or that
 * was cut off, keeps whatever decoded cleanly and is marked truncated; one that yields nothing at all throws DECODE_FAILED, so a bad
 * body is reported as an unreadable page and never scored as an empty one.
 */
function decode(buf, encoding, max) {
  const enc = String(encoding || '').toLowerCase();
  const make = enc === 'gzip' || enc === 'x-gzip' ? () => zlib.createGunzip()
    : enc === 'deflate' ? () => zlib.createInflate()
      : enc === 'br' ? () => zlib.createBrotliDecompress() : null;
  if (!make || !buf.length) return Promise.resolve({ body: buf, truncated: false }); // nothing to decompress (a HEAD answer, a 204)
  return new Promise((resolve, reject) => {
    const stream = make();
    const chunks = [];
    let size = 0;
    let over = false;
    let failed = false;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      const body = Buffer.concat(chunks);
      if (failed && !body.length) reject(new FetchError('DECODE_FAILED', 'The site sent a response that could not be decompressed.'));
      else resolve({ body, truncated: over || failed });
    };
    stream.on('data', (c) => {
      if (over) return;
      size += c.length;
      if (size > max) { chunks.push(c.subarray(0, c.length - (size - max))); over = true; stream.destroy(); return; }
      chunks.push(c);
    });
    stream.on('end', finish);
    stream.on('close', finish);
    stream.on('error', () => { failed = true; finish(); });
    stream.end(buf);
  });
}

function requestOnce(u, addr, o) {
  return new Promise((resolve, reject) => {
    const lib = u.protocol === 'https:' ? https : http;
    const host = unbracket(u.hostname);
    let settled = false;
    let timer;
    const end = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); fn(v); };
    const req = lib.request({
      hostname: host,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: u.pathname + u.search,
      method: o.method,
      headers: o.headers,
      agent: false,
      rejectUnauthorized: o.rejectUnauthorized,
      servername: net.isIP(host) ? undefined : host,
      // The connection goes to the address checked above, never to a fresh DNS answer.
      lookup: (_h, opts, cb) => { const a = { address: addr.address, family: addr.family }; return opts && opts.all ? cb(null, [a]) : cb(null, a.address, a.family); },
    }, (res) => {
      const chunks = [];
      let size = 0;
      let truncated = false;
      const finish = () => end(resolve, { status: res.statusCode || 0, headers: res.headers, raw: Buffer.concat(chunks), truncated });
      res.on('data', (c) => {
        size += c.length;
        if (size > o.maxBytes) { truncated = true; res.destroy(); return; }
        chunks.push(c);
      });
      res.on('end', finish);
      res.on('close', finish);
      res.on('error', (e) => end(reject, e));
    });
    timer = setTimeout(() => req.destroy(new FetchError('TIMEOUT', 'The site took too long to answer.')), o.timeoutMs);
    req.on('error', (e) => end(reject, e));
    req.end();
  });
}

/**
 * Fetches one address. Resolves { url, status, headers, body, text, chain, ms, certError, truncated }.
 * Options: method, headers, maxBytes, timeoutMs, maxRedirects, followRedirects (false: return the redirect itself), tolerateBadCert (default true:
 * a site with a broken certificate is still audited, and certError says what was wrong), allowPrivate and lookup (tests only).
 */
export async function safeFetch(input, opts = {}) {
  const o = { method: 'GET', maxBytes: 1_500_000, timeoutMs: 12_000, maxRedirects: 5, followRedirects: true, tolerateBadCert: true, allowPrivate: false, headers: {}, ...opts };
  const started = Date.now();
  let current;
  try { current = new URL(input); } catch { throw new FetchError('BAD_URL', 'That is not a valid web address.'); }
  const chain = [];
  let certError = null;
  let method = o.method;
  for (let hop = 0; ; hop++) {
    const open = o.allowPrivate === true || (Array.isArray(o.allowPrivate) && o.allowPrivate.includes(unbracket(current.hostname)));
    check(current, open);
    const addr = await resolveHost(current.hostname, { allowPrivate: open, lookup: o.lookup });
    const headers = { 'user-agent': USER_AGENT, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5', 'accept-encoding': 'gzip, deflate, br', ...o.headers };
    const call = (rejectUnauthorized) => requestOnce(current, addr, { ...o, method, headers, rejectUnauthorized });
    let res;
    try { res = await call(!certError); } catch (e) {
      if (current.protocol === 'https:' && o.tolerateBadCert && !certError && CERT_ERRORS.has(e.code)) { certError = e.code; res = await call(false); } else throw e;
    }
    const location = res.headers.location;
    if (REDIRECTS.has(res.status) && location && o.followRedirects) {
      chain.push({ url: current.href, status: res.status });
      if (hop >= o.maxRedirects) throw new FetchError('TOO_MANY_REDIRECTS', 'The address redirects too many times.');
      current = new URL(location, current);
      if (res.status === 303) method = 'GET';
      continue;
    }
    const { body, truncated: cutShort } = await decode(res.raw, res.headers['content-encoding'], o.maxBytes * 4);
    const type = String(res.headers['content-type'] || '');
    return {
      url: current.href, status: res.status, headers: res.headers, body, chain, certError, truncated: res.truncated || cutShort, ms: Date.now() - started,
      text: /text|xml|json|javascript/i.test(type) || !type ? body.toString('utf8') : '',
    };
  }
}
