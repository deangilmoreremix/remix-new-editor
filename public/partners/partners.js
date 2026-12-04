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
    cartOpens: '2026-12-19T11:00:00-05:00',
    schedule: [
      { title: 'Pre-launch opens', start: '2026-12-16T11:00:00-05:00', end: '2026-12-19T11:00:00-05:00', label: 'Wed, Dec 16 \u00b7 11:00 AM ET', text: 'Share your link. Signups get free bonus credits and the 3-day warm-up begins.' },
      { title: 'Cart opens',       start: '2026-12-19T11:00:00-05:00', end: '2026-12-19T12:00:00-05:00', label: 'Sat, Dec 19 \u00b7 11:00 AM ET', text: 'Doors open. Mail your list, post your link and watch the leaderboard.' },
      { title: 'Closing contest',  start: '2026-12-22T12:00:00-05:00', end: '2026-12-23T23:59:00-05:00', label: 'Tue, Dec 22 \u00b7 12:00 PM ET', text: 'Final 36 hours. The closing contest opens and last-chance emails go out.' },
      { title: 'Cart closes',      start: '2026-12-23T23:59:00-05:00', end: '2026-12-24T01:00:00-05:00', label: 'Wed, Dec 23 \u00b7 11:59 PM ET', text: 'The launch offer ends. Final standings are locked.' }
    ],
    commission: 0.5,
    terms: {
      payoutShort: 'Paid after the refund window',
      payoutTitle: 'Clear payouts',
      payoutText: "Paid on the network's schedule once the refund window closes.",
      cookieFaq: 'Placeholder: 90 days. The partner who sends the click gets the sale.',
      payoutFaq: 'Placeholder: paid by the affiliate network after the 30-day refund window closes.',
      items: [
        { color: 'var(--lime)', title: 'Commission', text: '50% on the front-end and every upgrade. On recurring offers: 50% of the first payment, 30% of recurring payments. (Placeholder)' },
        { color: 'var(--cyan)', title: 'Cookie', text: '90 days. The partner who sends the click gets the sale. (Placeholder)' },
        { color: 'var(--purple)', title: 'Payouts', text: 'Paid by the affiliate network after the 30-day refund window closes. (Placeholder)' },
        { color: 'var(--pink)', title: 'Refunds', text: 'Commissions on refunded or charged-back sales are reversed.' },
        { color: 'var(--emerald)', title: 'Contest results', text: 'Judged on qualified sales at the end of each contest window. Ties split the prize. No minimums.' },
        { color: 'var(--yellow)', title: 'Partner training', text: 'Live walkthrough, assets tour and Q&A: Tue Dec 15, 1:00 PM ET. Replay posted. (Placeholder)' }
      ],
      rules: [
        'Disclose that you earn a commission.',
        'Never promise income or show results you cannot back up.',
        'No spam, and no trademark bidding on SmartVideo AI terms.',
        'Use the approved claims and banners in your kit.',
        'Review logins are personal: never share or post them.'
      ]
    },
    tiers: [
      { title: 'Pre-launch leads', color: 'var(--cyan)', note: 'Most qualified leads during the 3-day pre-launch.', rows: [['1st', 500], ['2nd', 300], ['3rd', 200]] },
      { title: 'Main contest', color: 'var(--lime)', note: 'Most qualified sales across the 5-day cart.', rows: [['1st', 1300], ['2nd', 900], ['3rd', 600], ['4th', 400], ['5th', 300]] },
      { title: 'Speed milestones', color: 'var(--purple)', note: 'First partner to hit each number of sales.', rows: [['First to 25 sales', 150], ['First to 50 sales', 250], ['First to 100 sales', 600]] },
      { title: 'Team contest', color: 'var(--emerald)', note: 'Partner up. Combined sales of two partners count.', rows: [['1st team', 700], ['2nd team', 300]] },
      { title: 'Bonus-page contest', color: 'var(--pink)', note: 'Bundle your own extras with SmartVideo AI.', rows: [['Best bonus page', 300], ['Best bonus package', 200]] },
      { title: 'Closing contest', color: 'var(--yellow)', note: 'Most qualified sales in the final 36 hours.', rows: [['1st', 1500], ['2nd', 1000], ['3rd', 500]] }
    ],
    prizePool: 10000,
    pricing: [
      { dayOffset: 0, window: '11:00 AM to 11:00 PM', price: '$37', code: 'EARLY10', note: 'Early-bird price' },
      { dayOffset: 1, window: 'All day', price: '$42', code: 'DAY2', note: 'Price steps up' },
      { dayOffset: 2, window: 'All day', price: '$47', code: '', note: 'Regular launch price' },
      { dayOffset: 3, window: 'Final 36 hours', price: '$47', code: 'LASTCALL', note: '$5 off, last chance' }
    ],
    swipes: [
      { phase: 'Pre-launch', count: 3, when: 'pre', angle: 'Free bonus credits, what the studio makes and why it matters now.', color: 'var(--cyan)' },
      { phase: 'Launch day', count: 2, when: 'open', angle: 'The doors are open, early-bird price and the launch bonus.', color: 'var(--lime)' },
      { phase: 'Mid-cart', count: 2, when: 'mid', angle: 'Proof, workflow demos and the objections people raise.', color: 'var(--purple)' },
      { phase: 'Upgrades', count: 2, when: 'mid', angle: 'Stories for Pro Unlimited, Agency and Teams.', color: 'var(--emerald)' },
      { phase: 'FAQ', count: 1, when: 'mid', angle: 'The top questions answered in one email.', color: 'var(--yellow)' },
      { phase: 'Closing', count: 4, when: 'close', angle: 'Four last-call emails, each with a different angle: the deadline, the FAQ, regret and the final call.', color: 'var(--pink)' }
    ],
    calc: { customers: 120, aov: 72 },
    funnel: [
      { tag: 'Front-end', name: 'SmartVideo AI', price: 47, bullets: ['All creative studios', 'Starter credits', 'Commercial license'] },
      { tag: 'Upgrade 1', name: 'Pro Unlimited', price: 67, bullets: ['2x credits', 'Pro workflows', 'Larger storage'] },
      { tag: 'Upgrade 2', name: 'Max Integrations', price: 67, bullets: ['Connect your apps', 'Automation platforms', 'Chat and alert delivery'] },
      { tag: 'Upgrade 3', name: 'Agency', price: 67, bullets: ['Unlimited clients', 'Brand kit per client', 'White-label pages'] },
      { tag: 'Upgrade 4', name: 'Teams', price: 47, bullets: ['25 team seats', 'Shared brand kits', 'Roles & credit limits'] }
    ],
    kit: [
      { key: 'doc', cls: 'span3', color: 'var(--lime)', title: 'Partner doc', text: 'Rates, dates, rules and answers to the questions partners ask most, all in one place.', icon: 'M6 2h9l5 5v15H6zM14 2v6h6' },
      { key: 'swipes', cls: 'span3', color: 'var(--cyan)', title: 'Email swipes', text: 'Subject lines and complete emails for pre-launch, launch day and the closing sprint.', icon: 'M3 6h18v12H3zM3 7l9 6 9-6' },
      { key: 'creatives', cls: 'span2', color: 'var(--purple)', title: 'Banners', text: 'Ads and images in every size.', icon: 'M3 4h18v16H3zM3 15l5-5 5 5 3-3 5 5' },
      { key: 'samples', cls: 'span2', color: 'var(--emerald)', title: 'Demo clips', text: 'Short real outputs for posts and stories.', icon: 'M4 5h16v14H4zM10 9v6l5-3z' },
      { key: 'bonuses', cls: 'span2', color: 'var(--pink)', title: 'Bonus pages', text: 'Free bonuses that make your link worth clicking.', icon: 'M20 12v9H4v-9M2 7h20v5H2zM12 21V7' },
      { key: 'resources', cls: 'span6', color: 'var(--yellow)', title: 'Brand and press resources', text: 'Logos, colors, product shots and approved descriptions, so everything you publish looks right.', icon: 'M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z' }
    ],
    leaderboard: [
      { who: 'Partner 01', sales: 214 }, { who: 'Partner 02', sales: 187 }, { who: 'Partner 03', sales: 163 },
      { who: 'Partner 04', sales: 129 }, { who: 'Partner 05', sales: 96 }, { who: 'Partner 06', sales: 71 }
    ],
    rotator: ['makes the video for you.', 'writes, voices and edits.', 'turns ideas into campaigns.', 'works from one sentence.'],
    strip: [['Video Studio', '#22d3ee'], ['Image Studio', '#a855f7'], ['Avatar Studio', '#34d399'], ['Cinema Studio', '#ec4899'], ['Audio Studio', '#facc15'], ['Lip Sync', '#6366f1'], ['Edit Studio', '#22d3ee'], ['Upscale Suite', '#a855f7'], ['Brand Studio', '#34d399'], ['Storyboard', '#ec4899'], ['Effects Studio', '#facc15'], ['Video Tools', '#6366f1']],
    showcase: [
      { img: 'video', tag: 'Video', color: '#22d3ee', title: 'Video Studio', text: 'Text, image or clip in. Finished video out.' },
      { img: 'image', tag: 'Image', color: '#a855f7', title: 'Image Studio', text: 'Posters, product shots and ads from one prompt.' },
      { img: 'avatar', tag: 'Avatar', color: '#34d399', title: 'Avatar Studio', text: 'Talking presenters that sound like you.' },
      { img: 'cinema', tag: 'Cinema', color: '#ec4899', title: 'Cinema Studio', text: 'Real camera, lens and movement controls.' },
      { img: 'audio', tag: 'Audio', color: '#facc15', title: 'Audio Studio', text: 'Music, voiceovers and sound effects.' },
      { img: 'brand', tag: 'Brand', color: '#6366f1', title: 'Brand Studio', text: 'Paste a URL, get on-brand campaigns.' },
      { img: 'edit', tag: 'Edit', color: '#d9ff00', title: 'Edit Studio', text: 'Remove, reframe and restyle in one click.' }
    ],
    workflows: [
      { id: 'campaign', name: 'Launch a campaign', blurb: '',
        prompt: "Create a launch campaign for Bella's Coffee: a cinematic promo, a poster and a matching landing page.",
        steps: ['Reading your brief', 'Writing the script', 'Generating the promo video', 'Designing the poster'],
        reply: 'Your campaign is ready: a 15-second promo and a matching poster.', badge: 'Video Studio', img: 'video', label: 'Promo video',
        fu: { prompt: 'Feature the breakfast special and make it warmer.', steps: ['Updating the script', 'Re-grading the video', 'Updating the poster'], reply: 'Done. Warmer grade, breakfast special featured.', badge: 'Image Studio', img: 'image', label: 'Updated poster' } },
      { id: 'avatar', name: 'Talking spokesperson', blurb: '',
        prompt: 'Make a 30-second spokesperson video explaining my new coaching offer, friendly tone.',
        steps: ['Writing the script', 'Cloning the voice', 'Animating the avatar', 'Syncing the lips'],
        reply: 'Your spokesperson video is ready.', badge: 'Avatar Studio', img: 'avatar', label: 'Avatar video',
        fu: { prompt: 'Add captions and a closing call to action.', steps: ['Adding captions', 'Adding the CTA card'], reply: 'Captions and CTA added.', badge: 'Lip Sync Studio', img: 'lipsync', label: 'Final cut' } },
      { id: 'cinema', name: 'Cinematic teaser', blurb: '',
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
  function money(n) { return '$' + Math.round(n).toLocaleString('en-US'); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function svgIcon(d) {
    var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('fill', 'none'); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '2');
    p.setAttribute('d', d); s.appendChild(p); return s;
  }

  /* ---------- analytics hook (pushes to dataLayer only; connect your own tag manager) ---------- */
  window.dataLayer = window.dataLayer || [];
  function track(event, params) { var o = { event: event }; for (var k in (params || {})) o[k] = params[k]; window.dataLayer.push(o); }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-link]'); if (!a) return;
    var sec = a.closest('section,header,footer');
    track('partner_click', { link_name: a.dataset.link, link_text: (a.textContent || '').trim().slice(0, 40), section: (sec && sec.id) || 'nav' });
  }, true);

  /* ---------- link map ---------- */
  function bindLink(a) {
    var u = CONFIG.links[a.dataset.link]; if (!u) return;
    a.setAttribute('href', u);
    if (/^https?:/.test(u)) { a.target = '_blank'; a.rel = 'noopener'; }
  }
  $$('[data-link]').forEach(bindLink);

  /* ---------- reveal on scroll (works for nodes added later too) ---------- */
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

  /* ---------- countdown, timeline, calendar file ---------- */
  var cells = {}; $$('#count b').forEach(function (b) { cells[b.dataset.u] = b; });
  var target = new Date(CONFIG.cartOpens);
  function tick() {
    var s = Math.floor(Math.max(0, target - Date.now()) / 1000);
    cells.d.textContent = pad(Math.floor(s / 86400)); cells.h.textContent = pad(Math.floor(s % 86400 / 3600));
    cells.m.textContent = pad(Math.floor(s % 3600 / 60)); cells.s.textContent = pad(s % 60);
  }

  var tl = $('#tl'), stNodes = [];
  CONFIG.schedule.forEach(function (it) {
    var ev = el('div', 'ev'), st = el('span', 'st'); stNodes.push(st);
    ev.appendChild(st); ev.appendChild(el('h3', '', it.title)); ev.appendChild(el('div', 'd', it.label)); ev.appendChild(el('p', '', it.text)); tl.appendChild(ev);
  });
  var lastStatus = '';
  function refreshStatus() {   // re-run every tick so a page left open moves from UPCOMING to LIVE NOW to DONE
    var n = Date.now(), anyLive = false, sig = '';
    var states = CONFIG.schedule.map(function (it) { var s = n < new Date(it.start) ? 'up' : n < new Date(it.end) ? 'live' : 'done'; if (s === 'live') anyLive = true; sig += s; return s; });
    if (sig === lastStatus) return; lastStatus = sig;
    states.forEach(function (s, i) { var st = stNodes[i]; st.classList.remove('up', 'live'); st.textContent = s === 'up' ? 'UPCOMING' : s === 'live' ? 'LIVE NOW' : 'DONE'; if (s !== 'done') st.classList.add(s); });
    $('#tkTag').textContent = anyLive ? 'Live now' : 'Partner launch';
  }
  tick(); refreshStatus(); setInterval(function () { tick(); refreshStatus(); }, 1000);
  $('#tkDate').textContent = target.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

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

  /* ---------- studio chip strip ---------- */
  var strip = $('#strip');
  for (var si = 0; si < 2; si++) CONFIG.strip.forEach(function (c) { var ch = el('span', 'chip'), d = el('i'); d.style.setProperty('--c', c[1]); ch.appendChild(d); ch.appendChild(document.createTextNode(c[0])); strip.appendChild(ch); });

  /* ---------- headline word rotator (fade swap) ---------- */
  var h1em = $('#top h1 em'), ri = 0, rotTimer;
  if (h1em && !reduce) {
    h1em.classList.add('rot');
    var startRot = function () { if (rotTimer) return; rotTimer = setInterval(function () {
      h1em.classList.add('out');
      setTimeout(function () { ri = (ri + 1) % CONFIG.rotator.length; h1em.textContent = CONFIG.rotator[ri]; h1em.classList.remove('out'); }, 360);
    }, 3600); };
    if (hasIO) new IntersectionObserver(function (es) { if (es[0].isIntersecting) startRot(); else { clearInterval(rotTimer); rotTimer = null; } }).observe($('#top'));
  }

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
            ok(); var rp = el('div', '', step.reply); rp.style.marginTop = '8px'; a.appendChild(rp);
            var r = el('div', 'res'); r.style.backgroundImage = 'url(' + thumb(step.img) + ')'; r.setAttribute('data-label', step.label); push(r);
            return wait(reduce ? 0 : 1800);
          });
        });
      }
      var first = { prompt: d.prompt, steps: d.steps, reply: d.reply, badge: d.badge, img: d.img, label: d.label };
      return turn(first).then(function () { ok(); return turn(d.fu); }).then(function () {
        ok(); if (o.replay) o.replay.classList.add('on');
      })['catch'](function (e) { if (e !== 0 && window.console) console.warn(e); });
    };
  }

  var wf = CONFIG.workflows;
  var hero = new Player({ body: $('#heroBody'), typed: $('#heroTyped'), send: $('#heroSend') });
  var heroOn = false, heroGen = 0;   // each visibility session gets its own generation, so an old loop can never resume
  function heroLoop(g) {
    if (!heroOn || g !== heroGen) return;
    hero.play(wf[0]).then(function () { return wait(3500); }).then(function () { if (heroOn && g === heroGen) heroLoop(g); });
  }
  if (hasIO) new IntersectionObserver(function (es) {
    if (es[0].isIntersecting && !heroOn) { heroOn = true; heroLoop(++heroGen); }
    else if (!es[0].isIntersecting) { heroOn = false; heroGen++; hero.stop(); }
  }, { threshold: 0.25 }).observe($('#heroWin'));
  else { heroOn = true; heroLoop(++heroGen); }

  var list = $('#wfList'), wfPlayer = new Player({ body: $('#wfBody'), typed: $('#wfTyped'), send: $('#wfSend'), replay: $('#wfReplay') }), cur = 0;
  function selectWf(i, auto) {
    cur = i; $$('.pill', list).forEach(function (b, k) { b.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    $('#wfTitle').textContent = wf[i].name; wfPlayer.play(wf[i]); if (!auto) track('workflow_played', { demo_id: wf[i].id });
  }
  wf.forEach(function (w, i) {
    var b = el('button', 'pill', w.name); b.type = 'button'; b.setAttribute('role', 'tab');
    b.addEventListener('click', function () { selectWf(i); }); list.appendChild(b);
  });
  $('#wfReplay').addEventListener('click', function () { selectWf(cur); });
  whenVisible($('#wfWin'), function () { selectWf(0, true); }, { threshold: 0.35 });

  /* ---------- partner brief video (click to load) ---------- */
  var frame = $('#inviteFrame');
  frame.addEventListener('click', function () {
    var v = el('video'); v.src = '/landing-videos/a-hero-loop.mp4'; v.controls = true; v.autoplay = true; v.playsInline = true; v.setAttribute('aria-label', 'Partner brief video');
    var box = el('div', 'frame playing'); box.appendChild(v); frame.replaceWith(box); track('demo_play', { demo_id: 'brief' });
  });

  /* ---------- studio rail ---------- */
  var rail = $('#rail');
  CONFIG.showcase.forEach(function (s) {
    var c = el('article', 'card'), im = el('div', 'im'), em = el('em', '', s.tag); im.style.backgroundImage = 'url(' + thumb(s.img) + ')'; em.style.setProperty('--c', s.color); im.appendChild(em);
    var tx = el('div', 'tx'); tx.appendChild(el('h3', '', s.title)); tx.appendChild(el('p', '', s.text)); c.appendChild(im); c.appendChild(tx); rail.appendChild(c);
  });
  function slide(d) { rail.scrollBy({ left: d * Math.min(rail.clientWidth * 0.8, 360), behavior: reduce ? 'auto' : 'smooth' }); }
  $('#prev').addEventListener('click', function () { slide(-1); }); $('#next').addEventListener('click', function () { slide(1); });

  /* ---------- funnel ladder ---------- */
  var ladder = $('#ladder');
  CONFIG.funnel.forEach(function (f, i) {
    var c = el('div', 'step rv'); c.appendChild(el('div', 'tag', f.tag)); c.appendChild(el('h3', '', f.name)); c.appendChild(el('div', 'px', money(f.price)));
    var ul = el('ul'); f.bullets.forEach(function (b) { ul.appendChild(el('li', '', b)); }); c.appendChild(ul);
    var e = el('div', 'earn'); e.appendChild(document.createTextNode('You earn ')); e.appendChild(el('b', '', '$' + (f.price * CONFIG.commission).toFixed(2))); e.appendChild(document.createTextNode(' per sale')); c.appendChild(e);
    ladder.appendChild(c); reveal(c, i);
  });

  /* ---------- toolkit bento ---------- */
  var kit = $('#kit');
  CONFIG.kit.forEach(function (k, ki) {
    var a = el('a', 'bx rv ' + (k.cls || 'span2')); a.setAttribute('data-link', k.key); a.style.setProperty('--c', k.color); bindLink(a); if (!a.getAttribute('href')) a.href = '#';
    var d = el('div', 'dot'); d.appendChild(svgIcon(k.icon)); a.appendChild(d); a.appendChild(el('h3', '', k.title)); a.appendChild(el('p', '', k.text)); a.appendChild(el('span', 'go', 'Open →'));
    kit.appendChild(a); reveal(a, ki);
  });

  /* ---------- leaderboard ---------- */
  var board = $('#board'), max = Math.max.apply(null, CONFIG.leaderboard.map(function (r) { return r.sales; }));
  CONFIG.leaderboard.forEach(function (r, i) {
    var row = el('div', 'lb'), mid = el('div'), who = el('div', 'who'), bar = el('div', 'bar'), fill = el('i');
    row.appendChild(el('span', 'n', String(i + 1))); who.appendChild(el('span', '', r.who)); mid.appendChild(who); bar.appendChild(fill); mid.appendChild(bar); row.appendChild(mid);
    row.appendChild(el('span', 'p', r.sales + ' sales')); fill.dataset.w = Math.round(r.sales / max * 100); board.appendChild(row);
  });
  whenVisible(board, function () { $$('.bar i', board).forEach(function (f, i) { setTimeout(function () { f.style.width = f.dataset.w + '%'; }, reduce ? 0 : i * 100); }); }, { threshold: 0.2 });

  /* ---------- earnings estimator ---------- */
  var cust = $('#cust'), aov = $('#aov');
  cust.value = CONFIG.calc.customers; aov.value = CONFIG.calc.aov; $('#rateV').textContent = Math.round(CONFIG.commission * 100) + '%';
  function fill(r) { r.style.setProperty('--p', ((r.value - r.min) / (r.max - r.min) * 100) + '%'); }
  function calc() {
    fill(cust); fill(aov);
    $('#custV').textContent = cust.value; $('#aovV').textContent = money(+aov.value);
    $('#earnV').textContent = money(cust.value * aov.value * CONFIG.commission);
  }
  cust.addEventListener('input', calc); aov.addEventListener('input', calc);
  cust.addEventListener('change', function () { track('calc_used', { customers: +cust.value, aov: +aov.value }); });
  calc();

  /* ---------- shared terms binding (one source for payout/cookie wording) ---------- */
  $$('[data-bind]').forEach(function (n) { var v = CONFIG.terms[n.getAttribute('data-bind')]; if (v) n.textContent = v; });

  /* ---------- contest tiers (totals are computed, so the headline can never drift) ---------- */
  var tiersEl = $('#tiers'), poolSum = 0;
  CONFIG.tiers.forEach(function (t, i) {
    var sub = t.rows.reduce(function (a, r) { return a + r[1]; }, 0); poolSum += sub;
    var c = el('div', 'tier rv'); c.style.setProperty('--c', t.color);
    var top = el('div', 'tier-top'); top.appendChild(el('h4', '', t.title)); top.appendChild(el('b', '', money(sub))); c.appendChild(top);
    c.appendChild(el('p', '', t.note));
    var ul = el('ul'); t.rows.forEach(function (r) { var li = el('li'); li.appendChild(el('span', '', r[0])); li.appendChild(el('b', '', money(r[1]))); ul.appendChild(li); }); c.appendChild(ul);
    tiersEl.appendChild(c); reveal(c, i);
  });
  $('#tierNote').textContent = 'Tiers add up to ' + money(poolSum) + (poolSum === CONFIG.prizePool ? ', the full prize pool.' : '. Check: the headline pool is ' + money(CONFIG.prizePool) + '.');
  if (poolSum !== CONFIG.prizePool && window.console) console.warn('Prize tiers (' + poolSum + ') do not match prizePool (' + CONFIG.prizePool + ')');

  /* ---------- launch pricing and coupon table ---------- */
  var tbl = $('#priceTbl'), openAt = new Date(CONFIG.cartOpens);
  function etDate(d, o) { return d.toLocaleDateString('en-US', Object.assign({ timeZone: 'America/New_York' }, o)); }
  function etTime(d) { return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }); }
  var heads = ['Day', 'Window (ET)', 'Front-end price', 'Coupon', 'Note'];
  var head = el('div', 'tr th'); heads.forEach(function (t) { head.appendChild(el('span', '', t)); }); tbl.appendChild(head);
  CONFIG.pricing.forEach(function (p) {
    var d = new Date(openAt.getTime() + p.dayOffset * 864e5), r = el('div', 'tr'); r.setAttribute('role', 'row');
    [etDate(d, { weekday: 'short', month: 'short', day: 'numeric' }), p.window, p.price, p.code || 'None', p.note].forEach(function (t, k) {
      var s = el('span', k === 2 ? 'px' : (k === 3 && p.code ? 'code' : ''), t); s.setAttribute('data-l', heads[k]); r.appendChild(s);
    });
    tbl.appendChild(r);
  });

  /* ---------- partner terms + promotion rules ---------- */
  var tg = $('#termsGrid');
  CONFIG.terms.items.forEach(function (t, i) {
    var b = el('div', 'bx span2 rv'); b.style.setProperty('--c', t.color); b.appendChild(el('h3', '', t.title)); b.appendChild(el('p', '', t.text)); tg.appendChild(b); reveal(b, i);
  });
  var rl = $('#rules'); rl.appendChild(el('h3', '', 'Promotion rules'));
  var rul = el('ul'); CONFIG.terms.rules.forEach(function (r) { rul.appendChild(el('li', '', r)); }); rl.appendChild(rul);

  /* ---------- swipes, phase by phase (closing times are computed from the close time) ---------- */
  var sw = $('#swipes'), closeAt = new Date(CONFIG.schedule[CONFIG.schedule.length - 1].start), preAt = new Date(CONFIG.schedule[0].start);
  function range(a, b) { var f = { month: 'short', day: 'numeric' }; return etDate(a, f) + (etDate(a, f) === etDate(b, f) ? '' : ' to ' + etDate(b, f)); }
  var lastPre = new Date(openAt.getTime() - 864e5), dayAfter = new Date(openAt.getTime() + 864e5), dayBeforeClose = new Date(closeAt.getTime() - 864e5);
  CONFIG.swipes.forEach(function (s, i) {
    var b = el('div', 'bx span2 rv'); b.style.setProperty('--c', s.color);
    var when = s.when === 'pre' ? range(preAt, lastPre) : s.when === 'open' ? etDate(openAt, { month: 'short', day: 'numeric' }) : s.when === 'mid' ? range(dayAfter, dayBeforeClose) : 'Before the cart closes';
    var top = el('div', 'tier-top'); top.appendChild(el('h3', '', s.phase)); top.appendChild(el('b', 'chipn', s.count + (s.count === 1 ? ' email' : ' emails'))); b.appendChild(top);
    b.appendChild(el('p', 'when', when)); b.appendChild(el('p', '', s.angle));
    if (s.when === 'close') { b.appendChild(el('p', 'times', [7, 5, 3, 1].map(function (h) { return etTime(new Date(closeAt.getTime() - h * 36e5)); }).join('  ·  ') + ' ET')); }
    sw.appendChild(b); reveal(b, i);
  });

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
