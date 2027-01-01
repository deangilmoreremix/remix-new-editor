/**
 * Link-preview picture rules shared by the edge functions (page-meta.js for /p/<page>, watch-embed.js for /watch/<id>). Pure, so they are unit-tested
 * (src/lib/outreach/__tests__/previewThumbnail.test.js). Edge functions import nothing from src, so these rules mirror variantThumbnail in
 * src/lib/landingPages/enhance/variants.js.
 */

// A personal link's own thumbnail: a plain https still, at most 2048 characters (a longer one is refused, never cut), no credentials or secret in the address, never an animated GIF.
const SECRET_QUERY = /[?&#](token|key|secret|sig|signature|password|apikey|access_token)=/i;
export function thumbnailOf(v) {
  if (typeof v !== 'string' || v.length > 2048 || !/^https:\/\/[^\s"'<>()\\]+$/i.test(v) || SECRET_QUERY.test(v)) return '';
  try {
    const u = new URL(v);
    // Parameter names are checked after percent-decoding (`?%74oken=` is `token`), query and fragment alike.
    const names = [...u.searchParams.keys(), ...new URLSearchParams(String(u.hash || '').replace(/^#/, '')).keys()];
    return u.username || u.password || /\.gif$/i.test(u.pathname) || names.some((k) => /^(token|key|secret|sig|signature|password|apikey|access_token)$/i.test(k.trim())) ? '' : v;
  } catch { return ''; }
}

/** The hosts a preview picture may come from: the project's own storage (public bucket paths only) and this site itself. */
export function trustedImageHosts({ supabaseUrl = '', origin = '' } = {}) {
  const host = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
  return { storage: host(supabaseUrl), site: host(origin) };
}

/** thumbnailOf, and the address must also be on a trusted host: the project's storage (/storage/v1/object/public/...) or this site. Anything else gives ''. */
export function trustedThumbnail(v, hosts = {}) {
  const ok = thumbnailOf(v);
  if (!ok) return '';
  try {
    const u = new URL(ok);
    const h = u.hostname.toLowerCase();
    if (hosts.storage && h === hosts.storage && u.pathname.startsWith('/storage/v1/object/public/')) return ok;
    if (hosts.site && h === hosts.site) return ok;
    return '';
  } catch { return ''; }
}

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/**
 * Put `image` into the head of `html` as og:image and twitter:image (and a large twitter card), replacing the ones already there. The address is escaped; nothing else
 * from the request is written. `html` is returned unchanged when there is no usable image or no </head>.
 */
export function withPreviewImage(html, image) {
  const src = thumbnailOf(image);
  if (!src || !/<\/head>/i.test(html)) return html;
  const own = /<meta\s+[^>]*?(?:property|name)\s*=\s*["'](?:og:image(?::[a-z_]+)?|twitter:image(?::alt)?|twitter:card)["'][^>]*>\s*/gi;
  const tags = [
    `<meta property="og:image" content="${esc(src)}">`,
    `<meta name="twitter:image" content="${esc(src)}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join('\n    ');
  return html.replace(/<head[\s\S]*?<\/head>/i, (head) => head.replace(own, '')).replace(/<\/head>/i, `    ${tags}\n  </head>`);
}
