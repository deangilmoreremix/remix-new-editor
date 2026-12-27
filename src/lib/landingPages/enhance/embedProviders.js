/* eslint-disable no-cond-assign, no-control-regex -- ported verbatim from OpenHiggsBolt (regex exec loops, control-char stripping) */
/**
 * Embedded business videos (VP-007): YouTube, Vimeo and Wistia. This is the ONLY place that decides what may be embedded.
 *
 *   parseEmbed(url)            -> { provider, id, hash?, https, key } | null   (any common address of a video on these three providers)
 *   embedPlayerSrc(embed)      -> the iframe address, built ONLY from the provider and the id on an allow-listed origin
 *   isAllowedEmbedSrc(src)     -> true only for an address embedPlayerSrc could have produced (origin, path and query checked)
 *   canonicalEmbedUrl(embed)   -> the public watch address (the external-link fallback and what is saved in a page)
 *   providerThumbnail(embed)   -> the provider's own picture address where it is predictable (YouTube only), else ''
 *   withEmbedMeta(url, meta)   -> the watch address plus the video's title / source page / picture kept in the fragment (additive)
 *   readEmbedMeta(url)         -> { title, sourcePage, thumbnail } read back (bounded, https only)
 *   sanitizeVideoSlot(value)   -> the saved value of a video slot made safe (an embed is rewritten to its canonical form, a
 *                                 provider address that is not a video is refused); anything that is not a provider address is untouched
 *
 * An arbitrary iframe address is never accepted: nothing the visitor or the owner types ever reaches an iframe `src` except
 * through parseEmbed -> embedPlayerSrc. The checks are exact host matches (never "ends with a substring"), no user info, no odd ports.
 */

export const EMBED_PROVIDER_IDS = Object.freeze(['youtube', 'vimeo', 'wistia']);
export const EMBED_LABEL = Object.freeze({ youtube: 'YouTube', vimeo: 'Vimeo', wistia: 'Wistia' });
/** The only origins an embedded player may be loaded from. */
export const EMBED_ORIGINS = Object.freeze({ youtube: 'https://www.youtube-nocookie.com', vimeo: 'https://player.vimeo.com', wistia: 'https://fast.wistia.net' });
/** Provider scripts the adapters load (only after the visitor presses play). */
export const EMBED_SCRIPTS = Object.freeze({ youtube: 'https://www.youtube.com/iframe_api', wistia: 'https://fast.wistia.net/assets/external/E-v1.js' });

const YT_HOSTS = ['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'];
const YT_ID = '([A-Za-z0-9_-]{11})(?![A-Za-z0-9_-])';
const VIMEO_HASH = /^[0-9a-f]{6,24}$/i;

/** @returns {{ provider:'youtube'|'vimeo'|'wistia', id:string, hash?:string, https:boolean, key:string }|null} */
export function parseEmbed(input) {
  let u;
  try { u = new URL(String(input ?? '').trim()); } catch { return null; }
  if (!['http:', 'https:'].includes(u.protocol) || !u.hostname || u.username || u.password) return null;
  if (u.port && !(u.protocol === 'https:' && u.port === '443') && !(u.protocol === 'http:' && u.port === '80')) return null;
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname || '';
  const https = u.protocol === 'https:';
  const make = (provider, id, hash) => ({ provider, id, ...(hash ? { hash } : {}), https, key: `${provider}:${id}` });
  let m;
  if (YT_HOSTS.includes(host)) {
    if ((m = new RegExp(`^/(?:embed|shorts|live|v)/${YT_ID}`).exec(path))) return make('youtube', m[1]);
    if (path === '/watch' && (m = new RegExp(`(?:^|&)v=${YT_ID}`).exec(u.search.slice(1)))) return make('youtube', m[1]);
    return null;
  }
  if (host === 'youtu.be') return (m = new RegExp(`^/${YT_ID}`).exec(path)) ? make('youtube', m[1]) : null;
  if (host === 'player.vimeo.com') {
    if (!(m = /^\/video\/(\d{3,12})(?!\d)/.exec(path))) return null;
    const h = u.searchParams.get('h') || '';
    return make('vimeo', m[1], VIMEO_HASH.test(h) ? h.toLowerCase() : '');
  }
  if (host === 'vimeo.com') {
    if (!(m = /^\/(?:channels\/[\w-]+\/|groups\/[\w-]+\/videos\/|album\/\d+\/video\/|showcase\/\d+\/video\/)?(\d{3,12})(?:\/([0-9a-f]{6,24}))?\/?$/i.exec(path))) return null;
    const h = m[2] || u.searchParams.get('h') || '';
    return make('vimeo', m[1], VIMEO_HASH.test(h) ? h.toLowerCase() : '');
  }
  if (host === 'wi.st') return (m = /^\/(?:embed\/)?medias\/([a-z0-9]{6,20})\/?$/i.exec(path)) ? make('wistia', m[1].toLowerCase()) : null;
  if (host === 'fast.wistia.net' || host === 'fast.wistia.com' || host === 'wistia.com' || host.endsWith('.wistia.com')) {
    return (m = /^\/(?:embed\/iframe|embed\/medias|medias)\/([a-z0-9]{6,20})(?![a-z0-9])/i.exec(path)) ? make('wistia', m[1].toLowerCase()) : null;
  }
  return null;
}

/** Hosts of the three providers (so an address on one of them that is not a video can be refused rather than left in a page). */
export function isProviderHost(input) {
  let u;
  try { u = new URL(String(input ?? '').trim()); } catch { return false; }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  return YT_HOSTS.includes(host) || host === 'youtu.be' || host === 'vimeo.com' || host === 'player.vimeo.com' || host === 'wi.st' || host === 'wistia.com' || host === 'fast.wistia.net' || host === 'fast.wistia.com' || host.endsWith('.wistia.com');
}

/** The iframe address. `api` adds what each provider needs so its player can be driven; nothing else is ever put in the query. */
export function embedPlayerSrc(embed, { start = 0, origin = '' } = {}) {
  if (!embed || !EMBED_PROVIDER_IDS.includes(embed.provider)) return '';
  const id = String(embed.id || '');
  const t = Number.isFinite(Number(start)) && Number(start) > 0 ? Math.min(86400, Math.floor(Number(start))) : 0;
  const o = /^https?:\/\/[A-Za-z0-9.:-]{1,100}$/.test(String(origin)) ? `&origin=${encodeURIComponent(origin)}` : '';
  if (embed.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(id)) return `${EMBED_ORIGINS.youtube}/embed/${id}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1${t ? `&start=${t}` : ''}${o}`;
  if (embed.provider === 'vimeo' && /^\d{3,12}$/.test(id)) return `${EMBED_ORIGINS.vimeo}/video/${id}?${embed.hash && VIMEO_HASH.test(embed.hash) ? `h=${embed.hash}&` : ''}api=1&dnt=1&playsinline=1`;
  if (embed.provider === 'wistia' && /^[a-z0-9]{6,20}$/.test(id)) return `${EMBED_ORIGINS.wistia}/embed/iframe/${id}?seo=false&videoFoam=false`;
  return '';
}

/** True only for an address of the shape embedPlayerSrc builds. Used to double-check every iframe before it is attached. */
export function isAllowedEmbedSrc(src) {
  let u;
  try { u = new URL(String(src ?? '')); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password || u.port || u.hash) return false;
  if (u.origin === EMBED_ORIGINS.youtube) return /^\/embed\/[A-Za-z0-9_-]{11}$/.test(u.pathname);
  if (u.origin === EMBED_ORIGINS.vimeo) return /^\/video\/\d{3,12}$/.test(u.pathname);
  if (u.origin === EMBED_ORIGINS.wistia) return /^\/embed\/iframe\/[a-z0-9]{6,20}$/.test(u.pathname);
  return false;
}

export function canonicalEmbedUrl(embed) {
  if (!embed) return '';
  if (embed.provider === 'youtube') return `https://www.youtube.com/watch?v=${embed.id}`;
  if (embed.provider === 'vimeo') return `https://vimeo.com/${embed.id}${embed.hash ? `/${embed.hash}` : ''}`;
  if (embed.provider === 'wistia') return `https://fast.wistia.net/embed/iframe/${embed.id}`;
  return '';
}

export function providerThumbnail(embed) {
  return embed?.provider === 'youtube' && /^[A-Za-z0-9_-]{11}$/.test(embed.id) ? `https://img.youtube.com/vi/${embed.id}/hqdefault.jpg` : '';
}

// ---- what the owner knows about the video (kept next to the address, in its fragment: additive, the saved shape does not change)
const META_KEY = 'vp';
const httpsOnly = (v, max = 600) => { const s = String(v ?? '').trim(); return /^https:\/\/[^\s"'<>()\\]+$/i.test(s) && s.length <= max ? s : ''; };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

/** @returns {{ title:string, sourcePage:string, thumbnail:string }} */
export function readEmbedMeta(url) {
  try {
    const u = new URL(String(url ?? '').trim());
    const raw = new URLSearchParams(u.hash.replace(/^#/, '')).get(META_KEY);
    if (!raw || raw.length > 1800) return { title: '', sourcePage: '', thumbnail: '' };
    const j = JSON.parse(raw);
    return { title: text(j?.t, 120), sourcePage: httpsOnly(j?.s), thumbnail: httpsOnly(j?.i) };
  } catch { return { title: '', sourcePage: '', thumbnail: '' }; }
}

const safeFragment = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** The canonical address of an embed with its (bounded) title, source page and picture in the fragment. Not an embed: ''. */
export function withEmbedMeta(url, meta = {}) {
  const embed = parseEmbed(url);
  if (!embed || !embed.https) return '';
  const base = canonicalEmbedUrl(embed);
  const j = {};
  const t = text(meta.title, 120); const s = httpsOnly(meta.sourcePage); const i = httpsOnly(meta.thumbnail);
  if (t) j.t = t; if (s) j.s = s; if (i) j.i = i;
  // Stays well under the 1800-character limit readEmbedMeta accepts (and the 2048 of a saved address): the picture goes first, then the source page.
  for (const drop of ['', 'i', 's', 't']) {
    if (drop) delete j[drop];
    const frag = Object.keys(j).length ? safeFragment(JSON.stringify(j)) : '';
    if (frag.length <= 1700) return frag ? `${base}#${META_KEY}=${frag}` : base;
  }
  return base;
}

/**
 * The value of a video slot as it may be saved / served. An https embed address becomes its canonical form (id only, plus the bounded
 * meta); an address on a provider host that is NOT a video (a channel, a playlist, a page that merely looks like one) becomes '';
 * a plain http embed becomes ''. Everything else (a video file, a {{token}}, an empty value) is returned untouched, because it never
 * reaches an iframe.
 */
export function sanitizeVideoSlot(value) {
  if (typeof value !== 'string') return value;
  const s = value.trim();
  if (!s) return value;
  const embed = parseEmbed(s);
  if (embed) return embed.https ? withEmbedMeta(s, readEmbedMeta(s)) : '';
  return isProviderHost(s) ? '' : value;
}
