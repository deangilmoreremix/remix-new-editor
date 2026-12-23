/**
 * URL rules for anything a tool will fetch, store or hand to another service.
 *
 * Static rules only: https, no credentials, default port, a real public-looking DNS name. Every IP literal is refused (the WHATWG
 * parser has already rewritten decimal / hex / octal / short forms such as `2130706433`, `0x7f.1`, `127.1` into dotted form, so
 * they are caught here as literals). A public-looking name can still resolve to a private address (DNS rebinding, `*.nip.io`):
 * pass `resolveHost` to close that gap where the host can resolve names; without it that case is NOT covered.
 */

export type UrlCheck = { ok: true; url: URL } | { ok: false; reason: string };

const MAX_URL_LENGTH = 2048;
const BLOCKED_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home', '.home.arpa', '.localdomain', '.intranet', '.corp', '.private'];
const BLOCKED_HOSTS = new Set(['localhost', 'metadata', 'metadata.google.internal', 'instance-data']);

export function isPrivateOrReservedIp(ip: string): boolean {
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
  if (v4) {
    const [a, b, c] = [Number(v4[1]), Number(v4[2]), Number(v4[3])];
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && c === 0) ||
      (a === 192 && b === 0 && c === 2) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113)
    );
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (!v6.includes(':')) return false;
  if (v6 === '::' || v6 === '::1') return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v6);
  if (mapped) return isPrivateOrReservedIp(mapped[1]);
  if (/^::ffff:[0-9a-f]{1,4}:[0-9a-f]{1,4}$/.test(v6)) return true; // v4-mapped in hex form: treat as private rather than decode
  return /^f[cd]/.test(v6) || /^fe[89ab]/.test(v6) || /^ff/.test(v6) || v6.startsWith('64:ff9b:');
}

/** Pure, synchronous URL check. Never touches the network. */
export function checkUrl(raw: unknown): UrlCheck {
  if (typeof raw !== 'string') return { ok: false, reason: 'URL must be a string' };
  if (raw.length === 0 || raw.length > MAX_URL_LENGTH) return { ok: false, reason: 'URL is empty or too long' };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f-\u009f\\]/.test(raw)) return { ok: false, reason: 'URL contains whitespace, control characters or backslashes' };
  let url: URL;
  try { url = new URL(raw); } catch { return { ok: false, reason: 'URL is not valid' }; }
  if (url.protocol !== 'https:') return { ok: false, reason: `Only https URLs are allowed (got ${url.protocol.replace(':', '')})` };
  if (url.username || url.password) return { ok: false, reason: 'URLs with credentials are not allowed' };
  if (url.port && url.port !== '443') return { ok: false, reason: 'Only the default https port is allowed' };
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return { ok: false, reason: 'URL has no host' };
  if (host.startsWith('[') || host.includes(':') || /^[\d.]+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) {
    return { ok: false, reason: 'IP addresses are not allowed, use a public host name' };
  }
  if (BLOCKED_HOSTS.has(host) || BLOCKED_SUFFIXES.some((s) => host.endsWith(s))) return { ok: false, reason: 'Private or internal host names are not allowed' };
  if (!host.includes('.')) return { ok: false, reason: 'Single-label host names are not allowed' };
  return { ok: true, url };
}

export type HostResolver = (hostname: string) => Promise<string[]>;

/** `checkUrl` plus, when the host can resolve names, a check that no resolved address is private or reserved. */
export async function checkUrlWithDns(raw: unknown, resolveHost?: HostResolver): Promise<UrlCheck> {
  const basic = checkUrl(raw);
  if (!basic.ok || !resolveHost) return basic;
  let addresses: string[];
  try { addresses = await resolveHost(basic.url.hostname); } catch { return { ok: false, reason: 'Host name could not be resolved' }; }
  if (!addresses.length) return { ok: false, reason: 'Host name did not resolve' };
  if (addresses.some(isPrivateOrReservedIp)) return { ok: false, reason: 'Host name resolves to a private or reserved address' };
  return basic;
}
