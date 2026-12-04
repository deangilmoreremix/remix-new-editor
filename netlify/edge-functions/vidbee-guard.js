/* global Netlify */
/**
 * Netlify Edge Function: the cheap front door of SmartVidDownloader.
 *
 * /vidbee/* and /api/vidbee/* are proxied to the gate on Beam by public/_redirects. Beam starts a pod for every request
 * that reaches it, so a visitor (or a bot) without any credentials must not get that far: this function answers them
 * here, on Netlify, and only a request that carries the gate's session cookie or a sign-in token goes on (context.next(),
 * which applies the _redirects proxy unchanged). The gate still checks both properly; this is only a filter.
 *
 * DOWNLOADER_DISABLED=1 in the site's environment switches the downloader off at the edge: every request gets 503 with
 * X-SmartVid-Disabled: 1, which the app shows as "switched off" (src/lib/vidbeeSession.js), and nothing on Beam wakes.
 * No Beam address lives here; _redirects stays the one place for it.
 */
const COOKIE = 'vidbee_session';
export const DISABLED_HEADER = 'X-SmartVid-Disabled';
export const RECONNECT_HEADER = 'X-SmartVid-Reconnect';
const SESSION_PATH = /^\/api\/vidbee\/session\/?$/;

/** Whether the request carries a non-empty vidbee_session cookie. */
export const hasSessionCookie = (header) =>
  String(header || '').split(';').some((part) => {
    const eq = part.indexOf('=');
    return eq > 0 && part.slice(0, eq).trim() === COOKIE && part.slice(eq + 1).trim() !== '';
  });

/** Whether the request carries `Authorization: Bearer <something>`. */
export const hasBearer = (header) => /^Bearer\s+\S+/i.test(String(header || '').trim());

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/** The embedding app's origin from ?parent=, only when it is a plain http(s) origin (as the gate does). */
const parentOrigin = (url) => {
  const raw = url.searchParams.get('parent');
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return (u.protocol === 'https:' || u.protocol === 'http:') && raw.replace(/\/$/, '') === u.origin ? u.origin : null;
  } catch {
    return null;
  }
};

const wantsPage = (request) => {
  const dest = request.headers.get('sec-fetch-dest');
  if (dest) return dest === 'iframe' || dest === 'document';
  return request.method === 'GET' && /text\/html/.test(request.headers.get('accept') || '');
};

const page = (title, detail, origin) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>SmartVidDownloader</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#0a0a0a;color:#e4e4e7;font:15px/1.5 system-ui,sans-serif;text-align:center;padding:24px;box-sizing:border-box}
h1{font-size:20px;margin:0 0 8px;color:#fff}p{margin:0 0 20px;color:#a1a1aa;max-width:420px}
button{background:#d9ff00;color:#000;border:0;border-radius:12px;padding:10px 20px;font-weight:800;font-size:14px;cursor:pointer}</style></head>
<body><main><h1>${esc(title)}</h1><p>${esc(detail)}</p>${origin ? `<button type="button" data-origin="${esc(origin)}" onclick="parent.postMessage({type:'smartviddownloader:reconnect'},this.dataset.origin)">Reconnect</button>` : ''}</main></body></html>`;

const answer = (request, url, status, { text, title, detail, json, headers = {} }) => {
  const base = { 'cache-control': 'no-store', ...headers };
  if (wantsPage(request)) {
    return new Response(page(title, detail, status === 401 ? parentOrigin(url) : null), { status, headers: { ...base, 'content-type': 'text/html; charset=utf-8' } });
  }
  if (json) {
    return new Response(JSON.stringify(json), { status, headers: { ...base, 'content-type': 'application/json' } });
  }
  return new Response(text, { status, headers: { ...base, 'content-type': 'text/plain; charset=utf-8' } });
};

/**
 * The session endpoint's CORS, as the gate sends it (credentialed, any origin, X-SmartVid-Disabled readable), for answers
 * given here instead of by the gate: without it a page on another origin could not read the 503 and would keep retrying.
 */
const sessionCorsHeaders = (request) => {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-credentials': 'true',
    'access-control-expose-headers': DISABLED_HEADER,
    vary: 'Origin',
  };
};

export default async (request, context) => {
  const url = new URL(request.url);
  if (Netlify.env.get('DOWNLOADER_DISABLED') === '1') {
    const sessionRequest = SESSION_PATH.test(url.pathname);
    const cors = sessionRequest ? sessionCorsHeaders(request) : {};
    if (sessionRequest && request.method === 'OPTIONS') {
      // Answer the preflight here (nothing on Beam wakes), so the POST that follows can read the 503 below.
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          'access-control-allow-methods': 'POST',
          'access-control-allow-headers': request.headers.get('access-control-request-headers') || 'authorization',
          'cache-control': 'no-store',
        },
      });
    }
    const message = 'SmartVidDownloader is switched off for now. Try again later.';
    return answer(request, url, 503, {
      text: message,
      json: sessionRequest ? { error: message, disabled: true } : null,
      title: 'SmartVidDownloader is switched off',
      detail: 'The downloader is switched off for now. Try again later.',
      headers: { ...cors, [DISABLED_HEADER]: '1', 'retry-after': '3600' },
    });
  }
  // A CORS preflight for the session request never carries credentials; the gate answers it.
  if (request.method === 'OPTIONS' && SESSION_PATH.test(url.pathname)) return context.next();
  if (hasSessionCookie(request.headers.get('cookie')) || hasBearer(request.headers.get('authorization'))) {
    return context.next();
  }
  const sessionRequest = SESSION_PATH.test(url.pathname);
  return answer(request, url, 401, {
    text: sessionRequest ? 'Sign in with your SmartVid account to use SmartVidDownloader.' : 'Open SmartVidDownloader from the app to start a session.',
    json: sessionRequest ? { error: 'Sign in with your SmartVid account to use SmartVidDownloader.' } : null,
    title: 'Your session has ended',
    detail: 'Open SmartVidDownloader again from SmartVid to keep downloading.',
    headers: sessionRequest ? {} : { [RECONNECT_HEADER]: '1' },
  });
};

export const config = { path: ['/vidbee/*', '/api/vidbee/*'] };
