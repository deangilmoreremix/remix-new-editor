// SmartReports as a native studio. mountSmartReports(root, cfg) draws the free site audit, the market scan, the video report and the optional Browser AI
// into `root` (no iframe, no page loads) and returns { destroy() }. It talks only to cfg.api through cfg.fetch; see README.md for the whole contract.
import { createScope, readParams } from './core.js';
import { KNOWN, send as sendAction, supported } from './handoff.js';
import { mountAudit } from './audit.js';
import { mountMarket } from './market.js';

const VIEWS = ['audit', 'market', 'video', 'ai'];
const TABS = [['audit', 'Free site audit'], ['market', 'Market scan']];

export function mountSmartReports(root, cfg) {
  if (!root || typeof root.appendChild !== 'function') throw new Error('mountSmartReports needs an element to draw into.');
  const conf = Object.assign({ api: '/api/smartreports/v1', view: 'audit', params: {}, actions: [] }, cfg || {});
  const doc = root.ownerDocument;
  const shared = { signedInAsked: false, actionListeners: new Set() };
  const had = root.classList.contains('sr-studio');
  root.classList.add('sr-studio');

  const bar = doc.createElement('header'); bar.className = 'bar';
  const brand = doc.createElement('div'); brand.className = 'brand';
  const dot = doc.createElement('span'); dot.className = 'dot';
  const name = doc.createElement('strong'); name.textContent = 'SmartReports';
  brand.append(dot, name);
  const nav = doc.createElement('nav'); nav.setAttribute('aria-label', 'SmartReports');
  const tabs = {};
  const content = doc.createElement('main'); content.className = 'sr-main';
  bar.append(brand, nav);
  root.append(bar, content);

  let current = null; // { name, scope, handle, token }
  let serial = 0;
  let gone = false;
  const tabHandlers = [];

  TABS.forEach(([view, label]) => {
    const a = doc.createElement('button'); a.type = 'button'; a.className = 'sr-tab'; a.textContent = label;
    const fn = () => go(view, {});
    a.addEventListener('click', fn); tabHandlers.push([a, fn]);
    nav.appendChild(a); tabs[view] = a;
  });
  function markTabs(view) { Object.keys(tabs).forEach((k) => { if (k === view) tabs[k].setAttribute('aria-current', 'page'); else tabs[k].removeAttribute('aria-current'); }); }

  function teardown() {
    if (!current) return;
    try { if (current.handle && typeof current.handle.destroy === 'function') current.handle.destroy(); } catch (e) { /* best effort */ }
    current.scope.dispose();
    current = null;
    content.textContent = '';
  }

  /** Switches screen inside the studio. The host hears about it through cfg.onNavigate and may return false to take over the move itself. */
  function go(view, params) {
    if (gone || VIEWS.indexOf(view) < 0) return;
    let allow;
    try { allow = typeof conf.onNavigate === 'function' ? conf.onNavigate(view, params || {}, 'go') : undefined; } catch (e) { allow = undefined; }
    if (allow === false) return;
    show(view, params || {});
  }

  function show(view, params) {
    teardown();
    const token = ++serial;
    markTabs(view);
    const scope = createScope(content, conf, shared);
    scope.params = readParams(params);
    scope.go = go;
    scope.sync = (v, p) => { try { if (typeof conf.onNavigate === 'function') conf.onNavigate(v, p || {}, 'sync'); } catch (e) { /* the host's own business */ } };
    scope.actions = () => supported(conf);
    scope.send = (action, payload) => sendAction(conf, action, payload);
    scope.onActions = (fn) => { shared.actionListeners.add(fn); scope.cleanup(() => shared.actionListeners.delete(fn)); };
    current = { name: view, scope, handle: null, token };
    const fail = (e) => { if (token === serial && !gone) { content.textContent = ''; const p = doc.createElement('p'); p.className = 'muted'; p.textContent = (e && e.message) || 'This screen could not be opened.'; content.appendChild(p); } };
    try {
      if (view === 'audit') current.handle = mountAudit(scope);
      else if (view === 'market') current.handle = mountMarket(scope);
      else {
        const loading = doc.createElement('p'); loading.className = 'muted'; loading.textContent = view === 'video' ? 'Loading the video maker…' : 'Loading Browser AI…';
        content.appendChild(loading);
        // The heavy screens are loaded only now. A bundler turns each import() into its own file.
        const load = view === 'video' ? import('./video.js').then((m) => m.mountVideo(scope)) : import('./ai.js').then((m) => m.mountAi(scope));
        load.then((handle) => {
          if (token !== serial || gone) { if (handle && handle.destroy) handle.destroy(); return; }
          loading.remove(); current.handle = handle;
        }).catch(fail);
      }
    } catch (e) { fail(e); }
  }

  const first = VIEWS.indexOf(conf.view) >= 0 ? conf.view : 'audit';
  show(first, conf.params);

  return {
    /** Draws the screen again with the host's current list of actions (for a host that learns what it can do after the studio is mounted). */
    refreshActions() { shared.actionListeners.forEach((fn) => { try { fn(); } catch (e) { /* ignore */ } }); },
    /** Opens a screen from the host (for example when its own menu changes). */
    open(view, params) { show(VIEWS.indexOf(view) >= 0 ? view : 'audit', params || {}); },
    destroy() {
      if (gone) return;
      gone = true; serial++;
      teardown();
      tabHandlers.forEach(([el, fn]) => el.removeEventListener('click', fn));
      bar.remove(); content.remove();
      shared.actionListeners.clear();
      if (!had) root.classList.remove('sr-studio');
    },
  };
}

export { KNOWN as HANDOFF_ACTIONS };
