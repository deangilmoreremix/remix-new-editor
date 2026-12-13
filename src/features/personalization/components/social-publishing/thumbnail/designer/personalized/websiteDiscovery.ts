/**
 * Finds a business's own pictures on its website, for the designer's "Find pictures" section.
 *
 * It uses the discovery function the Personalization Hub already uses (`personalization-discovery`): same endpoint, same
 * statuses, signed-in only. The server does the fetching (it is the part that guards against requests to private
 * addresses); this file only starts the job, polls it and tidies the answer. Nothing here spends credits.
 *
 * A fresh session token is read for every request: a discovery job can outlive a short-lived token, so one token
 * reused for the whole job would be refused part-way through.
 */

export const DISCOVERY_ENDPOINT = '/.netlify/functions/personalization-discovery';
export const SIGN_IN_MESSAGE = 'Sign in to find pictures from a website.';
export const EXPIRED_MESSAGE = 'Your session expired. Sign in again, then search again.';

export type PictureKind = 'logo' | 'product' | 'reference' | 'other';
export interface FoundPicture { url: string; kind: PictureKind }

/** The longest website address accepted (the Hub caps it too). */
export const MAX_URL_LENGTH = 2048;

/** The most pictures kept from one search, so the grid stays usable. */
export const MAX_PICTURES = 60;

const BUCKETS: ReadonlyArray<readonly [string, PictureKind]> = [['logos', 'logo'], ['products', 'product'], ['brandReferences', 'reference'], ['urls', 'other']];
const TERMINAL = new Set(['done', 'completed', 'complete', 'failed', 'cancelled', 'unknown']);

export class DiscoveryError extends Error {
  constructor(message: string) { super(message); this.name = 'DiscoveryError'; }
}

export interface DiscoveryDeps {
  fetchImpl?: typeof fetch;
  /** The signed-in session token, or null when nobody is signed in. */
  getToken?: () => Promise<string | null>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  pollMs?: number;
  timeoutMs?: number;
}

/** A website address typed by a person: add https:// when missing and refuse anything that is not a web address. */
export function normalizeSiteUrl(raw: string): string | null {
  const text = (raw || '').trim();
  if (!text || text.length > MAX_URL_LENGTH || /\s/.test(text)) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (!url.hostname.includes('.')) return null;
    // A person types a business's domain name. Numeric and bracketed addresses are never that (the server is the real guard).
    if (/^\[/.test(url.hostname) || /^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname)) return null;
    return url.toString();
  } catch {
    return null;
  }
}

async function defaultToken(): Promise<string | null> {
  // @ts-expect-error plain JS module
  const m = await import('../../../../../../../lib/personalizationAuth.js');
  return (await m.getPersonalizationAccessToken()) || null;
}

/** Flattens the job's `found` buckets into one list of pictures: each address once, a logo staying a logo. */
export function picturesFromFound(found: unknown): FoundPicture[] {
  const source = found && typeof found === 'object' ? (found as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const out: FoundPicture[] = [];
  for (const [key, kind] of BUCKETS) {
    const list = Array.isArray(source[key]) ? (source[key] as unknown[]) : [];
    for (const item of list) {
      if (typeof item !== 'string') continue;
      const url = item.trim();
      if (!/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      out.push({ url, kind });
      if (out.length >= MAX_PICTURES) return out;
    }
  }
  return out;
}

function messageFrom(body: unknown, fallback: string, status?: number): string {
  const b = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  // `reason` carries the server's refusals (a blocked address, for example), so it comes first; a readable `message` beats a bare code such as JOB_LIMIT_REACHED.
  const text = [b.reason, b.message, b.error].find((v) => typeof v === 'string' && v.trim()) as string | undefined;
  if (text) return text.slice(0, 200);
  if (status === 429) return 'The search service is busy. Try again in a moment.';
  if (status === 502 || status === 503 || status === 504) return 'The search service is starting up. Try again in a moment.';
  return fallback;
}

/** Waits for `work`, but gives up after `ms` so cleanup can never keep the screen on "Searching". */
function boundedBy<T>(work: Promise<T>, ms: number): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), ms);
    work.then((v) => { clearTimeout(timer); resolve(v); }, () => { clearTimeout(timer); resolve(undefined); });
  });
}

/** Cold starts and busy moments answer 429/5xx for a poll or two while the job is fine: those polls are retried. */
const isTransientStatus = (status: number) => status === 429 || status >= 500;
const MIN_POLL_MS = 500;
const MAX_TRANSIENT_POLLS = 6;
const CLEANUP_MS = 4000;

/**
 * Starts a discovery job for `siteUrl` and waits for it. Resolves with the pictures found (possibly none).
 * Rejects with a DiscoveryError whose message is fit to show. Aborting cancels the job on the server, best effort.
 */
export async function discoverWebsitePictures(
  siteUrl: string,
  options: { signal?: AbortSignal; onStatus?: (message: string) => void } & DiscoveryDeps = {},
): Promise<FoundPicture[]> {
  const doFetch = options.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const getToken = options.getToken ?? defaultToken;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = options.now ?? Date.now;
  const pollMs = options.pollMs ?? 1200;
  const deadline = now() + (options.timeoutMs ?? 150_000);
  const { signal, onStatus } = options;

  const url = normalizeSiteUrl(siteUrl);
  if (!url) throw new DiscoveryError('Enter the business website, like nairdental.com.');

  const headers = async (): Promise<Record<string, string> | null> => {
    let token: string | null = null;
    try { token = await getToken(); } catch { token = null; }
    return token ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } : null;
  };

  const first = await headers();
  if (!first) throw new DiscoveryError(SIGN_IN_MESSAGE);

  onStatus?.(`Looking at ${new URL(url).hostname}…`);
  let start: Response;
  try {
    start = await doFetch(DISCOVERY_ENDPOINT, { method: 'POST', headers: first, body: JSON.stringify({ url }), signal });
  } catch (e) {
    if (signal?.aborted) throw new DiscoveryError('Search cancelled.');
    throw new DiscoveryError('The search service could not be reached. Try again in a moment.');
  }
  const started = await start.json().catch(() => null) as { jobId?: string } | null;
  if (start.status === 401) throw new DiscoveryError(EXPIRED_MESSAGE);
  if (!start.ok || !started?.jobId) throw new DiscoveryError(messageFrom(started, 'That website could not be searched.', start.status));
  const jobId = started.jobId;
  const jobUrl = `${DISCOVERY_ENDPOINT}?jobId=${encodeURIComponent(jobId)}`;

  const cancel = () => boundedBy((async () => {
    const h = await headers();
    if (!h) return;
    try { await doFetch(jobUrl, { method: 'DELETE', headers: h }); } catch { /* the engine clears abandoned jobs itself */ }
  })(), CLEANUP_MS);

  let polls = 0;
  let transient = 0;
  for (;;) {
    if (signal?.aborted) { await cancel(); throw new DiscoveryError('Search cancelled.'); }
    if (now() > deadline) { await cancel(); throw new DiscoveryError('The search took too long. The site may be slow: try again.'); }
    await sleep(polls === 0 ? 400 : pollMs);
    polls += 1;
    const h = await headers();
    if (!h) throw new DiscoveryError(SIGN_IN_MESSAGE);
    // A cancel pressed during the wait above must not start another request.
    if (signal?.aborted) { await cancel(); throw new DiscoveryError('Search cancelled.'); }
    // One request may not outlast the search deadline, and a user's cancel still wins.
    const budget = deadline - now();
    if (budget < MIN_POLL_MS) { await cancel(); throw new DiscoveryError('The search took too long. The site may be slow: try again.'); }
    const pollCtl = new AbortController();
    const onAbort = () => pollCtl.abort();
    signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => pollCtl.abort(), budget);
    let res: Response;
    let body: { status?: string; found?: unknown; errors?: unknown; reason?: unknown } | null = null;
    try {
      res = await doFetch(jobUrl, { headers: h, signal: pollCtl.signal });
      body = await res.json().catch(() => null);
    } catch {
      if (signal?.aborted) { await cancel(); throw new DiscoveryError('Search cancelled.'); }
      continue; // a passing network hiccup (or this poll hitting the deadline): the loop top decides
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
    if (res.status === 401) throw new DiscoveryError(EXPIRED_MESSAGE);
    if (!res.ok || !body) {
      if (isTransientStatus(res.status) && transient < MAX_TRANSIENT_POLLS) { transient += 1; continue; }
      throw new DiscoveryError(messageFrom(body, 'The search stopped unexpectedly.', res.status));
    }
    transient = 0;
    const status = String(body.status || '');
    if (!TERMINAL.has(status)) { onStatus?.(`Searching… ${polls}`); continue; }
    const pictures = picturesFromFound(body.found);
    // The engine can report `failed` after collecting some pictures (one sitemap not loading, for example): keep what it found.
    if (pictures.length) return pictures;
    if (status === 'cancelled') throw new DiscoveryError('Search cancelled.');
    if (status === 'unknown') throw new DiscoveryError('The search was interrupted. Try again.');
    if (status === 'failed') {
      const first = Array.isArray(body.errors) && typeof body.errors[0] === 'string' ? body.errors[0] : '';
      throw new DiscoveryError(first ? `Nothing could be found: ${first.slice(0, 140)}` : 'Nothing could be found on that website.');
    }
    return [];
  }
}
