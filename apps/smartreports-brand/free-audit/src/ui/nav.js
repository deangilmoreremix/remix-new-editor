// Adds "Free site audit" and "Market scan" entries to the vendored sidebar. The gateway puts this script on every upstream page.
// Upstream draws its sidebar entries as <button>s that call the router, so this copies the look of an inactive one (same classes, so it gets the
// same theme) and navigates with a normal page load. React owns the sidebar and may redraw it, so the entry is put back whenever it goes missing.
// It waits until after the page has loaded so React never sees an unexpected node while it is attaching to the page.
(function () {
  if (location.pathname.indexOf('/_gate/free-audit') === 0) return;
  var ENTRIES = [
    { id: 'audit', href: '/_gate/free-audit', label: 'Free site audit', paths: [['circle', { cx: '11', cy: '11', r: '7' }], ['path', { d: 'm20 20-3.5-3.5' }]] },
    { id: 'market', href: '/_gate/free-audit/market', label: 'Market scan', paths: [['path', { d: 'M12 21s-7-5.2-7-11a7 7 0 0 1 14 0c0 5.8-7 11-7 11z' }], ['circle', { cx: '12', cy: '10', r: '2.5' }]] },
  ];
  var SVGNS = 'http://www.w3.org/2000/svg';

  function icon(like, entry) {
    var s = document.createElementNS(SVGNS, 'svg');
    if (like) { s.setAttribute('class', like.getAttribute('class') || ''); }
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    entry.paths.forEach(function (p) {
      var el = document.createElementNS(SVGNS, p[0]);
      Object.keys(p[1]).forEach(function (k) { el.setAttribute(k, p[1][k]); });
      s.appendChild(el);
    });
    return s;
  }

  function add() {
    var nav = document.querySelector('aside nav, nav');
    if (!nav) return;
    ENTRIES.forEach(function (entry) {
      if (nav.querySelector('[data-free-audit="' + entry.id + '"]')) return;
      var buttons = [].slice.call(nav.querySelectorAll('button')).filter(function (b) { return !b.hasAttribute('data-free-audit'); });
      // Copy an entry that is not the current page, so the copy does not look selected.
      var here = location.pathname;
      var model = buttons.filter(function (b) { return /settings/i.test(b.textContent) !== (here.indexOf('/settings') === 0); })[0] || buttons[0];
      if (!model) return;
      var el = model.cloneNode(true);
      el.setAttribute('data-free-audit', entry.id);
      el.removeAttribute('aria-current');
      var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) { if (node.nodeValue.trim()) { node.nodeValue = entry.label; break; } }
      var oldIcon = el.querySelector('svg');
      if (oldIcon) oldIcon.replaceWith(icon(oldIcon, entry));
      el.addEventListener('click', function (e) { e.preventDefault(); location.assign(entry.href); });
      var mine = [].slice.call(nav.querySelectorAll('[data-free-audit]'));
      var after = mine.length ? mine[mine.length - 1] : buttons.length > 1 ? buttons[buttons.length - 1] : model;
      after.parentNode.insertBefore(el, after.nextSibling);
    });
  }

  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; add(); }, 80); }
  function start() { add(); new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); }
  function afterLoad() { setTimeout(start, 500); }
  if (document.readyState === 'complete') afterLoad(); else window.addEventListener('load', afterLoad);
})();
