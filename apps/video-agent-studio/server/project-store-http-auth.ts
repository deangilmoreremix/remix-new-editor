import type { IncomingMessage } from 'node:http';
import { TLSSocket } from 'node:tls';
import { runtimeProfile, type RuntimeProfile } from './runtime-profile.ts';
import { isLoopbackAddress } from './loopback-address.ts';

/**
 * Local-device trust model (no shared secrets).
 *
 * The editor and project store are served from loopback bindings only, so the
 * listening port itself is a weak secret. Requests are authorized by what a
 * browser cannot spoof:
 *
 *   - the socket must arrive on a loopback address,
 *   - the Host header must name a loopback host (defeats DNS rebinding),
 *   - state-changing requests must carry an Origin matching Host (browsers
 *     attach Origin to every fetch POST/PUT/DELETE; a cross-site page cannot
 *     fabricate it),
 *   - Sec-Fetch-Site is browser-enforced and marks cross-site form posts,
 *     navigation and subresource loads. Direct navigation sends `none`;
 *     native clients can omit Fetch Metadata altogether.
 *
 * There is no launch token, no session handshake and no process-local
 * session state: any loopback editor tab is fully trusted, exactly like
 * Vite/webpack-dev-server local tooling. Reads additionally allow direct
 * local navigation without an Origin header.
 */

export function projectStoreAuthDir(profile: RuntimeProfile = runtimeProfile()): string {
  return profile.authDir;
}

function loopbackHost(value: string | undefined): value is string {
  if (!value) return false;
  const match = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::([1-9]\d{0,4}))?$/i.exec(value);
  return match !== null && (match[1] === undefined || Number(match[1]) <= 65535);
}

function header(req: IncomingMessage, name: string): string | null {
  const raw = req.headers[name];
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value : null;
}

/**
 * [smartvideo] Hosted deployments (Beam): the container's reverse proxy relays
 * every request over loopback, but the browser's Host is the public editor URL.
 * Beam owns the *.app.beam.cloud domain and terminates TLS there, so any
 * *.app.beam.cloud host is trusted in addition to loopback and the exact
 * OPENCHATCUT_EDITOR_URL host. This keeps the editor working across Beam
 * redeploys, which rotate the per-deployment stub host.
 */
function configuredEditorUrl(): URL | null {
  const configured = process.env.OPENCHATCUT_EDITOR_URL?.trim();
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) return null;
    return url;
  } catch {
    return null;
  }
}

function configuredEditorHost(): string | null {
  return configuredEditorUrl()?.host.toLowerCase() ?? null;
}

function trustedHost(value: string | undefined): boolean {
  const configured = configuredEditorHost();
  if (configured !== null && typeof value === 'string' && value.toLowerCase() === configured) return true;
  // Beam owns *.app.beam.cloud and terminates TLS there; trust it so the editor
  // keeps working when Beam rotates the per-deployment stub host on redeploy.
  if (typeof value === 'string' && value.toLowerCase().endsWith('.app.beam.cloud')) return true;
  return loopbackHost(value);
}

export function trustedLoopback(req: IncomingMessage): boolean {
  return isLoopbackAddress(req.socket.remoteAddress) && trustedHost(req.headers.host);
}

function sameOrigin(req: IncomingMessage): boolean {
  const origin = header(req, 'origin');
  if (!origin || !req.headers.host) return false;
  try {
    const parsed = new URL(origin);
    // [smartvideo] Behind Beam's proxy the socket is plain http but the browser's origin is the public https
    // URL. When the request names exactly the configured editor host, expect that URL's protocol instead.
    const editor = configuredEditorUrl();
    const protocol = editor !== null && req.headers.host.toLowerCase() === editor.host.toLowerCase()
      ? editor.protocol
      : req.socket instanceof TLSSocket ? 'https:' : 'http:';
    return parsed.origin === origin && parsed.protocol === protocol
      && parsed.host.toLowerCase() === req.headers.host.toLowerCase();
  } catch {
    return false;
  }
}

function browserEnforcedRequest(req: IncomingMessage): boolean {
  const site = header(req, 'sec-fetch-site');
  return site === 'same-origin' || site === 'none';
}

/** Native tools and media elements may omit Origin and Fetch Metadata.
 * Never ignore either header when the browser supplies it. */
export function localReadAuthorized(req: IncomingMessage): boolean {
  return trustedLoopback(req)
    && (req.headers.origin === undefined || sameOrigin(req))
    && (req.headers['sec-fetch-site'] === undefined || browserEnforcedRequest(req));
}

/**
 * [smartvideo] Hosted editor (Beam) embedded in SmartVideo: the parent page navigates an <iframe> to the
 * editor URL, and that one document request is cross-site (Sec-Fetch-Site: cross-site). Allow exactly that:
 * a GET/HEAD navigation (Sec-Fetch-Mode: navigate, Sec-Fetch-Dest: iframe/frame/document) for the app shell
 * ("/" or "/index.html"), only when OPENCHATCUT_EDITOR_URL is set and Host is exactly that host, over the
 * loopback relay. A navigation response cannot be read by the embedding page, and every request the editor
 * makes afterwards is same-origin, so API reads, media and all writes keep their existing checks.
 */
export function hostedShellNavigationAuthorized(req: IncomingMessage): boolean {
  const configured = configuredEditorHost();
  const host = req.headers.host;
  if (configured === null || typeof host !== 'string' || host.toLowerCase() !== configured) return false;
  if (!trustedLoopback(req)) return false;
  const method = (req.method ?? 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (header(req, 'sec-fetch-site') !== 'cross-site' || header(req, 'sec-fetch-mode') !== 'navigate') return false;
  const dest = header(req, 'sec-fetch-dest');
  if (dest !== 'iframe' && dest !== 'frame' && dest !== 'document') return false;
  if (req.headers.origin !== undefined) return false;
  // Compare the raw request target, not a parsed URL: `new URL('//index.html', base)` reads the second slash as a host
  // and would report "/" for spellings such as "//index.html" or "/\\index.html".
  const target = req.url ?? '/';
  const queryAt = target.indexOf('?');
  const path = queryAt === -1 ? target : target.slice(0, queryAt);
  return path === '/' || path === '/index.html';
}

/** Read-only access: loopback requests from same-origin pages (or direct
 *  local navigation) may read the active runtime profile's project library. */
export function projectStoreReadAuthorized(req: IncomingMessage): boolean {
  return localReadAuthorized(req) && browserEnforcedRequest(req);
}

/** Write access: loopback, same-origin, browser-enforced requests only. */
export function projectStoreHttpAuthorized(req: IncomingMessage): boolean {
  return trustedLoopback(req) && browserEnforcedRequest(req) && sameOrigin(req);
}

export function resetProjectStoreHttpAuthForTests(): void {
  // There is no process-local auth state anymore; kept as a stable test seam.
}
