/* global Netlify, Headers */
/**
 * Netlify Edge Function: let the public video player (/watch/<id> and /v/<business>/<slug>) be
 * embedded on any website. The site-wide header rule (netlify.toml) sends
 * X-Frame-Options: SAMEORIGIN and a restrictive frame-ancestors CSP, and
 * Netlify merges header rules rather than overriding them, so the player's
 * framing headers are rewritten here instead. Only framing changes; every
 * other security header is kept.
 *
 * Link previews of a personal link: a prospect's /watch/<id>?c=...&thumb=<https address> link shows THAT prospect's own thumbnail (the one the campaign made for them) as
 * og:image / twitter:image instead of the site's generic picture. The address is used only when it passes trustedThumbnail (https, no credentials or secret, not a GIF, on this
 * project's public storage or this site) and is escaped; anything else leaves today's tags untouched. The link carries only the picture's address, no prospect value is written
 * into the page, and a personalised response is never kept in a shared cache.
 */
import { trustedThumbnail, trustedImageHosts, withPreviewImage } from './lib/previewThumb.js';

export default async (request, context) => {
  const url = new URL(request.url);
  const response = await context.next();
  const headers = new Headers(response.headers);
  headers.delete('x-frame-options');
  headers.set('content-security-policy', 'frame-ancestors *');

  const isHtml = (headers.get('content-type') || '').includes('text/html');
  const rawThumb = url.pathname.startsWith('/watch/') ? url.searchParams.get('thumb') : '';
  if (rawThumb && isHtml) {
    const env = typeof Netlify !== 'undefined' && Netlify?.env ? Netlify.env : { get: () => '' };
    const image = trustedThumbnail(rawThumb, trustedImageHosts({ supabaseUrl: env.get('VITE_SUPABASE_URL') || env.get('SUPABASE_URL') || '', origin: url.origin }));
    if (image) {
      const html = withPreviewImage(await response.text(), image);
      headers.set('cache-control', 'private, no-store');
      headers.delete('content-length');
      return new Response(html, { status: response.status, statusText: response.statusText, headers });
    }
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
};

export const config = { path: ['/watch/*', '/v/*'] };
