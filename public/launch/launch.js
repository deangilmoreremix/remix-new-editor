/* SmartVideo AI launch funnel renderer.
   Builds each page from window.LAUNCH (config.js) and window.LAUNCH_CONTENT (content.js).
   Vanilla JS, no dependencies. Page is chosen by <body data-page="...">. */
(function () {
  'use strict';
  var C = window.LAUNCH, X = window.LAUNCH_CONTENT, page = document.body.getAttribute('data-page'), P = X[page];
  if (!C || !X || !P) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function thumb(n) { return '/thumbnails/studios/' + n + '.webp'; }
  function copyText(t) {   // Clipboard API where allowed, otherwise the old textarea copy; rejects if neither worked
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (res, rej) {
      var ta = el('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); if (ok) res(); else rej();
    });
  }

  /* ---------- tokens ---------- */
  var worth = C.products.reduce(function (a, p) { return a + p.worth; }, 0);
  var T = {
    fe: C.prices.fe, feWas: C.prices.feWas, pro: C.prices.pro, max: C.prices.max, agency: C.prices.agency, teams: C.prices.teams,
    bundle: C.prices.bundle, payment: C.prices.payment, payments: C.prices.payments, total: worth, worthTotal: worth, save: worth - C.prices.bundle,
    paytotal: C.prices.payment * C.prices.payments, days: C.guaranteeDays, code: C.coupon.code, coupon: C.coupon.label
  };
  function fill(s) { return String(s).replace(/\{(\w+)\}/g, function (m, k) { return T[k] != null ? T[k] : m; }); }
  function money(k) { return '$' + (T[k] != null ? T[k] : k); }
  function rich(parent, text) {            // *word* becomes gradient italic emphasis
    fill(text).split('*').forEach(function (seg, i) { if (!seg) return; if (i % 2) parent.appendChild(el('em', '', seg)); else parent.appendChild(document.createTextNode(seg)); });
    return parent;
  }
  function svgIcon(d) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
    p.setAttribute('d', d); s.appendChild(p); return s;
  }
  var ICONS = {
    bolt: 'M13 2L4 14h7l-1 8 9-12h-7z', play: 'M4 5h16v14H4zM10 9v6l5-3z', image: 'M3 4h18v16H3zM3 15l5-5 5 5 3-3 5 5',
    users: 'M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2M9 11a4 4 0 100-8 4 4 0 000 8M22 21v-2a4 4 0 00-3-3.9M16 3.1a4 4 0 010 7.8',
    mic: 'M12 2a3 3 0 00-3 3v6a3 3 0 006 0V5a3 3 0 00-3-3zM19 11a7 7 0 01-14 0M12 18v4', brush: 'M3 21c3 0 5-1 5-4a3 3 0 013-3l9-9-3-3-9 9a3 3 0 00-3 3c0 2-1 5-2 7',
    layers: 'M12 2l10 6-10 6L2 8zM2 14l10 6 10-6', clock: 'M12 7v5l3 2M21 12a9 9 0 11-18 0 9 9 0 0118 0', cloud: 'M18 18a4 4 0 000-8 6 6 0 00-11.7 1.5A4.5 4.5 0 007 18z',
    mail: 'M3 6h18v12H3zM3 7l9 6 9-6', doc: 'M6 2h9l5 5v15H6zM14 2v6h6', grid: 'M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z',
    chat: 'M21 12a8 8 0 01-11.6 7.1L3 21l1.9-6.4A8 8 0 1121 12z', link: 'M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1',
    chart: 'M4 18l5-6 4 3 7-9', shield: 'M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z', infinity: 'M7 8a4 4 0 100 8c3 0 7-8 10-8a4 4 0 010 8c-3 0-7-8-10-8z',
    star: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z', lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4'
  };

  /* ---------- tracking + links ---------- */
  window.dataLayer = window.dataLayer || [];
  function track(event, params) { var o = { event: event }; for (var k in (params || {})) o[k] = params[k]; window.dataLayer.push(o); }
  function linkFor(key) { if (!key) return '#'; if (key.charAt(0) === '/') return key; return C.links[key] || '#'; }
  function setLink(a, key) {
    var u = linkFor(key); a.setAttribute('href', u); a.setAttribute('data-link', key);
    if (/^https?:/.test(u)) { a.target = '_blank'; a.rel = 'noopener'; }
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-link]'); if (!a) return;
    track('launch_click', { page: page, link_name: a.getAttribute('data-link'), link_text: (a.textContent || '').trim().slice(0, 40) });
  }, true);

  /* ---------- reveal + count-up ---------- */
  var rio = hasIO && !reduce ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' }) : null;
  function reveal(n, i) { n.classList.add('rv'); if (!rio) { n.classList.add('in'); return n; } n.style.transitionDelay = ((i || 0) % 3) * 80 + 'ms'; rio.observe(n); return n; }
  function whenVisible(node, cb) {
    if (!hasIO) { cb(); return; }
    var o = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { o.disconnect(); cb(); } }, { threshold: 0.3 }); o.observe(node);
  }
  function countUp(node, to, suf) {
    var t0 = null, d = 1200;
    if (reduce) { node.textContent = to.toLocaleString('en-US') + suf; return; }
    (function f(ts) { if (!t0) t0 = ts; var k = Math.min(1, (ts - t0) / d), v = Math.round(to * (1 - Math.pow(1 - k, 3))); node.textContent = v.toLocaleString('en-US') + suf; if (k < 1) requestAnimationFrame(f); })(performance.now());
  }

  /* ---------- page shell ---------- */
  document.title = fill(P.title);
  document.body.classList.add('launch'); if (P.theme) document.body.classList.add(P.theme);
  var app = $('#app'); app.textContent = '';

  var firstCta = null;
  function secWrap(cls, i) { var s = el('section', cls || ''); var rw = el('div', 'rw'); s.appendChild(rw); app.appendChild(s); return { s: s, rw: rw }; }
  function head(rw, o, center) {
    var box = el('div', center === false ? '' : 'center');
    if (o.eyebrow) box.appendChild(reveal(el('p', 'eyebrow lime', fill(o.eyebrow)), 0));
    if (o.title) box.appendChild(reveal(rich(el('h2', 'h h-l'), o.title), 1));
    if (o.sub) box.appendChild(reveal(el('p', 'sub', fill(o.sub)), 2));
    rw.appendChild(box);
  }
  function ctaButton(cta, big) {
    var a = el('a', 'btn btn-lime' + (big === false ? '' : ' btn-lg'), fill(cta.text)); setLink(a, cta.link);
    var ar = svgIcon('M5 12h14M13 6l6 6-6 6'); ar.setAttribute('class', 'ar'); a.appendChild(ar); return a;
  }
  function priceLine(cta) {
    var d = el('div', 'priceline');
    if (cta.was) d.appendChild(el('s', '', money(cta.was)));
    d.appendChild(el('b', '', money(cta.price))); d.appendChild(el('span', '', 'one-time')); return d;
  }

  /* ---------- section renderers ---------- */
  var R = {};

  R.urgency = function (o) {
    var d = el('div', 'urg' + (o.plain ? ' plain' : '')), inner = el('div', 'rw');
    inner.appendChild(el('span', 'urg-t', fill(o.text)));
    if (!o.plain) {
      var c = el('span', 'mini-count'); [['d', 'd'], ['h', 'h'], ['m', 'm'], ['s', 's']].forEach(function (u) { var b = el('b', '', '00'); b.setAttribute('data-u', u[0]); var w = el('span'); w.appendChild(b); w.appendChild(document.createTextNode(u[1])); c.appendChild(w); });
      inner.appendChild(c);
    }
    if (o.coupon) {
      var chip = el('button', 'coupon'); chip.type = 'button'; chip.appendChild(el('small', '', 'Use code')); chip.appendChild(el('b', '', C.coupon.code)); chip.appendChild(el('span', '', C.coupon.label));
      chip.addEventListener('click', function () {
        var small = chip.querySelector('small');
        copyText(C.coupon.code).then(function () { chip.classList.add('copied'); small.textContent = 'Copied'; track('coupon_copy', { page: page }); },
          function () { small.textContent = 'Copy this code'; });
      });
      inner.appendChild(chip);
    }
    d.appendChild(inner); app.appendChild(d);
  };

  R.hero = function (o) {
    var w = secWrap('hero glow dotgrid'); var rw = w.rw;
    if (o.eyebrow) rw.appendChild(reveal(el('p', 'eyebrow', fill(o.eyebrow)), 0));
    rw.appendChild(reveal(rich(el('h1', 'h h-xl'), o.h1), 1));
    if (o.sub) rw.appendChild(reveal(el('p', 'sub', fill(o.sub)), 2));
    if (o.pills) { var pl = el('div', 'pills2'); o.pills.forEach(function (t) { pl.appendChild(el('span', '', fill(t))); }); rw.appendChild(reveal(pl, 2)); }
    if (o.video) {
      var fr = el('button', 'frame vfr'); fr.type = 'button'; fr.style.backgroundImage = 'url(' + thumb(o.poster || 'video') + ')'; fr.setAttribute('aria-label', 'Play the video');
      fr.appendChild(el('span', 'cap', 'Watch the video')); var pb = el('span', 'play'); pb.appendChild(svgIcon('M7 4.5v15l13-7.5z')); pb.firstChild.setAttribute('fill', 'currentColor'); fr.appendChild(pb);
      fr.addEventListener('click', function () { var v = el('video'); v.src = C.videoSrc; v.controls = true; v.autoplay = true; v.playsInline = true; var box = el('div', 'frame vfr playing'); box.appendChild(v); fr.replaceWith(box); track('video_play', { page: page }); });
      rw.appendChild(reveal(fr, 3));
    }
    if (o.cta) {
      var row = el('div', 'cta-col'); if (o.cta.price) row.appendChild(priceLine(o.cta));
      var b = ctaButton(o.cta); row.appendChild(b); if (!firstCta) firstCta = o.cta;
      if (o.nothanks && C.flow[page]) { var nt = el('a', 'nothanks', 'No thanks, I will continue without this'); nt.href = C.flow[page]; nt.setAttribute('data-link', 'nothanks'); row.appendChild(nt); }
      rw.appendChild(reveal(row, 3));
    }
    if (o.note) rw.appendChild(reveal(el('p', 'fine', fill(o.note)), 3));
    if (o.badges) {
      var bd = el('div', 'badges'); ['macOS', 'Windows', 'Chrome OS'].forEach(function (t) { var s = el('span'); s.appendChild(el('small', '', 'Compatible with')); s.appendChild(el('b', '', t)); bd.appendChild(s); });
      rw.appendChild(reveal(bd, 3)); rw.appendChild(el('p', 'fine', 'No download or installation required'));
    }
    if (o.stats) {
      var sr = el('div', 'stat-row'); o.stats.forEach(function (s) { var d = el('div', 'stat'), b2 = el('b', '', '0' + s.suf); d.appendChild(b2); d.appendChild(el('span', '', s.l)); sr.appendChild(d); whenVisible(d, function () { countUp(b2, s.n, s.suf); }); });
      rw.appendChild(reveal(sr, 3));
    }
  };

  R.steps = function (o) {
    var w = secWrap(); head(w.rw, o); var box = el('div', 'steps');
    o.items.forEach(function (it, i) { var r = el('div', 'stp'), n = el('div', 'n', String(i + 1)); n.setAttribute('aria-hidden', 'true'); var d = el('div'); d.appendChild(el('h3', '', fill(it.h))); d.appendChild(el('p', '', fill(it.p))); r.appendChild(n); r.appendChild(d); box.appendChild(reveal(r, i)); });
    w.rw.appendChild(box);
  };

  R.bento = function (o) {
    var w = secWrap('alt'); head(w.rw, o); var g = el('div', 'bento');
    o.items.forEach(function (it, i) {
      var b = el('div', 'bx span' + (it.span || 2)); b.style.setProperty('--c', it.c || 'var(--cyan)');
      if (it.icon) { var d = el('div', 'dot'); d.appendChild(svgIcon(ICONS[it.icon] || ICONS.star)); b.appendChild(d); }
      b.appendChild(el('h3', '', fill(it.h))); b.appendChild(el('p', '', fill(it.p))); g.appendChild(reveal(b, i));
    });
    w.rw.appendChild(g);
  };

  var STUDIOS = [['video', 'Video', '#22d3ee', 'Video Studio', 'Text, image or clip in. Finished video out.'], ['image', 'Image', '#a855f7', 'Image Studio', 'Posters, product shots and ads from one prompt.'], ['avatar', 'Avatar', '#34d399', 'Avatar Studio', 'Talking presenters that sound like you.'], ['cinema', 'Cinema', '#ec4899', 'Cinema Studio', 'Real camera, lens and movement controls.'], ['audio', 'Audio', '#facc15', 'Audio Studio', 'Music, voiceovers and sound effects.'], ['brand', 'Brand', '#6366f1', 'Brand Studio', 'Paste a URL, get on-brand campaigns.'], ['edit', 'Edit', '#d9ff00', 'Edit Studio', 'Remove, reframe and restyle in one click.']];
  R.rail = function (o) {
    var w = secWrap(); head(w.rw, o); var rail = el('div', 'rail'); rail.tabIndex = 0;
    STUDIOS.forEach(function (s) { var c = el('article', 'card'), im = el('div', 'im'), em = el('em', '', s[1]); im.style.backgroundImage = 'url(' + thumb(s[0]) + ')'; em.style.setProperty('--c', s[2]); im.appendChild(em); var tx = el('div', 'tx'); tx.appendChild(el('h3', '', s[3])); tx.appendChild(el('p', '', s[4])); c.appendChild(im); c.appendChild(tx); rail.appendChild(c); });
    w.rw.appendChild(reveal(rail, 1));
  };

  /* scripted demo player (same engine idea as the partners page) */
  var DEMO = { prompt: "Create a launch campaign for Bella's Coffee: a cinematic promo, a poster and a matching landing page.", steps: ['Reading your brief', 'Writing the script', 'Generating the promo video', 'Designing the poster'], reply: 'Your campaign is ready: a 15-second promo and a matching poster.', badge: 'Video Studio', img: 'video', label: 'Promo video',
    fu: { prompt: 'Feature the breakfast special and make it warmer.', steps: ['Updating the script', 'Re-grading the video', 'Updating the poster'], reply: 'Done. Warmer grade, breakfast special featured.', badge: 'Image Studio', img: 'image', label: 'Updated poster' } };
  R.demo = function (o) {
    var w = secWrap('alt glow'); head(w.rw, o);
    var win = el('div', 'win'), bar = el('div', 'bar'); ['i', 'i', 'i'].forEach(function () { bar.appendChild(el('i')); }); bar.appendChild(el('span', '', C.brand)); win.appendChild(bar);
    var body = el('div', 'body'); win.appendChild(body);
    var comp = el('div', 'compose'), typed = el('span', 't', 'What should we make?'), send = el('span', 'send', '↑'); comp.appendChild(typed); comp.appendChild(send); win.appendChild(comp);
    w.rw.appendChild(reveal(win, 1)); win.style.maxWidth = '880px'; win.style.margin = '44px auto 0';
    var run = 0;
    function play() {
      var id = ++run; body.textContent = ''; typed.textContent = '';
      function ok() { if (id !== run) throw 0; }
      function push(n) { body.appendChild(n); requestAnimationFrame(function () { n.classList.add('in'); }); return n; }
      function type(txt) { return new Promise(function (res, rej) { if (reduce) { typed.textContent = txt; return res(); } var t0 = performance.now(), n = -1; (function f(now) { if (id !== run) return rej(0); var k = Math.min(txt.length, Math.floor((now - t0) * 0.05)); if (k !== n) { n = k; typed.textContent = txt.slice(0, k); } if (k < txt.length) requestAnimationFrame(f); else setTimeout(res, 260); })(t0); }); }
      function turn(s) {
        return type(s.prompt).then(function () { ok(); send.classList.add('go'); return wait(260); }).then(function () {
          ok(); send.classList.remove('go'); typed.textContent = ''; push(el('div', 'msg u', s.prompt));
          var a = el('div', 'msg a'); a.appendChild(el('span', 'badge', s.badge)); var ul = el('ul'); a.appendChild(ul); push(a); var p = Promise.resolve();
          s.steps.forEach(function (st) { p = p.then(function () { ok(); ul.appendChild(el('li', '', st)); return wait(reduce ? 0 : 600); }); });
          return p.then(function () { ok(); var rp = el('div', '', s.reply); rp.style.marginTop = '8px'; a.appendChild(rp); var r = el('div', 'res'); r.style.backgroundImage = 'url(' + thumb(s.img) + ')'; r.setAttribute('data-label', s.label); push(r); return wait(reduce ? 0 : 1600); });
        });
      }
      return turn(DEMO).then(function () { ok(); return turn(DEMO.fu); })['catch'](function (e) { if (e !== 0 && window.console) console.warn(e); });
    }
    var on = false, gen = 0;   // each visibility session gets its own generation, so an old loop can never resume
    function loop(g) { if (!on || g !== gen) return; play().then(function () { return wait(3000); }).then(function () { if (on && g === gen) loop(g); }); }
    if (hasIO) new IntersectionObserver(function (es) { if (es[0].isIntersecting && !on) { on = true; loop(++gen); } else if (!es[0].isIntersecting) { on = false; gen++; run++; } }, { threshold: 0.3 }).observe(win); else { on = true; loop(++gen); }
  };

  R.compare = function (o) {
    var w = secWrap(); head(w.rw, o); var t = el('div', 'cmp'), h = el('div', 'cmp-r cmp-h'); h.appendChild(el('span', '', '')); o.cols.forEach(function (c, i) { h.appendChild(el('span', i ? 'hi' : '', c)); }); t.appendChild(h);
    o.rows.forEach(function (r) { var d = el('div', 'cmp-r'); r.forEach(function (c, i) { var s = el('span', i === 2 ? 'hi' : '', fill(c)); if (i) s.setAttribute('data-l', o.cols[i - 1]); d.appendChild(s); }); t.appendChild(d); });
    w.rw.appendChild(reveal(t, 1));
  };

  R.receipt = function (o) {
    var w = secWrap('alt'); head(w.rw, o); var r = el('div', 'receipt');
    o.lines.forEach(function (l) { var d = el('div', 'rl'); d.appendChild(el('span', '', fill(l[0]))); d.appendChild(el('b', '', fill(l[1]))); r.appendChild(d); });
    var t = el('div', 'rl tot'); t.appendChild(el('span', '', fill(o.total[0]))); t.appendChild(el('b', '', fill(o.total[1]))); r.appendChild(t);
    if (o.foot) r.appendChild(el('p', 'rf', fill(o.foot))); w.rw.appendChild(reveal(r, 1));
  };

  R.quotes = function (o) {
    var w = secWrap('alt'); head(w.rw, o); var g = el('div', 'bento');
    o.items.forEach(function (q, i) { var b = el('div', 'bx span2'); b.style.setProperty('--c', ['var(--lime)', 'var(--cyan)', 'var(--purple)'][i % 3]); b.appendChild(el('p', 'qt', '“' + q.q + '”')); var m = el('p', 'qn'); m.appendChild(el('b', '', q.n)); m.appendChild(document.createTextNode(' · ' + q.r)); b.appendChild(m); g.appendChild(reveal(b, i)); });
    w.rw.appendChild(g);
  };

  R.price = function (o) {
    var w = secWrap('glow'); head(w.rw, o); var c = el('div', 'pricecard');
    var pl = el('div', 'priceline big'); if (o.was) pl.appendChild(el('s', '', money(o.was))); pl.appendChild(el('b', '', money(o.price))); pl.appendChild(el('span', '', 'one-time')); c.appendChild(pl);
    var ul = el('ul'); o.bullets.forEach(function (b) { ul.appendChild(el('li', '', fill(b))); }); c.appendChild(ul);
    var btn = ctaButton(o.cta); c.appendChild(btn); if (!firstCta) firstCta = o.cta;
    if (o.note) c.appendChild(el('p', 'fine', fill(o.note)));
    if (o.alt) { var a = el('a', 'alt-link', fill(o.alt.text)); a.href = o.alt.link; a.setAttribute('data-link', 'split'); c.appendChild(a); }
    if (o.nothanks && C.flow[page]) { var nt = el('a', 'nothanks', 'No thanks, I will continue without this'); nt.href = C.flow[page]; nt.setAttribute('data-link', 'nothanks'); c.appendChild(nt); }
    w.rw.appendChild(reveal(c, 1));
  };

  R.stack = function (o) {
    var w = secWrap('alt'); head(w.rw, o); var s = el('div', 'stack');
    C.products.forEach(function (p) { var r = el('div', 'sr'); r.appendChild(el('i', 'ck', '✓')); r.appendChild(el('span', '', p.name)); r.appendChild(el('em', 'wc', 'Worth $' + p.worth)); s.appendChild(r); });
    (o.extras || []).forEach(function (x) { var r = el('div', 'sr'); r.appendChild(el('i', 'ck', '✓')); r.appendChild(el('span', '', x[0])); s.appendChild(r); });
    var t = el('div', 'sr tot'); t.appendChild(el('span', '', 'Total value')); t.appendChild(el('b', '', '$' + worth)); s.appendChild(t);
    var u = el('div', 'sr tot hi'); u.appendChild(el('span', '', 'Your bundle price')); u.appendChild(el('b', '', '$' + C.prices.bundle + ' (save $' + T.save + ')')); s.appendChild(u);
    w.rw.appendChild(reveal(s, 1));
  };

  R.chapters = function (o) {
    var w = secWrap(); head(w.rw, o); var g = el('div', 'chaps');
    o.items.forEach(function (c, i) { var b = el('div', 'chap'); b.appendChild(el('b', '', c[0])); b.appendChild(el('span', '', c[1])); g.appendChild(reveal(b, i)); });
    w.rw.appendChild(g);
  };

  R.pay = function (o) {
    var w = secWrap('glow'); head(w.rw, { title: o.title, sub: o.sub }); var c = el('div', 'pricecard pay');
    c.appendChild(el('p', 'tot3', 'Total over ' + T.payments + ' payments: $' + T.paytotal));
    var big = el('div', 'bigpay'); big.appendChild(el('b', '', '$' + T.payment)); big.appendChild(el('span', '', '× ' + T.payments)); c.appendChild(big);
    c.appendChild(el('p', 'fine', 'Just ' + T.payments + ' payments. Not a subscription. Full bundle access.'));
    var tr = el('div', 'track3'); for (var i = 1; i <= T.payments; i++) { var s = el('div', i === 1 ? 'on' : ''); s.appendChild(el('i', '', String(i))); s.appendChild(el('b', '', '$' + T.payment)); s.appendChild(el('span', '', i === 1 ? 'Today' : 'Payment ' + i)); tr.appendChild(s); }
    c.appendChild(tr);
    var b = ctaButton({ text: 'Get the SmartVideo AI bundle', link: 'buyBundleSplit' }); c.appendChild(b); if (!firstCta) firstCta = { text: 'Get the SmartVideo AI bundle', link: 'buyBundleSplit' };
    c.appendChild(el('p', 'fine', T.payments + ' payments totaling $' + T.paytotal + '. No recurring subscription.'));
    w.rw.appendChild(reveal(c, 1));
  };

  R.guarantee = function () {
    var w = secWrap(); var g = el('div', 'guar'); var seal = el('div', 'seal'); seal.appendChild(el('b', '', String(C.guaranteeDays))); seal.appendChild(el('span', '', 'days')); g.appendChild(seal);
    var d = el('div'); d.appendChild(el('h3', '', C.guaranteeDays + '-day money-back guarantee')); d.appendChild(el('p', '', 'Try it risk-free. If it is not right for you, ask for a refund within ' + C.guaranteeDays + ' days. Placeholder wording: replace with your exact terms.')); g.appendChild(d);
    w.rw.appendChild(reveal(g, 0));
  };

  R.faq = function (o) {
    var w = secWrap('alt'); head(w.rw, o); var f = el('div', 'faq'); f.style.margin = '44px auto 0'; f.style.maxWidth = '860px';
    o.items.forEach(function (q, i) { var d = el('details'); if (i === 0) d.open = true; var s = el('summary', '', fill(q.q)); s.appendChild(el('i', '', '+')); d.appendChild(s); d.appendChild(el('p', '', fill(q.a))); f.appendChild(d); });
    w.rw.appendChild(reveal(f, 1));
  };

  R.final = function (o) {
    var w = secWrap('final'); var p = el('div', 'panel'); p.appendChild(rich(el('h2', 'h h-xl'), o.title)); var row = el('div', 'cta-row'); row.appendChild(ctaButton(o.cta)); p.appendChild(row); w.rw.appendChild(reveal(p, 0));
  };

  P.sections.forEach(function (s) { if (R[s.t]) R[s.t](s); });

  /* ---------- header + footer ---------- */
  var hdr = el('header', 'hdr'), hin = el('div', 'rw'), logo = el('a', 'logo'); logo.href = '/';
  var mark = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); mark.setAttribute('viewBox', '0 0 40 40'); mark.innerHTML = '<rect x="2" y="2" width="36" height="36" rx="12" fill="#d9ff00"/><path d="M15 11.5v17l14-8.5z" fill="#000"/>';
  logo.appendChild(mark); logo.appendChild(document.createTextNode('SmartVideo ')); logo.appendChild(el('small', '', 'AI')); hin.appendChild(logo);
  if (firstCta && page === 'fe') { var hb = ctaButton({ text: 'Get instant access', link: firstCta.link }, false); hb.className = 'btn btn-line'; hin.appendChild(hb); }
  hdr.appendChild(hin); app.insertBefore(hdr, app.firstChild);
  var urg = $('.urg'); if (urg) app.insertBefore(urg, app.firstChild);

  var foot = el('footer', 'foot'), fin = el('div', 'rw'), top = el('div', 'top'), l2 = el('a', 'logo'); l2.href = '/'; l2.appendChild(document.createTextNode('SmartVideo ')); l2.appendChild(el('small', '', 'AI')); top.appendChild(l2);
  var nav = el('nav'); [['Support', 'support'], ['Privacy', 'privacy'], ['Refunds', 'refund'], ['Terms', 'terms'], ['Disclaimer', 'disclaimer']].forEach(function (x) { var a = el('a', '', x[0]); setLink(a, x[1]); nav.appendChild(a); }); top.appendChild(nav); fin.appendChild(top);
  fin.appendChild(el('p', 'legal', 'Placeholder disclaimer. Replace with your earnings and results disclaimer. Prices, claims and terms on this page are examples until confirmed.' + (C.draft ? ' Draft layout, placeholder content.' : '')));
  foot.appendChild(fin); app.appendChild(foot);

  /* ---------- countdown ---------- */
  var cells = $$('.mini-count b'), target = new Date(C.closes);
  function tick() {
    var s = Math.floor(Math.max(0, target - Date.now()) / 1000), v = { d: Math.floor(s / 86400), h: Math.floor(s % 86400 / 3600), m: Math.floor(s % 3600 / 60), s: s % 60 };
    cells.forEach(function (b) { b.textContent = pad(v[b.getAttribute('data-u')]); });
  }
  if (cells.length) { tick(); setInterval(tick, 1000); }

  /* ---------- sticky CTA ---------- */
  if (firstCta && page !== 'checkout') {
    var st = el('div', 'sticky'); st.appendChild(el('span', '', fill(firstCta.text))); var sb = ctaButton({ text: 'Continue', link: firstCta.link }, false); st.appendChild(sb); document.body.appendChild(st);
    var heroEl = $('.hero'), finalEl = $('.final');
    function chk() { var past = window.scrollY > (heroEl ? heroEl.offsetHeight * 0.8 : 600), atEnd = finalEl && finalEl.getBoundingClientRect().top < window.innerHeight * 0.7; st.classList.toggle('on', past && !atEnd); }
    window.addEventListener('scroll', chk, { passive: true }); chk();
  }
  track('page_view_launch', { page: page });
})();
