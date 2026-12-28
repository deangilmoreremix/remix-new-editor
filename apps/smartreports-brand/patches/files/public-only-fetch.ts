// SmartVideo patch: public-only fetch
//
// SmartReports fetches web addresses from inside the pod: the business website a person types into "New audit", the website and links it finds
// on Google and social profiles, robots.txt and sitemaps. Upstream checks only that the text looks like a URL, so on a pod shared by many people a
// signed-in person could point it at things only the pod can reach (its own services on 127.0.0.1, the host's metadata service on 169.254.169.254,
// machines on the private network), also through a redirect from a public address.
//
// This module wraps the server's global fetch so that every request, and every redirect hop, is refused unless the host is a public address: an
// address given as an IP is checked as it is, a name is resolved and ALL its addresses must be public. It is installed once, at server start, by
// src/instrumentation.ts. The gateway checks the addresses typed into "New audit" first (gateway/auditInput.mjs); this covers what the gateway
// cannot see: redirects and addresses found later inside an audit.
//
// Known gap: a name is resolved here and again by the connection itself, so a DNS server that answers differently the second time (DNS rebinding) can
// still slip past. The free site audit, which opens its own connections, pins the address and has no such gap.
import dns from "node:dns";
import net from "node:net";

export const PUBLIC_ONLY_MARK = "SmartVideo patch: public-only fetch";

export class PublicOnlyError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "PublicOnlyError";
    this.code = code;
  }
}

type Address = { address: string; family: number };
export type Lookup = (host: string) => Promise<Address[]>;

const defaultLookup: Lookup = (host) => dns.promises.lookup(host, { all: true, verbatim: true });

/** True for any address that is not an ordinary public internet address (or is not an address at all). */
export function isPrivateAddress(ip: string): boolean {
  let v = String(ip).toLowerCase();
  if (v.startsWith("::ffff:")) {
    // an IPv4 address written the IPv6 way
    const rest = v.slice(7);
    const hex = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (net.isIPv4(rest)) v = rest;
    else if (hex) {
      const a = parseInt(hex[1], 16);
      const b = parseInt(hex[2], 16);
      v = `${a >> 8}.${a & 255}.${b >> 8}.${b & 255}`;
    }
  }
  if (net.isIPv4(v)) {
    const [a, b, c] = v.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0) || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) ||
      (a === 203 && b === 0 && c === 113) || a >= 224
    );
  }
  if (net.isIPv6(v)) {
    return v === "::" || v === "::1" || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith("ff") || /^2001:(0?db8|0?:)/.test(v) || v.startsWith("64:ff9b");
  }
  return true;
}

const WEB_PORTS = new Set([80, 443, 8080, 8443]);

const unbracket = (h: string) => h.replace(/^\[|\]$/g, "");

/** Throws unless the URL is an http(s) address whose host is public. */
export async function assertPublicUrl(u: URL, lookup: Lookup = defaultLookup): Promise<void> {
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new PublicOnlyError("BAD_URL", `Only http and https addresses can be fetched (${u.protocol}).`);
  const host = unbracket(u.hostname);
  if (!host) throw new PublicOnlyError("BAD_URL", "The address has no host name.");
  // Only ordinary web ports (the same set as the free audit's safeFetch): a public host's mail, SSH or database port is not a website.
  // Checked after the address, so an inward address is still reported as "not a public website".
  const requireWebPort = () => {
    const port = u.port ? Number(u.port) : u.protocol === "https:" ? 443 : 80;
    if (!WEB_PORTS.has(port)) throw new PublicOnlyError("BLOCKED_PORT", "Only ordinary web ports are allowed.");
  };
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new PublicOnlyError("BLOCKED_ADDRESS", "That address is not a public website.");
    requireWebPort();
    return;
  }
  if (host === "localhost" || host.endsWith(".localhost")) throw new PublicOnlyError("BLOCKED_ADDRESS", "That address is not a public website.");
  requireWebPort();
  let addrs: Address[];
  try {
    addrs = await lookup(host);
  } catch {
    throw new PublicOnlyError("DNS_FAILED", `Could not find ${host}.`);
  }
  if (!addrs || !addrs.length) throw new PublicOnlyError("DNS_FAILED", `Could not find ${host}.`);
  if (addrs.some((a) => isPrivateAddress(a.address))) throw new PublicOnlyError("BLOCKED_ADDRESS", "That address is not a public website.");
}

type FetchFn = typeof fetch;
const REDIRECTS = new Set([301, 302, 303, 307, 308]);

function toUrl(input: Parameters<FetchFn>[0]): URL | null {
  try {
    if (typeof input === "string") return new URL(input);
    if (input instanceof URL) return input;
    if (input && typeof (input as Request).url === "string") return new URL((input as Request).url);
  } catch {
    return null;
  }
  return null;
}

const CREDENTIAL_HEADERS = ["authorization", "cookie", "proxy-authorization"];

function withoutCredentials(headers: HeadersInit): Headers {
  const kept = new Headers(headers);
  for (const name of CREDENTIAL_HEADERS) kept.delete(name);
  return kept;
}

/** A fetch that refuses non-public hosts, on the first request and on every redirect (followed here, hop by hop, at most `maxRedirects`). */
export function createPublicOnlyFetch(base: FetchFn, { lookup = defaultLookup, maxRedirects = 8 }: { lookup?: Lookup; maxRedirects?: number } = {}): FetchFn {
  const guarded = async (input: Parameters<FetchFn>[0], init?: Parameters<FetchFn>[1]): Promise<Response> => {
    const first = toUrl(input);
    if (!first) return base(input, init); // not an absolute address: nothing of ours to judge (the request fails by itself)
    const mode = init?.redirect ?? (typeof input === "object" && "redirect" in (input as Request) ? (input as Request).redirect : "follow");
    await assertPublicUrl(first, lookup);
    if (mode !== "follow") return base(input, init);

    let url = first;
    let options: RequestInit = { ...(init || {}), redirect: "manual" };
    let target: Parameters<FetchFn>[0] = input;
    for (let hop = 0; ; hop++) {
      const res = await base(target, options);
      if (!REDIRECTS.has(res.status)) return res;
      const location = res.headers.get("location");
      if (!location) return res;
      if (hop >= maxRedirects) {
        await res.body?.cancel().catch(() => undefined);
        throw new PublicOnlyError("TOO_MANY_REDIRECTS", "Too many redirects.");
      }
      await res.body?.cancel().catch(() => undefined);
      const previous = url;
      url = new URL(location, url);
      await assertPublicUrl(url, lookup);
      // Like fetch itself: a hop to another origin leaves the caller's credentials behind (and they stay behind if a later hop returns).
      if (url.origin !== previous.origin && options.headers) options = { ...options, headers: withoutCredentials(options.headers) };
      // Like a browser: 303 (and a POST answered with 301 or 302) becomes a GET with no body.
      const method = String(options.method || (typeof target === "object" && "method" in (target as Request) ? (target as Request).method : "GET")).toUpperCase();
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && method === "POST")) {
        options = { ...options, method: "GET" };
        delete options.body;
      }
      target = url.href;
    }
  };
  return guarded as FetchFn;
}

const INSTALLED = Symbol.for("smartvideo.smartreports.publicOnlyFetch");

/** Wraps the global fetch once per process. */
export function installPublicOnlyFetch(): void {
  const g = globalThis as unknown as Record<symbol, boolean> & { fetch: FetchFn };
  if (g[INSTALLED]) return;
  g[INSTALLED] = true;
  g.fetch = createPublicOnlyFetch(g.fetch.bind(globalThis));
}
