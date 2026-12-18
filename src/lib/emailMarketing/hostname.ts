// Hostname and address checks for the domain-health endpoint. Pure functions, no network.
// Only a public, registrable-looking DNS name is accepted: never an IP, localhost, an internal
// suffix, a port other than 443 or credentials. Addresses a name resolves to are checked again
// (isPrivateAddress) before any connection is opened.

export type HostnameResult = { ok: true; hostname: string } | { ok: false; reason: string }

const INTERNAL_SUFFIXES = [
  'localhost', 'local', 'localdomain', 'internal', 'intranet', 'lan', 'home', 'corp', 'private',
  'test', 'example', 'invalid', 'onion', 'arpa', 'home.arpa', 'cluster.local', 'svc',
];
const LABEL = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)$/;

/** Accepts "example.com", "www.example.com." or "https://example.com/path". Port 443 is the only port allowed. */
export function parsePublicHostname(input: unknown): HostnameResult {
  let raw = typeof input === 'string' ? input.trim().toLowerCase() : '';
  if (!raw) return { ok: false, reason: 'A domain name is required.' };
  if (raw.length > 300) return { ok: false, reason: 'That is too long to be a domain name.' };
  raw = raw.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');
  if (/^[a-z][a-z0-9+.-]*:/.test(raw) && !raw.includes('.')) return { ok: false, reason: 'Only a domain name is accepted.' };
  raw = raw.split(/[/?#]/)[0];
  if (raw.includes('@')) return { ok: false, reason: 'Credentials in the address are not accepted.' };
  if (raw.startsWith('[') || (raw.match(/:/g) || []).length > 1) return { ok: false, reason: 'IP addresses are not accepted: enter a domain name.' };
  const portMatch = raw.match(/:(\d+)$/);
  if (portMatch) {
    if (portMatch[1] !== '443') return { ok: false, reason: 'Only port 443 is checked.' };
    raw = raw.slice(0, -portMatch[0].length);
  }
  const host = raw.replace(/\.$/, '');
  if (!host || host.length > 253) return { ok: false, reason: 'That is not a valid domain name.' };
  const labels = host.split('.');
  if (labels.length < 2) return { ok: false, reason: 'Enter a full domain name such as example.com.' };
  if (!labels.every((l) => LABEL.test(l))) return { ok: false, reason: 'That is not a valid domain name.' };
  const tld = labels[labels.length - 1];
  // A numeric last label would be an IPv4 address (or an octal/hex trick), never a registrable domain.
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/.test(tld)) return { ok: false, reason: 'IP addresses are not accepted: enter a domain name.' };
  if (INTERNAL_SUFFIXES.some((s) => host === s || host.endsWith(`.${s}`))) return { ok: false, reason: 'Internal and reserved names are not checked.' };
  return { ok: true, hostname: host };
}

const v4Parts = (ip: string): number[] | null => {
  const m = ip.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  return p.every((n) => n <= 255) ? p : null;
};

function isPrivateV4(p: number[]): boolean {
  const [a, b, c] = p;
  return (
    a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

function parseV6(ip: string): number[] | null {
  let s = ip.toLowerCase().replace(/%.*$/, '');
  const tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (tail) {
    const p = v4Parts(tail[1]);
    if (!p) return null;
    s = s.slice(0, -tail[1].length) + ((p[0] << 8) | p[1]).toString(16) + ':' + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split('::');
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(':') : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
  if (halves.length === 1 && head.length !== 8) return null;
  const fill = 8 - head.length - rest.length;
  if (fill < 0 || (halves.length === 2 && fill < 1)) return null;
  const groups = [...head, ...Array(halves.length === 2 ? fill : 0).fill('0'), ...rest];
  if (groups.length !== 8 || !groups.every((g) => /^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => parseInt(g, 16));
}

/** True for loopback, private, link-local (incl. the 169.254.169.254 metadata address), CGNAT, multicast, reserved and unparseable addresses. */
export function isPrivateAddress(ip: string): boolean {
  const s = String(ip || '').trim();
  const v4 = v4Parts(s);
  if (v4) return isPrivateV4(v4);
  const g = parseV6(s);
  if (!g) return true; // anything we cannot read is refused
  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  const embeddedV4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255];
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateV4(embeddedV4); // ::ffff:a.b.c.d
  if (g.slice(0, 6).every((x) => x === 0)) return true; // ::a.b.c.d (deprecated IPv4-compatible)
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isPrivateV4(embeddedV4); // NAT64
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xffc0) === 0xfec0) return true; // fec0::/10 site-local
  if ((g[0] & 0xff00) === 0xff00) return true; // multicast
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation
  if (g[0] === 0x2002) return isPrivateV4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]); // 6to4
  return false;
}
