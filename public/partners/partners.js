/* SmartVideo AI: Partners page behaviour.
   Vanilla JS, no dependencies. Edit CONFIG below; everything else reads from it.
   All numbers, dates and links here are PLACEHOLDERS. */
(function () {
  'use strict';

  /* =================== CONFIG: edit links, dates and offer details here =================== */
  var CONFIG = {
    links: {
      affiliate: '#',            // affiliate signup / network link
      doc: '#',                  // partner (JV) document
      swipes: '#',               // email swipes
      creatives: '#',            // banners and ad creatives
      samples: '#',              // demo clips folder
      bonuses: '#',              // bonus pages
      resources: '#',            // promo resources hub
      support: '/support',
      privacy: '/privacy',
      refund: '/refund',
      terms: '/terms',
      disclaimer: '/disclaimer'
    },
    cartOpens: '2027-01-19T11:00:00-05:00',
    schedule: [
      { title: 'Pre-launch opens', start: '2027-01-12T11:00:00-05:00', end: '2027-01-19T11:00:00-05:00', label: 'Jan 12, 2027', time: '11:00 AM ET' },
      { title: 'Cart opens',       start: '2027-01-19T11:00:00-05:00', end: '2027-01-19T12:00:00-05:00', label: 'Jan 19, 2027', time: '11:00 AM ET' },
      { title: 'Closing sprint',   start: '2027-01-23T12:01:00-05:00', end: '2027-01-26T23:59:00-05:00', label: 'Jan 23, 2027', time: '12:01 PM ET' },
      { title: 'Cart closes',      start: '2027-01-26T23:59:00-05:00', end: '2027-01-27T01:00:00-05:00', label: 'Jan 26, 2027', time: '11:59 PM ET' }
    ],
    commission: 0.5,
    funnel: [
      { tag: 'Front-end', name: 'SmartVideo AI', price: 47, bullets: ['All creative studios', 'Starter credits', 'Commercial license'] },
      { tag: 'Upgrade 1', name: 'Pro Unlimited', price: 67, bullets: ['2x credits', 'Pro workflows', 'Larger storage'] },
      { tag: 'Upgrade 2', name: 'Agency', price: 67, bullets: ['Unlimited clients', 'Brand kit per client', 'White-label pages'] },
      { tag: 'Upgrade 3', name: 'Teams', price: 47, bullets: ['25 team seats', 'Shared brand kits', 'Roles & credit limits'], lead: false }
    ],
    kit: [
      { key: 'doc', title: 'Partner doc', text: 'Everything in one place: rates, dates, rules and FAQs.', icon: 'M6 2h9l5 5v15H6zM14 2v6h6' },
      { key: 'swipes', title: 'Email swipes', text: 'Subject lines and full emails for pre-launch, launch day and the closing sprint.', icon: 'M3 6h18v12H3zM3 7l9 6 9-6' },
      { key: 'creatives', title: 'Banners & creatives', text: 'Ready-made images and ad creatives in the sizes you need.', icon: 'M3 4h18v16H3zM3 15l5-5 5 5 3-3 5 5' },
      { key: 'samples', title: 'Demo clips', text: 'Short, real outputs you can drop into posts, stories and emails.', icon: 'M4 5h16v14H4zM10 9v6l5-3z' },
      { key: 'bonuses', title: 'Bonus pages', text: 'Free bonus apps that make your link worth clicking.', icon: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7M12 7c-3 0-4-4-1.5-4S12 7 12 7zm0 0c3 0 4-4 1.5-4S12 7 12 7z' },
      { key: 'resources', title: 'Promo resources', text: 'Logos, brand colors, product shots and press copy.', icon: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z' }
    ],
    leaderboard: [
      { who: 'Partner 01', sales: 214 }, { who: 'Partner 02', sales: 187 }, { who: 'Partner 03', sales: 163 },
      { who: 'Partner 04', sales: 129 }, { who: 'Partner 05', sales: 96 }, { who: 'Partner 06', sales: 71 }, { who: 'Partner 07', sales: 48 }
    ],
    rotator: ['a finished video', 'a promo poster', 'a voiceover', 'a talking avatar', 'a full campaign'],
    ribbon: ['Launching soon', '$10,000 in prizes', '50% across the funnel', '7-day warm-up done for you', 'Free to join'],
    showcase: [
      { img: 'video', tag: 'Video', title: 'Video Studio', text: 'Text, image or clip in. Finished video out.' },
      { img: 'image', tag: 'Image', title: 'Image Studio', text: 'Posters, product shots and ads from one prompt.' },
      { img: 'avatar', tag: 'Avatar', title: 'Avatar Studio', text: 'Talking presenters that sound like you.' },
      { img: 'cinema', tag: 'Cinema', title: 'Cinema Studio', text: 'Real camera, lens and movement controls.' },
      { img: 'audio', tag: 'Audio', title: 'Audio Studio', text: 'Music, voiceovers and sound effects.' },
      { img: 'brand', tag: 'Brand', title: 'Brand Studio', text: 'Paste a URL, get on-brand campaigns.' },
      { img: 'edit', tag: 'Edit', title: 'Edit Studio', text: 'Remove, reframe and restyle in one click.' }
    ],
    eco: [
      ['Video', 'Creates'], ['Image', 'Creates'], ['Avatar', 'Creates'], ['Audio', 'Creates'], ['Cinema', 'Creates'],
      ['Lip Sync', 'Creates'], ['Edit', 'Finishes'], ['Upscale', 'Finishes'], ['Brand', 'Keeps on-brand'], ['Storyboard', 'Plans']
    ],
    workflows: [
      { id: 'campaign', name: 'Launch a campaign', blurb: 'Promo video, poster and page from one brief.',
        prompt: "Create a launch campaign for Bella's Coffee: a cinematic promo, a poster and a matching landing page.",
        steps: ['Reading your brief', 'Writing the script', 'Generating the promo video', 'Designing the poster'],
        reply: 'Your campaign is ready: a 15-second promo and a matching poster.', badge: 'Video Studio', img: 'video', label: 'Promo video',
        fu: { prompt: 'Feature the breakfast special and make it warmer.', steps: ['Updating the script', 'Re-grading the video', 'Updating the poster'], reply: 'Done. Warmer grade, breakfast special featured.', badge: 'Image Studio', img: 'image', label: 'Updated poster' } },
      { id: 'avatar', name: 'Talking spokesperson', blurb: 'An avatar presents your offer in your voice.',
        prompt: 'Make a 30-second spokesperson video explaining my new coaching offer, friendly tone.',
        steps: ['Writing the script', 'Cloning the voice', 'Animating the avatar', 'Syncing the lips'],
        reply: 'Your spokesperson video is ready.', badge: 'Avatar Studio', img: 'avatar', label: 'Avatar video',
        fu: { prompt: 'Add captions and a closing call to action.', steps: ['Adding captions', 'Adding the CTA card'], reply: 'Captions and CTA added.', badge: 'Lip Sync Studio', img: 'lipsync', label: 'Final cut' } },
      { id: 'cinema', name: 'Cinematic teaser', blurb: 'A moody product teaser with real camera moves.',
        prompt: 'A cinematic 10-second teaser for my sneaker drop, slow push-in, neon rain.',
        steps: ['Planning the shot', 'Setting lens and camera', 'Generating the teaser', 'Adding sound'],
        reply: 'Teaser rendered with a slow push-in.', badge: 'Cinema Studio', img: 'cinema', label: 'Teaser',
        fu: { prompt: 'Cut a 9:16 version for stories.', steps: ['Reframing to 9:16', 'Re-exporting'], reply: 'Vertical cut ready.', badge: 'Edit Studio', img: 'edit', label: '9:16 cut' } }
    ]
  };
  /* ======================================================================================= */

  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;
  var $ = function (s, c) { return (c || document).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); };
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function thumb(n) { return '/thumbnails/studios/' + n + '.webp'; }
  function money(n) { return '$' + n.toLocaleString('en-US'); }

  /* ---------- analytics hook (pushes to dataLayer only; add your own tag manager) ---------- */
  window.dataLayer = window.dataLayer || [];
  function track(event, params) { var o = { event: event }; for (var k in (params || {})) o[k] = params[k]; window.dataLayer.push(o); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-link]'); if (!a) return;
    var sec = a.closest('section,header,footer');
    track('partner_click', { link_name: a.dataset.link, link_text: (a.textContent || '').trim().slice(0, 40), section: (sec && sec.id) || 'nav' });
  }, true);

  /* ---------- link map ---------- */
  $$('[data-link]').forEach(function (a) {
    var u = CONFIG.links[a.dataset.link]; if (!u) return;
    a.setAttribute('href', u);
    if (/^https?:/.test(u)) { a.target = '_blank'; a.rel = 'noopener'; }
  });

  /* ---------- reveal on scroll ---------- */
  var rio = hasIO && !reduce ? new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); rio.unobserve(e.target); } });
  }, { rootMargin: '0px 0px -8% 0px' }) : null;
  function reveal(n, i) {
    if (!rio) { n.classList.add('in'); return; }
    n.style.transitionDelay = (i % 3) * 80 + 'ms'; rio.observe(n);
  }
  $$('.rv').forEach(reveal);

  /* ---------- count-up ---------- */
  function countUp(node) {
    var to = +node.getAttribute('data-count'), pre = node.getAttribute('data-prefix') || '', suf = node.getAttribute('data-suffix') || '', t0 = null, d = 1400;
    if (reduce) { node.textContent = pre + to.toLocaleString('en-US') + suf; return; }
    function f(ts) { if (!t0) t0 = ts; var k = Math.min(1, (ts - t0) / d), v = Math.round(to * (1 - Math.pow(1 - k, 3))); node.textContent = pre + v.toLocaleString('en-US') + suf; if (k < 1) requestAnimationFrame(f); }
    requestAnimationFrame(f);
  }
  function whenVisible(node, cb, opt) {
    if (!hasIO) { cb(); return; }
    var o = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { o.disconnect(); cb(); } }, opt || { threshold: 0.3 });
    o.observe(node);
  }
  $$('[data-count]').forEach(function (n) { whenVisible(n, function () { countUp(n); }); });

  /* ---------- countdown + schedule ---------- */
  var cells = {}; $$('#count b').forEach(function (b) { cells[b.dataset.u] = b; });
  var target = new Date(CONFIG.cartOpens);
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function tick() {
    var s = Math.floor(Math.max(0, target - Date.now()) / 1000);
    cells.d.textContent = pad(Math.floor(s / 86400)); cells.h.textContent = pad(Math.floor(s % 86400 / 3600));
    cells.m.textContent = pad(Math.floor(s % 3600 / 60)); cells.s.textContent = pad(s % 60);
  }
  tick(); setInterval(tick, 1000);

  var tiles = $('#tiles');
  CONFIG.schedule.forEach(function (it) {
    var t = el('div', 'tile'), st = el('span', 'st'), n = Date.now(), a = new Date(it.start), e = new Date(it.end);
    if (n < a) { st.textContent = 'UPCOMING'; st.classList.add('up'); } else if (n < e) { st.textContent = 'LIVE NOW'; st.classList.add('live'); } else { st.textContent = 'DONE'; }
    t.appendChild(st); t.appendChild(el('h3', '', it.title));
    t.appendChild(el('div', 'd', it.label)); t.appendChild(el('div', 'tm', it.time));
    tiles.appendChild(t);
  });
  var tk = $('#tkTag'); if (tk) { var live = CONFIG.schedule.some(function (s) { var n = Date.now(); return n >= new Date(s.start) && n < new Date(s.end); }); tk.textContent = live ? 'LIVE NOW' : 'LAUNCH'; }

  $('#ics').addEventListener('click', function () {
    function f(d) { return new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''); }
    var out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//SmartVideo AI//Partners//EN'];
    CONFIG.schedule.forEach(function (s, i) {
      out.push('BEGIN:VEVENT', 'UID:smartvideo-partners-' + i + '@smartvid.app', 'DTSTAMP:' + f(new Date()), 'DTSTART:' + f(s.start), 'DTEND:' + f(s.end), 'SUMMARY:SmartVideo AI: ' + s.title, 'END:VEVENT');
    });
    out.push('END:VCALENDAR');
    var a = el('a'); a.href = URL.createObjectURL(new Blob([out.join('\r\n')], { type: 'text/calendar' })); a.download = 'smartvideo-partner-launch.ics';
    document.body.appendChild(a); a.click(); a.remove(); track('add_reminders');
  });

  /* ---------- ribbon + binary strips + word rotator ---------- */
  var rb = $('#ribbon'); for (var rr = 0; rr < 2; rr++) CONFIG.ribbon.forEach(function (t) { rb.appendChild(el('span', '', t)); });
  var bin = $('#bin');
  function bits() { var s = ''; for (var i = 0; i < 90; i++) s += Math.random() > 0.5 ? '1' : '0'; return s; }
  bin.textContent = bits();
  if (!reduce) setInterval(function () { bin.textContent = bits(); }, 1600);

  var rot = $('#rot'), ri = 0, GL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/<>{}';
  function scramble(node, to) {
    if (reduce) { node.textContent = to; return; }
    var t0 = performance.now(), dur = 650;
    (function f(now) {
      var k = Math.min(1, (now - t0) / dur), out = '';
      for (var i = 0; i < to.length; i++) out += (i < to.length * k || to[i] === ' ') ? to[i] : GL[Math.floor(Math.random() * GL.length)];
      node.textContent = out; if (k < 1) requestAnimationFrame(f);
    })(t0);
  }
  var rotTimer;
  function startRot() { if (rotTimer || reduce) return; rotTimer = setInterval(function () { ri = (ri + 1) % CONFIG.rotator.length; scramble(rot, CONFIG.rotator[ri]); }, 3200); }
  function stopRot() { clearInterval(rotTimer); rotTimer = null; }
  if (hasIO) new IntersectionObserver(function (es) { es[0].isIntersecting ? startRot() : stopRot(); }).observe($('#top'));

  /* ---------- scripted chat player (hero + workflows) ---------- */
  function Player(o) {
    var P = this, run = 0;
    P.stop = function () { run++; };
    P.play = function (d) {
      var id = ++run, body = o.body, typed = o.typed, send = o.send;
      body.textContent = ''; typed.textContent = ''; if (o.replay) o.replay.classList.remove('on');
      function ok() { if (id !== run) throw 0; }
      function push(n) { body.appendChild(n); requestAnimationFrame(function () { n.classList.add('in'); }); return n; }
      function type(txt) {
        return new Promise(function (res, rej) {
          if (reduce) { typed.textContent = txt; return res(); }
          var t0 = performance.now(), n = -1, cur = el('i');
          (function f(now) {
            if (id !== run) return rej(0);
            var k = Math.min(txt.length, Math.floor((now - t0) * 0.05));
            if (k !== n) { n = k; typed.textContent = txt.slice(0, k); typed.appendChild(cur); }
            if (k < txt.length) requestAnimationFrame(f); else setTimeout(res, 260);
          })(t0);
        });
      }
      function turn(step) {
        return type(step.prompt).then(function () {
          ok(); send.classList.add('go'); return wait(260);
        }).then(function () {
          ok(); send.classList.remove('go'); typed.textContent = '';
          push(el('div', 'msg u', step.prompt));
          var a = el('div', 'msg a'); a.appendChild(el('span', 'badge', step.badge)); var ul = el('ul'); a.appendChild(ul); push(a);
          var p = Promise.resolve();
          step.steps.forEach(function (s) { p = p.then(function () { ok(); ul.appendChild(el('li', '', s)); return wait(reduce ? 0 : 650); }); });
          return p.then(function () {
            ok(); a.appendChild(el('div', '', step.reply)); a.lastChild.style.marginTop = '8px';
            var r = el('div', 'res'); r.style.backgroundImage = 'url(' + thumb(step.img) + ')'; r.setAttribute('data-label', step.label); push(r);
            return wait(reduce ? 0 : 1800);
          });
        });
      }
      var first = { prompt: d.prompt, steps: d.steps, reply: d.reply, badge: d.badge, img: d.img, label: d.label };
      return turn(first).then(function () { ok(); return turn(d.fu); }).then(function () {
        if (o.replay) o.replay.classList.add('on'); if (o.done) o.done();
      })['catch'](function (e) { if (e !== 0 && window.console) console.warn(e); });
    };
  }

  var wf = CONFIG.workflows;
  var hero = new Player({ body: $('#heroBody'), typed: $('#heroTyped'), send: $('#heroSend') });
  var heroOn = false;
  function heroLoop() { if (!heroOn) return; hero.play(wf[0]).then(function () { return wait(3500); }).then(function () { if (heroOn) heroLoop(); }); }
  if (hasIO) new IntersectionObserver(function (es) {
    if (es[0].isIntersecting && !heroOn) { heroOn = true; heroLoop(); }
    else if (!es[0].isIntersecting) { heroOn = false; hero.stop(); }
  }, { threshold: 0.25 }).observe($('#heroWin'));
  else { heroOn = true; heroLoop(); }

  var list = $('#wfList'), wfPlayer = new Player({ body: $('#wfBody'), typed: $('#wfTyped'), send: $('#wfSend'), replay: $('#wfReplay') }), cur = 0;
  function selectWf(i, auto) {
    cur = i; $$('.wf-btn', list).forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    $('#wfTitle').textContent = wf[i].name; wfPlayer.play(wf[i]); if (!auto) track('workflow_played', { demo_id: wf[i].id });
  }
  wf.forEach(function (w, i) {
    var b = el('button', 'wf-btn'); b.type = 'button'; b.setAttribute('role', 'tab');
    b.appendChild(el('b', '', w.name)); b.appendChild(el('span', '', w.blurb));
    b.addEventListener('click', function () { selectWf(i); }); list.appendChild(b);
  });
  $('#wfReplay').addEventListener('click', function () { selectWf(cur); });
  whenVisible($('#wfWin'), function () { selectWf(0, true); }, { threshold: 0.35 });

  /* ---------- ecosystem orbit ---------- */
  var orbit = $('#orbit'), wires = $('#wires'), chips = [];
  CONFIG.eco.forEach(function (c, i) {
    var a = (i / CONFIG.eco.length) * Math.PI * 2 - Math.PI / 2, x = 50 + Math.cos(a) * 37, y = 50 + Math.sin(a) * 40;
    var ch = el('div', 'chip'); ch.style.left = x + '%'; ch.style.top = y + '%'; ch.style.animationDelay = (-i * 0.6) + 's';
    ch.appendChild(el('i')); var w = el('span'); w.appendChild(document.createTextNode(c[0])); w.appendChild(el('small', '', c[1])); ch.appendChild(w);
    orbit.appendChild(ch); chips.push(ch);
  });
  function drawWires() {
    var r = orbit.getBoundingClientRect(); if (!r.width) return;
    wires.setAttribute('viewBox', '0 0 ' + r.width + ' ' + r.height);
    $$('path', wires).forEach(function (p) { p.remove(); });
    var cx = r.width / 2, cy = r.height / 2;
    chips.forEach(function (c) {
      var x = c.offsetLeft, y = c.offsetTop, mx = (x + cx) / 2 + (cy - y) * 0.18, my = (y + cy) / 2 + (x - cx) * 0.18;
      var p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); p.setAttribute('d', 'M' + x + ' ' + y + ' Q' + mx + ' ' + my + ' ' + cx + ' ' + cy); wires.appendChild(p);
    });
  }
  drawWires(); window.addEventListener('resize', drawWires);

  /* ---------- invite video (click to load) ---------- */
  var frame = $('#inviteFrame');
  frame.addEventListener('click', function () {
    var v = el('video'); v.src = '/landing-videos/a-hero-loop.mp4'; v.controls = true; v.autoplay = true; v.playsInline = true; v.setAttribute('aria-label', 'Partner invite video');
    var box = el('div', 'frame'); box.appendChild(v); frame.replaceWith(box); track('demo_play', { demo_id: 'invite' });
  });

  /* ---------- showcase rail ---------- */
  var rail = $('#rail');
  CONFIG.showcase.forEach(function (s) {
    var c = el('article', 'card'), im = el('div', 'im'); im.style.backgroundImage = 'url(' + thumb(s.img) + ')'; im.appendChild(el('em', '', s.tag));
    var tx = el('div', 'tx'); tx.appendChild(el('h3', '', s.title)); tx.appendChild(el('p', '', s.text)); c.appendChild(im); c.appendChild(tx); rail.appendChild(c);
  });
  function slide(d) { rail.scrollBy({ left: d * Math.min(rail.clientWidth * 0.8, 400), behavior: reduce ? 'auto' : 'smooth' }); }
  $('#prev').addEventListener('click', function () { slide(-1); }); $('#next').addEventListener('click', function () { slide(1); });

  /* ---------- funnel, toolkit, leaderboard ---------- */
  var fc = $('#funnelCards');
  CONFIG.funnel.forEach(function (f, i) {
    var c = el('div', 'fcard rv' + (i === 0 ? ' lead-c' : '')); c.appendChild(el('div', 'tag', f.tag)); c.appendChild(el('h3', '', f.name)); c.appendChild(el('div', 'px', money(f.price)));
    var ul = el('ul'); f.bullets.forEach(function (b) { ul.appendChild(el('li', '', b)); }); c.appendChild(ul);
    var e = el('div', 'earn'); e.appendChild(document.createTextNode('You earn ')); e.appendChild(el('b', '', '$' + (f.price * CONFIG.commission).toFixed(2))); e.appendChild(document.createTextNode(' per sale')); c.appendChild(e);
    fc.appendChild(c); reveal(c, i);
  });
  var kit = $('#kit');
  CONFIG.kit.forEach(function (k, ki) {
    var a = el('a', 'rv'); a.setAttribute('data-link', k.key); a.href = CONFIG.links[k.key] || '#';
    var ic = el('div', 'ic'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('fill', 'none'); svg.setAttribute('stroke', 'currentColor'); svg.setAttribute('stroke-width', '2'); p.setAttribute('d', k.icon); svg.appendChild(p); ic.appendChild(svg);
    a.appendChild(ic); a.appendChild(el('h3', '', k.title)); a.appendChild(el('p', '', k.text)); a.appendChild(el('span', 'go', 'Open →')); kit.appendChild(a); reveal(a, ki);
    if (/^https?:/.test(a.href) && CONFIG.links[k.key]) { a.target = '_blank'; a.rel = 'noopener'; }
  });
  var board = $('#board'), max = Math.max.apply(null, CONFIG.leaderboard.map(function (r) { return r.sales; }));
  CONFIG.leaderboard.forEach(function (r, i) {
    var row = el('div', 'lb'), mid = el('div'), who = el('div', 'who'), bar = el('div', 'bar'), fill = el('i');
    row.appendChild(el('span', 'n', pad(i + 1))); who.appendChild(el('span', '', r.who)); mid.appendChild(who); bar.appendChild(fill); mid.appendChild(bar); row.appendChild(mid);
    row.appendChild(el('span', 'p', r.sales + ' sales')); fill.dataset.w = Math.round(r.sales / max * 100); board.appendChild(row);
  });
  whenVisible(board, function () { $$('.bar i', board).forEach(function (f, i) { setTimeout(function () { f.style.width = f.dataset.w + '%'; }, reduce ? 0 : i * 90); }); }, { threshold: 0.25 });

  /* ---------- sticky chip ---------- */
  var sticky = $('#sticky'), dismissed = false, heroEl = $('#top'), finalEl = $('#join');
  $('#stickyX').addEventListener('click', function () { dismissed = true; sticky.classList.remove('on'); });
  function stickyCheck() {
    var past = window.scrollY > heroEl.offsetHeight * 0.9, rect = finalEl.getBoundingClientRect(), atEnd = rect.top < window.innerHeight * 0.6;
    sticky.classList.toggle('on', past && !atEnd && !dismissed);
  }
  window.addEventListener('scroll', stickyCheck, { passive: true }); stickyCheck();

  /* ---------- section view tracking ---------- */
  if (hasIO) {
    var seen = {}, so = new IntersectionObserver(function (es) { es.forEach(function (e) { var id = e.target.id; if (e.isIntersecting && !seen[id]) { seen[id] = 1; track('section_view', { section: id }); } }); }, { threshold: 0.35 });
    $$('main section[id]').forEach(function (s) { so.observe(s); });
  }
})();
