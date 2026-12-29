// The shared plumbing of the studio: building elements without innerHTML, the same-origin API calls (cfg.fetch, the x-openai-key header, the 401 rule),
// downloads as blobs, the report viewer and printing. Everything here works through the mount element `root`; nothing touches the host page outside it.
// Everything an audited website says is untrusted: elements are built with createElement and textContent only, never innerHTML with remote data.

export const SVGNS = 'http://www.w3.org/2000/svg';
export const KEY_HEADER = 'x-openai-key';

/** Element builders bound to one document (the host page's own, taken from root.ownerDocument). */
export function builders(doc) {
  function h(tag, props) {
    var el = doc.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'class') el.className = props[k];
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== false && props[k] != null) el.setAttribute(k, props[k]);
    });
    kids.flat(Infinity).forEach(function (c) { if (c != null && c !== false) el.appendChild(typeof c === 'string' || typeof c === 'number' ? doc.createTextNode(String(c)) : c); });
    return el;
  }
  function svg(tag, attrs) {
    var el = doc.createElementNS(SVGNS, tag);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  return { h: h, svg: svg };
}

/** URLSearchParams or a plain object to a small reader. Values are strings; a missing one is ''. */
export function readParams(p) {
  var o = {};
  if (p && typeof p.forEach === 'function' && typeof p.get === 'function') p.forEach(function (v, k) { o[k] = String(v); });
  else if (p && typeof p === 'object') Object.keys(p).forEach(function (k) { if (p[k] != null) o[k] = String(p[k]); });
  return { get: function (k) { return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : ''; }, all: function () { return Object.assign({}, o); } };
}

var safeName = function (n) { return String(n || '').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 150); };
/** The file name a response suggests (Content-Disposition), or ''. */
export function dispositionName(value) {
  var v = String(value || '');
  var star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(v);
  if (star) { try { return safeName(decodeURIComponent(star[1].trim().replace(/^"|"$/g, ''))); } catch (e) { /* fall through */ } }
  var m = /filename="?([^";]+)"?/i.exec(v);
  return m ? safeName(m[1]) : '';
}

/**
 * One screen's toolbox. Everything it starts (listeners, timers, requests, blob addresses, the viewer) is undone by dispose().
 * `shared` is state that outlives a screen switch (the "signed in" prompt is only raised once per mount).
 */
export function createScope(root, cfg, shared) {
  var doc = root.ownerDocument;
  var win = doc.defaultView || globalThis;
  var b = builders(doc);
  var listeners = [];
  var timers = new Set();
  var urls = new Set();
  var extras = [];
  var ctl = typeof AbortController === 'function' ? new AbortController() : null;
  var live = true;
  var api = String(cfg.api || '').replace(/\/+$/, '');

  var fetchFn = typeof cfg.fetch === 'function' ? cfg.fetch : function (u, i) { return globalThis.fetch(u, Object.assign({ credentials: 'same-origin' }, i || {})); };

  function inApi(url) { return typeof url === 'string' && (url === api || url.indexOf(api + '/') === 0 || url.indexOf(api + '?') === 0); }

  /** One request to the API base, through cfg.fetch. The person's own key goes only in the x-openai-key header, only to the API base. A 401 asks the host to sign in. */
  function raw(url, init) {
    if (!inApi(url)) return Promise.reject(new Error('That address is not part of SmartReports.'));
    var o = Object.assign({}, init || {});
    var headers = Object.assign({ 'X-Requested-With': 'smartreports' }, o.headers || {});
    var key = '';
    try { key = typeof cfg.openaiKey === 'function' ? String(cfg.openaiKey() || '') : ''; } catch (e) { key = ''; }
    if (key) headers[KEY_HEADER] = key;
    o.headers = headers;
    if (ctl && !o.signal) o.signal = ctl.signal;
    return Promise.resolve(fetchFn(url, o)).then(function (r) {
      if (r && r.status === 401 && !shared.signedInAsked) {
        shared.signedInAsked = true;
        try { if (typeof cfg.signIn === 'function') cfg.signIn(); } catch (e) { /* the host's prompt failed: the message below still shows */ }
      }
      return r;
    });
  }

  /** JSON in, JSON out. An error answer becomes an Error with the service's own plain message. */
  function call(method, url, body) {
    return raw(url, { method: method, headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok) throw new Error((j && j.message) || (r.status === 401 ? 'Please sign in to continue.' : 'Something went wrong.'));
          return j;
        });
      });
  }

  function on(target, type, fn, opts) { target.addEventListener(type, fn, opts); listeners.push([target, type, fn, opts]); }
  function after(fn, ms) { var id = win.setTimeout(function () { timers.delete(id); if (live) fn(); }, ms); timers.add(id); return id; }
  function clear(id) { win.clearTimeout(id); timers.delete(id); }
  function blobUrl(blob) { var u = URL.createObjectURL(blob); urls.add(u); return u; }
  function freeUrl(u) { if (urls.delete(u)) URL.revokeObjectURL(u); }
  function cleanup(fn) { extras.push(fn); }

  function saveBlob(blob, name) {
    var u = blobUrl(blob);
    var a = b.h('a', { href: u, download: safeName(name) || 'download' });
    root.appendChild(a); a.click(); a.remove();
    after(function () { freeUrl(u); }, 4000);
  }
  function saveText(name, text, type) { saveBlob(new Blob([text], { type: type }), name); }

  /** Fetches a file from the API and saves it (so the host's own sign-in applies; a plain link would not carry it). */
  function download(url, fallbackName) {
    return raw(url, { method: 'GET' }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error((j && j.message) || 'The download failed. Try again.'); });
      return r.blob().then(function (blob) { saveBlob(blob, dispositionName(r.headers && r.headers.get && r.headers.get('content-disposition')) || fallbackName); });
    });
  }

  /** Puts a picture from the API into an <img> (and optionally the link around it) as a blob address, so the host's own sign-in applies. */
  function picture(img, url, link) {
    return raw(url, { method: 'GET', headers: { Accept: 'image/*' } }).then(function (r) { return r.ok ? r.blob() : null; }).then(function (blob) {
      if (!blob || !live) return false;
      var u = blobUrl(blob); img.setAttribute('src', u); if (link) link.setAttribute('href', u); return true;
    }).catch(function () { return false; });
  }

  // The reports and the brand kit are whole web pages of their own. They are shown in an inert frame: no scripts, no navigation, its own strict policy
  // (a <meta> tag in the page), so nothing the audited site said can run. The frame is the report, never SmartReports itself.
  // The report page carries one script and a Print button of its own (they only work in a page that may run scripts). In this inert frame the script could not run (the browser
  // would log an error each time) and the button would do nothing next to the studio's own Print button, so both are left out. Nothing else of the page is changed.
  function inertPage(html) {
    try {
      var d = new DOMParser().parseFromString(html, 'text/html');
      Array.prototype.forEach.call(d.querySelectorAll('script, #print'), function (n) { n.remove(); });
      return '<!doctype html>' + d.documentElement.outerHTML;
    } catch (e) { return html; }
  }
  var viewer = null;
  function closeViewer() { if (viewer) { var u = viewer.url; viewer.el.remove(); viewer = null; if (u) freeUrl(u); } }
  function viewPage(url, title) {
    // A host that prefers its own way of showing a report page (the pod's own pages open it in a tab, as before) says so with cfg.openReport.
    if (typeof cfg.openReport === 'function') { cfg.openReport(url, title); return Promise.resolve(); }
    closeViewer();
    var note = b.h('p', { class: 'muted small', role: 'status' }, 'Loading…');
    var frame = null;
    var closeBtn = b.h('button', { class: 'btn ghost', type: 'button', onclick: closeViewer }, 'Close');
    var printBtn = b.h('button', { class: 'btn primary', type: 'button', disabled: 'disabled', onclick: function () { try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { note.textContent = 'This browser would not open the print window. Download the report instead.'; } } }, 'Print / save as PDF');
    var el = b.h('div', { class: 'sr-viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Report' }, b.h('div', { class: 'sr-viewer-bar' }, b.h('strong', null, title || 'Report'), b.h('span', { class: 'sr-viewer-actions' }, printBtn, closeBtn)), note);
    root.appendChild(el);
    viewer = { el: el, url: null };
    var mine = viewer;
    on(el, 'keydown', function (e) { if (e.key === 'Escape') closeViewer(); });
    closeBtn.focus();
    return raw(url, { method: 'GET', headers: { Accept: 'text/html' } }).then(function (r) {
      if (!r.ok) return r.json().catch(function () { return {}; }).then(function (j) { throw new Error((j && j.message) || 'The report could not be opened.'); });
      return r.text();
    }).then(function (html) {
      if (viewer !== mine || !live) return;
      // The page goes in as the frame's own document (srcdoc), not as a blob address: a host's frame-src policy does not apply to it, so no host needs a policy change.
      // No allow-scripts: nothing in the page can run. allow-same-origin lets this studio's own Print button reach the frame; allow-modals lets that print open.
      frame = b.h('iframe', { class: 'sr-viewer-frame', sandbox: 'allow-same-origin allow-modals', referrerpolicy: 'no-referrer', title: title || 'Report', srcdoc: inertPage(html) });
      note.remove(); el.appendChild(frame); printBtn.removeAttribute('disabled');
    }).catch(function (e) { if (viewer === mine) note.textContent = (e && e.message) || 'The report could not be opened.'; });
  }

  // The styles of the studio, as text, for a print page of its own (the host's own print rules are not ours to rely on).
  function studioCss() {
    var out = [];
    try {
      Array.prototype.forEach.call(doc.styleSheets, function (sheet) {
        var rules; try { rules = sheet.cssRules; } catch (e) { return; }
        Array.prototype.forEach.call(rules || [], function (rule) { var t = rule.cssText || ''; if (t.indexOf('.sr-studio') >= 0) out.push(t); });
      });
    } catch (e) { /* no styles to copy: the print page is plain */ }
    return out.join('\n');
  }
  /** Prints one part of the studio (a finished report) on its own, in an inert hidden frame, so the host page around it is not printed. */
  function printNode(node) {
    if (typeof cfg.printPage === 'function') { cfg.printPage(node); return; } // the pod's own pages print the page itself, as before
    var frame = b.h('iframe', { class: 'sr-print-frame', sandbox: 'allow-same-origin allow-modals', 'aria-hidden': 'true', tabindex: '-1', title: 'Print' });
    frame.setAttribute('srcdoc', '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:"><style>' + studioCss().replace(/<\/style/gi, '<\\/style') + '</style><div class="sr-studio sr-printing">' + node.outerHTML + '</div>');
    on(frame, 'load', function () {
      try { frame.contentWindow.focus(); frame.contentWindow.print(); } catch (e) { /* the browser refused to print */ }
      after(function () { frame.remove(); }, 120000);
    });
    root.appendChild(frame);
  }

  function dispose() {
    live = false;
    if (ctl) { try { ctl.abort(); } catch (e) { /* already done */ } }
    listeners.forEach(function (l) { l[0].removeEventListener(l[1], l[2], l[3]); }); listeners = [];
    timers.forEach(function (id) { win.clearTimeout(id); }); timers.clear();
    extras.splice(0).forEach(function (fn) { try { fn(); } catch (e) { /* best effort */ } });
    closeViewer();
    urls.forEach(function (u) { URL.revokeObjectURL(u); }); urls.clear();
  }

  return {
    root: root, doc: doc, win: win, cfg: cfg, api: api, h: b.h, svg: b.svg, raw: raw, call: call, on: on, after: after, clear: clear, blobUrl: blobUrl, freeUrl: freeUrl, cleanup: cleanup,
    saveBlob: saveBlob, saveText: saveText, download: download, picture: picture, viewPage: viewPage, printNode: printNode, alive: function () { return live; }, dispose: dispose,
  };
}
