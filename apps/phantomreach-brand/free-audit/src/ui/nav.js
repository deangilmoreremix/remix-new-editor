// Adds a "Free site audit" entry to the vendored Phantom Reach sidebar. The gateway puts this script on every upstream page.
// Upstream draws its sidebar entries as <button>s that call the router, so this copies the look of an inactive one (same classes, so it gets the
// same theme) and navigates with a normal page load. React owns the sidebar and may redraw it, so the entry is put back whenever it goes missing.
// It waits until after the page has loaded so React never sees an unexpected node while it is attaching to the page.
(function () {
  if (location.pathname.indexOf('/_gate/free-audit') === 0) return;
  var HREF = '/_gate/free-audit';
  var SVGNS = 'http://www.w3.org/2000/svg';

  function icon(like) {
    var s = document.createElementNS(SVGNS, 'svg');
    if (like) { s.setAttribute('class', like.getAttribute('class') || ''); }
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor');
    s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('aria-hidden', 'true');
    var c = document.createElementNS(SVGNS, 'circle'); c.setAttribute('cx', '11'); c.setAttribute('cy', '11'); c.setAttribute('r', '7');
    var l = document.createElementNS(SVGNS, 'path'); l.setAttribute('d', 'm20 20-3.5-3.5');
    s.appendChild(c); s.appendChild(l);
    return s;
  }

  function add() {
    var nav = document.querySelector('aside nav, nav');
    if (!nav || nav.querySelector('[data-free-audit]')) return;
    var buttons = [].slice.call(nav.querySelectorAll('button'));
    // Copy an entry that is not the current page, so the copy does not look selected.
    var here = location.pathname;
    var model = buttons.filter(function (b) { return /settings/i.test(b.textContent) !== (here.indexOf('/settings') === 0); })[0] || buttons[0];
    if (!model) return;
    var el = model.cloneNode(true);
    el.setAttribute('data-free-audit', '1');
    el.removeAttribute('aria-current');
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) { if (node.nodeValue.trim()) { node.nodeValue = 'Free site audit'; break; } }
    var oldIcon = el.querySelector('svg');
    if (oldIcon) oldIcon.replaceWith(icon(oldIcon));
    el.addEventListener('click', function (e) { e.preventDefault(); location.assign(HREF); });
    model.parentNode.insertBefore(el, buttons.length > 1 ? buttons[buttons.length - 1].nextSibling : model.nextSibling);
  }

  var queued = false;
  function soon() { if (queued) return; queued = true; setTimeout(function () { queued = false; add(); }, 80); }
  function start() { add(); new MutationObserver(soon).observe(document.body, { childList: true, subtree: true }); }
  function afterLoad() { setTimeout(start, 500); }
  if (document.readyState === 'complete') afterLoad(); else window.addEventListener('load', afterLoad);
})();
