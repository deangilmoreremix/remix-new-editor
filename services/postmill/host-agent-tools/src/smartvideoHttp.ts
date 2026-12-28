/**
 * The `smartvideoFor(actor)` binding: an HTTP client for SmartVideo's OWN API that acts as exactly one customer.
 *
 * - Fixed origin (`baseUrl`, https; http only for localhost when explicitly allowed), fixed route allow-list, fixed methods. A path
 *   or method that is not listed is refused before any request is made.
 * - The customer's identity is a short-lived bearer token minted for that exact actor on every call (`mintActorToken`). It is never
 *   cached across actors, never logged, never part of a result or an error. No token means no request (401), not an anonymous one.
 * - Redirects are never followed (a 3xx is returned as is), responses are size-capped, requests time out.
 */
import type { ActorRef, HttpRequest, HttpResult, SmartVideoHttp } from '../../agent-tools/ports'

/** Every SmartVideo route the tools use, and the one POST. */
const GET_ROUTES: RegExp[] = [
  /^\/api\/personalization\/business-profiles$/,
  /^\/api\/personalization\/bulk-campaigns$/,
  /^\/api\/assets\/library$/,
  /^\/api\/landing-pages$/,
  /^\/api\/outreach\/campaigns$/,
  // remix-new-editor serves the Openverse search under /picker/ (OpenHiggsBolt without it); both are the same free public search.
  /^\/api\/openverse\/(picker\/)?(images|audio)\/search$/,
  /^\/api\/pexels\/(photos|videos)\/search$/,
  /^\/api\/pixabay\/(images|videos)\/search$/,
  // Slice D: one saved project by id (the Bulk Create master), and the paid-access check for the acting customer.
  /^\/api\/personalization\/project$/,
  /^\/api\/postmill\/agent-entitlement$/,
];
// Slice H: the saved-project upsert, used only by `saveFactoryProjects` (the host scopes the row to the acting customer).
const POST_ROUTES: RegExp[] = [/^\/api\/personalization\/find-businesses$/, /^\/api\/personalization\/project$/];

export interface SmartVideoHttpConfig {
  /** Origin of the SmartVideo host app, e.g. https://smartvid.app */
  baseUrl: string;
  /** A bearer token that authenticates ONE customer to the host app (the host's own session or actor-token mechanism). Null = cannot act as them. */
  mintActorToken(actor: ActorRef): Promise<string | null | undefined>;
  fetchImpl?: (url: string, init: { method: string; headers: Record<string, string>; body?: string; redirect: 'manual'; signal: AbortSignal }) => Promise<{ status: number; headers: { get(name: string): string | null }; text(): Promise<string> }>;
  timeoutMs?: number;
  maxBytes?: number;
  /** Tests and local development only. */
  allowInsecureLocalhost?: boolean;
}

const ID = /^[A-Za-z0-9_.:@-]{1,128}$/;
export const DEFAULT_TIMEOUT_MS = 20_000;
export const DISCOVERY_TIMEOUT_MS = 45_000;
export const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;

export function createSmartVideoHttpFor(cfg: SmartVideoHttpConfig): (actor: ActorRef) => SmartVideoHttp {
  let origin: URL;
  try { origin = new URL(cfg.baseUrl); } catch { throw new Error('SmartVideo host: baseUrl is not a valid URL'); }
  const local = cfg.allowInsecureLocalhost === true && origin.protocol === 'http:' && (origin.hostname === 'localhost' || origin.hostname === '127.0.0.1');
  if (origin.protocol !== 'https:' && !local) throw new Error('SmartVideo host: baseUrl must be https');
  if (origin.username || origin.password || origin.search || origin.hash || (origin.pathname !== '/' && origin.pathname !== '')) throw new Error('SmartVideo host: baseUrl must be a bare origin');
  const doFetch = cfg.fetchImpl ?? ((url, init) => fetch(url, init as RequestInit) as any);
  const maxBytes = cfg.maxBytes ?? DEFAULT_MAX_BYTES;

  return (actor) => {
    if (!actor || !ID.test(String(actor.orgId)) || !ID.test(String(actor.userId))) throw new Error('SmartVideo host: an actor with an organization and a user is required');
    const who: ActorRef = Object.freeze({ orgId: actor.orgId, userId: actor.userId });
    return {
      async request(req: HttpRequest): Promise<HttpResult> {
        const allowed = req.method === 'GET' ? GET_ROUTES : req.method === 'POST' ? POST_ROUTES : [];
        if (!allowed.some((r) => r.test(req.path))) throw new Error('SmartVideo host: route or method not allowed');
        if (req.method === 'GET' && req.body !== undefined) throw new Error('SmartVideo host: a GET carries no body');
        const url = new URL(req.path, origin);
        if (url.origin !== origin.origin) throw new Error('SmartVideo host: route resolved to another origin');
        for (const [k, v] of Object.entries(req.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
        let token: string | null | undefined;
        try { token = await cfg.mintActorToken(who); } catch { token = null; }
        if (!token) return { status: 401, body: null };
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), cfg.timeoutMs ?? (req.method === 'POST' ? DISCOVERY_TIMEOUT_MS : DEFAULT_TIMEOUT_MS));
        const onAbort = () => ac.abort();
        req.signal?.addEventListener('abort', onAbort, { once: true });
        try {
          const res = await doFetch(url.toString(), {
            method: req.method, redirect: 'manual', signal: ac.signal,
            headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, ...(req.method === 'POST' ? { 'Content-Type': 'application/json' } : {}) },
            body: req.method === 'POST' ? JSON.stringify(req.body ?? {}) : undefined,
          });
          const text = await res.text();
          const retry = res.headers.get('retry-after');
          const headers = retry ? { 'retry-after': retry } : undefined;
          if (text.length > maxBytes) return { status: 502, body: null, headers };
          let body: unknown = null;
          try { body = text ? JSON.parse(text) : null; } catch { body = null; }
          return { status: res.status, body, headers };
        } catch {
          // Network failure, timeout or abort: a generic 504 so no URL, header or token can reach the model.
          return { status: 504, body: null };
        } finally {
          clearTimeout(timer);
          req.signal?.removeEventListener('abort', onAbort);
        }
      },
    };
  };
}
