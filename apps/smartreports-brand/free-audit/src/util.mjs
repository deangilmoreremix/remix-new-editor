// Small helpers shared by the checks.
// `source` (optional) is where this finding was seen: a page address, or a short description for lookups that are not pages (DNS records, say).
// The audit adds the collection time to every finding and, where a check names no source, the address it read.
export const finding = (severity, text, fix, weight = 1, source) => ({ severity, text, ...(fix ? { fix } : {}), weight, ...(source ? { source } : {}) });

/** How much fixing a finding matters: a failure counts double, scaled by the finding's weight and its area's weight. */
export const impactOf = (severity, findingWeight, categoryWeight) => (severity === 'fail' ? 2 : 1) * findingWeight * (categoryWeight / 10);
export const impactWord = (n) => (n >= 6 ? 'high' : n >= 3 ? 'medium' : 'low');

const VALUE = { pass: 1, warn: 0.5, fail: 0 };

/** 0 to 100 from the pass / warn / fail findings (info findings do not count); null when nothing was measured. */
export function scoreOf(findings) {
  let got = 0;
  let max = 0;
  for (const f of findings) {
    if (!(f.severity in VALUE)) continue;
    max += f.weight;
    got += f.weight * VALUE[f.severity];
  }
  return max ? Math.round((100 * got) / max) : null;
}

export const result = (id, title, findings, data = {}) => ({ id, title, score: scoreOf(findings), findings, data });

export const clip = (s, n = 80) => (String(s).length > n ? `${String(s).slice(0, n - 1)}…` : String(s));

/**
 * A crawled page whose own content can be measured: the site answered with an HTML document and did not refuse or fail the request (403, 429, 404, 5xx bodies are error pages, not the site's content).
 * A successful HTML answer with an empty body still counts (as a page with no words); a failed request or a file that is not HTML does not.
 */
export const readable = (p) => Boolean(p && (p.html || p.document)) && !(p.status >= 400);
export const hostOf = (u) => { try { return new URL(u).hostname.toLowerCase(); } catch { return ''; } };
export const bare = (h) => String(h).replace(/^www\./, '');
export const sameSite = (a, b) => bare(hostOf(a)) === bare(hostOf(b));

/** An absolute http(s) address without its #fragment, or null. */
export function abs(href, base) {
  try {
    const u = new URL(href, base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    return u.href;
  } catch { return null; }
}

/** The address a page's relative links, images and stylesheets are resolved against: its first usable <base href>, else the page's own address. */
export function baseOf(page) {
  const declared = page && page.$ ? (page.$('base[href]').first().attr('href') || '').trim() : '';
  return (declared && abs(declared, page.url)) || page.url;
}

// Elements a browser puts on their own line or in their own cell. Minified HTML has no whitespace between them, and .text() would glue their words together.
const BLOCKS = 'address,article,blockquote,br,caption,dd,details,div,dl,dt,fieldset,figcaption,figure,h1,h2,h3,h4,h5,h6,hr,li,main,ol,option,p,pre,section,summary,table,tbody,td,tfoot,th,thead,tr,ul';

/** The readable text of a page: no scripts, styles, navigation, footer or forms. Words in neighbouring blocks, list items, table cells and lines stay separate words. */
export function pageText($) {
  const body = $('body').clone();
  body.find('script,style,noscript,svg,template,nav,footer,header,aside,form').remove();
  body.find(BLOCKS).each((_, el) => { const e = $(el); e.before(' '); e.after(' '); });
  return body.text().replace(/\s+/g, ' ').trim();
}

/**
 * The number of words a visitor's browser would show for the served HTML, counted the way the browser worker counts them (every run of non-space
 * characters in the whole page, navigation, header and footer included), so the two numbers can be compared. pageText() leaves those parts out on purpose
 * for the content checks, which would make a server-rendered page with a big menu or footer look as if JavaScript supplied most of its text.
 */
export function renderedTokenCount($) {
  const body = $('body').clone();
  body.find('script,style,noscript,svg,template').remove();
  body.find(BLOCKS).each((_, el) => { const e = $(el); e.before(' '); e.after(' '); });
  return (body.text().match(/\S+/g) || []).length;
}

export const wordsOf = (t) => t.match(/[A-Za-zÀ-ɏ][A-Za-zÀ-ɏ'’-]*/g) || [];

export function syllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  const groups = w.replace(/e$/, '').match(/[aeiouy]+/g);
  return Math.max(1, groups ? groups.length : 1);
}

/** Flesch reading ease: higher is easier. 60 to 70 is plain English, below 30 is very hard. */
export function flesch(text) {
  const words = wordsOf(text);
  if (words.length < 30) return null;
  const sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) || []).length);
  const syl = words.reduce((n, w) => n + syllables(w), 0);
  return Math.round(206.835 - 1.015 * (words.length / sentences) - 84.6 * (syl / words.length));
}

const STOP = new Set(('a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not now of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours get got one two new').split(' '));

/** The most used words (and word pairs) of a text, most used first. */
export function topKeywords(text, n = 10) {
  const counts = new Map();
  const ws = wordsOf(text.toLowerCase()).map((w) => w.replace(/^['’-]+|['’-]+$/g, '')).filter((w) => w.length > 2);
  const bump = (k) => counts.set(k, (counts.get(k) || 0) + 1);
  ws.forEach((w, i) => {
    if (STOP.has(w)) return;
    bump(w);
    const next = ws[i + 1];
    if (next && !STOP.has(next)) bump(`${w} ${next}`);
  });
  return [...counts.entries()].filter(([k, c]) => c >= 2 || !k.includes(' ')).sort((a, b) => b[1] - a[1] || b[0].length - a[0].length).slice(0, n).map(([word, count]) => ({ word, count }));
}

/** What robots.txt rules are matched against: the path and its query string, so `Disallow: /*?sort=` applies to /catalog?sort=price. */
export function pathAndQuery(u) { const x = new URL(u); return x.pathname + x.search; }
