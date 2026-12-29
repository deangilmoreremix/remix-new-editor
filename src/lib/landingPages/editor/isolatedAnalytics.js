/**
 * Google Analytics for pages whose author is not the site: gtag.js runs in a hidden frame with an opaque origin, never in the page.
 *
 * WHY: a Google tag id (G-…) is chosen by the page's author, and Google can attach a Tag Manager container to any such id, so gtag.js may run
 * scripts the author wrote. In the page itself those scripts would hold the site's origin, and with it the session of every signed-in visitor.
 * No check of the id can tell the two apart. `sandbox="allow-scripts"` WITHOUT allow-same-origin is the boundary: do not add it.
 *
 * The frame is told what it cannot see: the page's address, title and referrer, and one client id kept by the page, so a returning visitor is
 * still one visitor. Nothing is read back from it. Its own `document.referrer` is blanked: a browser could fill it with the full address of
 * the page, query string included.
 */
const GA_ID = /^G-[A-Z0-9]{4,14}$/;
const CLIENT_KEY = 'sv_ga_client';
const CLIENT_ID = /^\d{1,12}\.\d{1,12}$/;
const frames = new WeakMap(); // document -> Map(id -> frame handle)

/** Text that is safe inside an inline script of the frame. */
const inScript = (value) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** The visitor's Google Analytics client id: the one an earlier visit stored, the one gtag.js left in its own cookie before it was isolated, or a new one. */
export function gaClientId(win) {
  let id = '';
  try { id = win.localStorage.getItem(CLIENT_KEY) || ''; } catch { /* storage is blocked */ }
  if (!CLIENT_ID.test(id)) { try { id = /(?:^|;\s*)_ga=GA\d\.\d\.(\d+\.\d+)/.exec(win.document.cookie || '')?.[1] || ''; } catch { id = ''; } }
  if (!CLIENT_ID.test(id)) id = `${Math.floor(Math.random() * 2147483647) + 1}.${Math.floor(Date.now() / 1000)}`;
  try { win.localStorage.setItem(CLIENT_KEY, id); } catch { /* this visit only */ }
  return id;
}

/** The frame's document. `document.cookie` throws in an opaque origin, so gtag.js gets one that lives as long as the frame. */
export function gaFrameHtml(id, config, events = []) {
  // Without a base of its own the frame reports the page's full address (query string included) as its base. This stops code that only reads
  // it; code that removes the element gets the address back.
  const base = String(config?.page_location || 'about:blank').replace(/[&"<>]/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<!doctype html><meta charset="utf-8"><base href="${base}"><script>
(function(){var jar={};try{Object.defineProperty(document,'cookie',{get:function(){return Object.keys(jar).map(function(k){return k+'='+jar[k]}).join('; ')},set:function(v){var p=String(v).split(';')[0],i=p.indexOf('=');if(i>0)jar[p.slice(0,i).trim()]=p.slice(i+1)}})}catch(e){}})();
try{Object.defineProperty(document,'referrer',{get:function(){return ''}})}catch(e){}
window.dataLayer=[];function gtag(){dataLayer.push(arguments)}
gtag('js',new Date());gtag('config',${inScript(id)},${inScript(config)});
${inScript(events)}.forEach(function(name){gtag('event',name,{send_to:${inScript(id)}})});
addEventListener('message',function(e){if(e.source===parent&&e.data&&typeof e.data.svGaEvent==='string')gtag('event',e.data.svGaEvent,{send_to:${inScript(id)}})});
</script><script async src="https://www.googletagmanager.com/gtag/js?id=${id}"></script>`;
}

// Campaign tags are kept so GA can attribute the lead; everything else in the query (personal links carry
// ?firstname=&company=…) and the #hash are dropped before the URL is sent as page metadata.
const KEEP_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid'];
export function safePageLocation(href) {
  try {
    const u = new URL(href);
    const keep = new URLSearchParams();
    for (const k of KEEP_PARAMS) if (u.searchParams.has(k)) keep.set(k, u.searchParams.get(k));
    const q = keep.toString();
    return `${u.origin}${u.pathname}${q ? `?${q}` : ''}`;
  } catch {
    return undefined;
  }
}

/**
 * Starts Google Analytics for `id` (once per page) and sends `event` when one is given. Returns false for an id that is not a G- id.
 * @param {{ win?: Window, pageView?: boolean, pageLocation?: string, event?: string }} o
 */
export function sendToIsolatedGa(id, { win = globalThis, pageView = false, pageLocation = safePageLocation(win.location?.href), event = '' } = {}) {
  const doc = win?.document;
  if (!doc || !GA_ID.test(String(id || ''))) return false;
  if (!frames.has(doc)) frames.set(doc, new Map());
  const known = frames.get(doc).get(id);
  if (known) {
    if (event) { if (known.loaded) known.post(event); else known.waiting.push(event); }
    return true;
  }
  const referrer = safePageLocation(doc.referrer);
  const config = {
    client_id: gaClientId(win), send_page_view: pageView,
    ...(pageLocation ? { page_location: pageLocation } : {}), ...(doc.title ? { page_title: doc.title } : {}), ...(referrer ? { page_referrer: referrer } : {}),
  };
  const frame = doc.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');   // the boundary, see above
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  frame.setAttribute('data-sv-analytics', id);
  frame.title = 'Analytics';
  frame.style.cssText = 'position:absolute;width:1px;height:1px;left:-9999px;top:0;border:0;opacity:0;pointer-events:none';
  // The frame's origin is opaque, so there is no origin to address the message to; it carries an event name and nothing else.
  const handle = { loaded: false, waiting: [], post: (name) => frame.contentWindow?.postMessage({ svGaEvent: name }, '*') };
  frame.addEventListener('load', () => { handle.loaded = true; handle.waiting.splice(0).forEach(handle.post); });
  frame.srcdoc = gaFrameHtml(id, config, event ? [event] : []);
  (doc.body || doc.documentElement).appendChild(frame);
  frames.get(doc).set(id, handle);
  return true;
}
