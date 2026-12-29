// The free site audit screen. Everything an audited website says (titles, addresses, link text) is untrusted, so the screen is built with
// textContent and createElement only, never innerHTML. All page structure goes through the mount element (ctx.root); all requests through ctx.raw/ctx.call.
import { roi as roiOf, DEFAULTS as ROI_DEFAULTS } from './roi.js';
import * as Gsc from './gsc.js';

export function mountAudit(ctx) {
  var API = ctx.api + '/jobs';
  var app = ctx.root;
  var doc = ctx.doc;
  var win = ctx.win;
  var timer = null;
  var h = ctx.h;
  var svg = ctx.svg;
  var call = ctx.call;
  var fileNote = h('p', { class: 'status error', role: 'alert' });
  // A download is fetched through the host's own sign-in, then saved as a file; a failure says so here.
  function fileBtn(label, cls, urlOf, fallbackName) {
    var b = h('button', { class: cls, type: 'button' }, label);
    b.addEventListener('click', function () {
      fileNote.textContent = ''; b.disabled = true;
      ctx.download(typeof urlOf === 'function' ? urlOf() : urlOf, fallbackName).then(function () { b.disabled = false; }, function (e) { b.disabled = false; fileNote.textContent = e.message; });
    });
    return b;
  }
  // Browser AI is optional and off unless the operator named a model host: its link is only shown when the service says it is on (and the host did not turn it off).
  var aiOn = false;
  if (ctx.cfg.ai !== false) ctx.raw(ctx.api + '/ai-config', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) { aiOn = Boolean(c && c.assets && c.models && c.models.length); }).catch(function () { /* stays off */ });
  var tone = function (n) { return n === null || n === undefined ? 'none' : n >= 80 ? 'good' : n >= 55 ? 'ok' : 'bad'; };
  var ICON = { pass: '✓', warn: '!', fail: '✕', info: 'i' };
  // A link is only ever drawn for an http(s) address; anything else a source or a competitor listing says (javascript:, data:) is shown as plain text.
  var web = function (u) { return typeof u === 'string' && /^https?:\/\//i.test(u); };
  var date = function (s) { try { return new Date(s).toLocaleString(); } catch (e) { return s; } };

  function ring(score, grade) {
    var r = 52; var c = 2 * Math.PI * r;
    var box = svg('svg', { viewBox: '0 0 120 120', class: 'ring ' + tone(score), role: 'img', 'aria-label': 'Overall score ' + score + ' out of 100' });
    box.appendChild(svg('circle', { cx: 60, cy: 60, r: r, class: 'ring-bg' }));
    var arc = svg('circle', { cx: 60, cy: 60, r: r, class: 'ring-fg', 'stroke-dasharray': ((score || 0) / 100 * c).toFixed(1) + ' ' + c.toFixed(1), transform: 'rotate(-90 60 60)' });
    box.appendChild(arc);
    var t = svg('text', { x: 60, y: 62, class: 'ring-n', 'text-anchor': 'middle' }); t.textContent = score === null ? '–' : String(score); box.appendChild(t);
    var g = svg('text', { x: 60, y: 84, class: 'ring-g', 'text-anchor': 'middle' }); g.textContent = 'Grade ' + grade; box.appendChild(g);
    return box;
  }

  function pill(score, grade) { return h('span', { class: 'pill ' + tone(score) }, score === null ? 'not scored' : score + ' · ' + grade); }

  // Where a finding was seen: a link for a page address, plain text for anything else (DNS records, public sources).
  function sourceOf(s) {
    if (!s) return null;
    var m = /^(https?:\/\/\S+?)( \(.*\))?$/.exec(s);
    return m ? h('span', null, 'Seen at ', h('a', { href: m[1], target: '_blank', rel: 'noopener noreferrer' }, m[1].replace(/^https?:\/\//, '').slice(0, 60)), m[2] || '') : h('span', null, 'Source: ' + s);
  }
  function findings(list, usual) {
    return h('ul', { class: 'findings' }, list.map(function (f) {
      // Only say where a finding was seen when it is somewhere other than the usual place for its card (the page the check read).
      var src = f.source && f.source !== usual ? sourceOf(f.source) : null;
      return h('li', { class: 'f ' + f.severity }, h('span', { class: 'ico', 'aria-label': f.severity }, ICON[f.severity] || 'i'),
        h('div', null, h('span', null, f.text), f.fix ? h('div', { class: 'fix' }, 'How to fix: ' + f.fix) : null, src ? h('div', { class: 'src muted' }, src) : null));
    }));
  }

  function category(c) {
    var counts = {}; c.findings.forEach(function (f) { if (f.source) counts[f.source] = (counts[f.source] || 0) + 1; });
    var usual = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; })[0] || null;
    var when = c.findings.length && c.findings[0].collectedAt ? c.findings[0].collectedAt : null;
    var d = h('details', { class: 'card cat', open: c.score !== null && c.score < 80 ? '' : false },
      h('summary', null, h('span', { class: 'cat-t' }, c.title), pill(c.score, c.grade)), findings(c.findings, usual),
      usual ? h('p', { class: 'src muted' }, sourceOf(usual), when ? ' · collected ' + date(when) : '') : null);
    return d;
  }

  // The recommendations: what to do, why (the findings each one rests on, with where and when they were seen), how much it matters, how hard it is, and who would do it.
  // Impact, effort and priority are estimates; the evidence lines are what was actually observed.
  function recommendationsCard(r, id) {
    var rec = r.recommendations;
    if (!rec) return null;
    var why = (rec.ai && rec.ai.why) || {};
    function evidence(list) {
      return h('ul', { class: 'ev' }, list.map(function (e) { return h('li', null, e.text, ' ', sourceOf(e.source), e.collectedAt ? h('span', { class: 'muted' }, ' · ' + date(e.collectedAt)) : null); }));
    }
    function item(x) {
      return h('li', { class: 'rec' },
        h('div', null, h('span', { class: 'chip ' + (x.priority === 'high' ? 'high' : x.priority === 'medium' ? 'medium' : 'low') }, x.priority + ' priority'), ' ',
          h('span', { class: 'chip' }, 'impact ' + x.impact), ' ', h('span', { class: 'chip' }, 'effort ' + x.effort)),
        x.edited && x.original && x.original.title ? h('p', { class: 'rec-h' }, x.title) : null,
        h('p', { class: 'rec-t' }, x.action, x.edited ? [' ', h('span', { class: 'chip edited' }, 'edited by you')] : null),
        x.edited && x.original ? h('p', { class: 'muted small' }, 'Original: ' + (x.original.action || x.original.title || '') + (x.original.priority ? ' (priority was ' + x.original.priority + ')' : '')) : null,
        h('p', { class: 'muted small' }, 'Service: ' + x.service + ' · ' + x.area),
        why[x.id] ? h('p', { class: 'ai-why' }, h('strong', null, 'In plain words: '), why[x.id], h('span', { class: 'muted' }, ' (' + ((rec.ai && rec.ai.source) || 'written by a model') + ')')) : null,
        h('details', { class: 'ev-d' }, h('summary', null, 'Evidence (' + x.evidence.length + ')'), evidence(x.evidence)));
    }
    var sections = Object.keys(rec.sections).map(function (k) { return rec.sections[k]; }).filter(function (s) { return s.items.length; });
    function list(title, items, textOf) {
      return h('div', null, h('h4', null, title), items.length ? h('ul', { class: 'plain' }, items.map(function (x) { return h('li', null, textOf(x)); })) : h('p', { class: 'muted small' }, 'None found.'));
    }
    function plan(title, tasks) {
      return h('div', { class: 'plan-col' }, h('h4', null, title), h('ul', { class: 'plain' }, tasks.map(function (t) {
        return h('li', null, t.task, h('div', { class: 'muted small' }, (t.section ? t.effort + ' effort · ' : '') + 'Measure: ' + t.indicator));
      })));
    }
    return h('div', { class: 'card' }, h('h3', null, 'Recommendations'),
      h('p', { class: 'muted' }, rec.basis + ' Built from the findings by fixed rules, so the same audit always gives the same list.'),
      h('div', { class: 'grid2' },
        list('Strengths', rec.strengths, function (x) { return x.area + ' (' + x.score + '/100)'; }),
        list('Weaknesses', rec.weaknesses, function (x) { return x.area + ' (' + x.score + '/100)'; })),
      h('div', { class: 'grid2' },
        list('Ahead of nearby competitors', rec.advantages, function (x) { return x.text; }),
        list('Behind nearby competitors', rec.disadvantages, function (x) { return x.text; })),
      rec.competitorNote ? h('p', { class: 'muted small' }, rec.competitorNote) : null,
      h('h4', null, 'Services to offer, strongest first'),
      h('ul', { class: 'plain' }, rec.services.map(function (s) { return h('li', null, h('strong', null, s.service), ' ', h('span', { class: 'chip ' + (s.priority === 'high' ? 'high' : s.priority === 'medium' ? 'medium' : 'low') }, s.priority), s.pitch ? h('div', { class: 'muted small' }, s.pitch) : null); })),
      sections.map(function (s) { return h('div', null, h('h4', null, s.label), h('ul', { class: 'recs' }, s.items.map(item))); }),
      h('h4', null, 'A 90-day plan'),
      h('div', { class: 'plan' }, plan('Days 1 to 30', rec.plan90.days1to30), plan('Days 31 to 60', rec.plan90.days31to60), plan('Days 61 to 90', rec.plan90.days61to90)),
      id ? recEditor(id) : null);
  }

  // Your own wording: reword, re-rank or hide a recommendation (this audit only), and rename the services or change what each one says it does (every audit of yours).
  // What was seen is never editable; the evidence under each recommendation stays as it was. The reports, proposal and exports pick the edits up and mark them.
  function recEditor(id) {
    var URL = API + '/' + id + '/recommendations/edit';
    var body = h('div', { class: 'rec-edit-body' });
    var box = h('details', { class: 'rec-edit noprint' }, h('summary', null, 'Edit recommendations and service names'), body);
    var loaded = false;
    function fetchView() { body.textContent = 'Loading…'; call('GET', URL).then(draw).catch(function (e) { body.textContent = e.message; loaded = false; }); }
    box.addEventListener('toggle', function () { if (box.open && !loaded) { loaded = true; fetchView(); } });
    function draw(v) {
      body.textContent = '';
      var note = h('p', { class: 'muted small', role: 'status' });
      var svcRows = v.services.map(function (s) {
        var name = h('input', { type: 'text', maxlength: 80, value: s.name || s.original, 'aria-label': 'Name you sell this as: ' + s.original });
        var pitch = h('textarea', { rows: 2, maxlength: 400, 'aria-label': 'What it does: ' + s.original }, s.ownPitch || s.pitch);
        return { s: s, name: name, pitch: pitch, el: h('div', { class: 'rec-edit-row' }, h('strong', null, s.original, s.inThisAudit ? '' : ' (not in this audit)'), h('label', null, h('span', { class: 'muted small' }, 'Sold as'), name), h('label', null, h('span', { class: 'muted small' }, 'What it does'), pitch)) };
      });
      var rows = v.items.map(function (x) {
        var title = h('input', { type: 'text', maxlength: 120, value: x.edit.title || x.title, 'aria-label': 'Title: ' + x.title });
        var action = h('textarea', { rows: 2, maxlength: 400, 'aria-label': 'What to do: ' + x.title }, x.edit.action || x.action);
        var prio = h('select', { 'aria-label': 'Priority: ' + x.title }, ['high', 'medium', 'low'].map(function (p) { return h('option', { value: p, selected: (x.edit.priority || x.priority) === p ? 'selected' : null }, p); }));
        var hide = h('input', { type: 'checkbox', checked: x.edit.hidden ? 'checked' : null, 'aria-label': 'Hide: ' + x.title });
        return { x: x, title: title, action: action, prio: prio, hide: hide, el: h('div', { class: 'rec-edit-row' },
          h('div', null, h('span', { class: 'chip' }, x.area), ' ', h('span', { class: 'muted small' }, x.evidence + ' piece' + (x.evidence === 1 ? '' : 's') + ' of evidence, not editable')),
          h('label', null, h('span', { class: 'muted small' }, 'Title'), title), h('label', null, h('span', { class: 'muted small' }, 'What to do'), action),
          h('div', { class: 'rec-edit-line' }, h('label', null, h('span', { class: 'muted small' }, 'Priority '), prio), h('label', null, hide, ' Hide this recommendation'))) };
      });
      function collect() {
        var edits = {}; var services = {};
        rows.forEach(function (r) {
          var e = {};
          if (r.title.value.trim() && r.title.value.trim() !== r.x.title) e.title = r.title.value.trim();
          if (r.action.value.trim() && r.action.value.trim() !== r.x.action) e.action = r.action.value.trim();
          if (r.prio.value !== r.x.priority) e.priority = r.prio.value;
          if (r.hide.checked) e.hidden = true;
          if (Object.keys(e).length) edits[r.x.id] = e;
        });
        svcRows.forEach(function (r) {
          var e = {};
          if (r.name.value.trim() && r.name.value.trim() !== r.s.original) e.name = r.name.value.trim();
          if (r.pitch.value.trim() && r.pitch.value.trim() !== (r.s.pitch || '')) e.pitch = r.pitch.value.trim();
          if (Object.keys(e).length) services[r.s.original] = e;
        });
        return { edits: edits, services: services };
      }
      function send(payload, done) {
        note.textContent = 'Saving…';
        call('POST', URL, payload).then(function () { note.textContent = done; open(id); }).catch(function (e) { note.textContent = e.message; });
      }
      var save = h('button', { type: 'button', class: 'btn primary', onclick: function () { send(collect(), 'Saved. Your edits now appear in the reports and exports, marked as edited by you.'); } }, 'Save my edits');
      var reset = h('button', { type: 'button', class: 'btn ghost', onclick: function () { send({ edits: {}, services: {} }, 'Back to the recommendations the rules wrote.'); } }, 'Reset to the originals');
      body.appendChild(h('p', { class: 'muted small' }, 'Reword, re-rank or hide a recommendation, or rename a service. Changes to recommendations belong to this audit; service names and what each service says it does apply to every audit of yours. The evidence stays as it was seen.'));
      body.appendChild(h('h4', null, 'Services'));
      svcRows.forEach(function (r) { body.appendChild(r.el); });
      body.appendChild(h('h4', null, 'Recommendations in this audit'));
      rows.forEach(function (r) { body.appendChild(r.el); });
      body.appendChild(h('div', { class: 'actions' }, save, reset));
      body.appendChild(note);
    }
    return box;
  }

  // The ten video types: what the site already has, and what could be built from material it already has. The evidence is what was seen; the suggestion is only a suggestion.
  function opportunityCard(r) {
    var c = r.categories.filter(function (x) { return x.id === 'opportunities'; })[0];
    var types = c && c.data && c.data.videoTypes;
    if (!types || !types.length) return null;
    var label = { on_site: 'On the site', opportunity: 'Opportunity', not_applicable: 'Not applicable' };
    var on = types.filter(function (t) { return t.status === 'on_site'; }).length;
    var opp = types.filter(function (t) { return t.status === 'opportunity'; }).length;
    return h('div', { class: 'card' }, h('h3', null, 'Video marketing opportunities'),
      h('p', { class: 'muted' }, on + ' of 10 video types found on the site, ' + opp + ' could be made from material it already has. What was seen is shown as evidence; the suggestions are not faults.'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'prof opp' },
        h('thead', null, h('tr', null, h('th', null, 'Video'), h('th', null, 'Status'), h('th', null, 'What was seen'), h('th', null, 'Suggestion'))),
        h('tbody', null, types.map(function (t) {
          return h('tr', { class: t.status === 'opportunity' ? '' : 'prof-miss' }, h('th', { scope: 'row' }, t.label), h('td', null, h('span', { class: 'chip ' + (t.status === 'opportunity' ? 'medium' : t.status === 'on_site' ? 'low' : '') }, label[t.status])),
            h('td', null, t.evidence || ''), h('td', { class: 'muted' }, t.recommendation || ''));
        })))));
  }

  // Nearby competitors that publish a website, read lightly and compared on what both sides could measure.
  function comparisonCard(r) {
    var cmp = r.comparison;
    if (!cmp) return null;
    if (cmp.status === 'none' || cmp.status === 'failed') return h('div', { class: 'card' }, h('h3', null, 'How you compare'), h('p', { class: 'muted' }, cmp.reason));
    var shown = cmp.competitors.filter(function (c) { return c.status === 'audited'; });
    var head = [h('th', null, 'Measure'), h('th', null, 'This business')].concat(shown.map(function (c) { return h('th', null, web(c.url) ? h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.name) : c.name); }));
    var tone2 = { ahead: 'low', behind: 'high', mixed: 'medium', level: '' };
    var word = { ahead: 'ahead', behind: 'behind', mixed: 'mixed', level: 'level' };
    var rows = cmp.indicators.map(function (i) {
      var cells = shown.map(function (c) { var m = i.competitors.filter(function (x) { return x.host === c.host; })[0]; return h('td', { class: m && m.value === null ? 'muted' : '' }, m ? m.display : ''); });
      return h('tr', null, [h('th', { scope: 'row' }, i.label), h('td', { class: i.you.value === null ? 'muted' : '' }, i.you.display)].concat(cells, [h('td', null, i.position ? h('span', { class: 'chip ' + tone2[i.position] }, word[i.position]) : h('span', { class: 'muted' }, '–'))]));
    });
    var notRead = cmp.competitors.filter(function (c) { return c.status !== 'audited'; });
    return h('div', { class: 'card' }, h('h3', null, 'How you compare with nearby competitors'),
      h('p', { class: 'muted' }, 'Read lightly on ' + date(cmp.collectedAt) + ' (three pages each' + (cmp.probe && (cmp.probe.status === 'measured' || cmp.probe.status === 'partial') ? ', plus a browser pass for speed and phone layout' + (function () { var no = (cmp.competitors || []).filter(function (c) { return c.status === 'audited' && c.probe && c.probe.status === 'not_measured'; }); return no.length ? ' (not measured for ' + no.map(function (c) { return c.name; }).join(', ') + ')' : ''; })() : ', no browser') + '). Ahead on: ' + (cmp.ahead.join(', ') || 'nothing measured') + '. Behind on: ' + (cmp.behind.join(', ') || 'nothing measured') + '.'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'prof cmp' }, h('thead', null, h('tr', null, head.concat([h('th', null, 'You are')]))), h('tbody', null, rows))),
      notRead.length ? h('p', { class: 'muted' }, 'Not compared: ' + notRead.map(function (c) { return c.name + ' (' + c.error + ')'; }).join('; ') + '.') : null,
      cmp.notes.map(function (n) { return h('p', { class: 'muted small' }, n); }));
  }

  function snapshot(r) {
    var b = r.business || {};
    var social = ((r.categories.filter(function (c) { return c.id === 'social'; })[0] || {}).data || {}).profiles || [];
    var rows = [['Business', b.name], ['Phone', (b.phones || []).join(', ')], ['Email', (b.emails || []).join(', ')], ['Address', b.address], ['Structured data', b.schema], ['Pages read', String(r.pages.length)]]
      .filter(function (x) { return x[1]; });
    return h('div', { class: 'card' }, h('h3', null, 'Business snapshot'),
      h('dl', { class: 'kv' }, rows.map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })),
      social.length ? h('p', { class: 'muted' }, 'Social profiles: ' + social.map(function (s) { return s.platform; }).join(', ')) : h('p', { class: 'muted' }, 'No social profiles linked.'));
  }

  function palette(r) {
    if (!r.palette || !r.palette.length) return null;
    return h('div', { class: 'card' }, h('h3', null, 'Brand colours found'),
      h('div', { class: 'swatches' }, r.palette.map(function (p) {
        var s = h('span', { class: 'sw' }); s.style.background = /^#[0-9a-f]{6}$/i.test(p.hex) ? p.hex : '#000';
        return h('div', { class: 'swatch' }, s, h('code', null, p.hex));
      })));
  }

  function gauge(label, score) {
    var r = 26; var c = 2 * Math.PI * r;
    var box = svg('svg', { viewBox: '0 0 64 64', class: 'gauge ' + tone(score), role: 'img', 'aria-label': label + ' ' + (score === null ? 'not scored' : score + ' out of 100') });
    box.appendChild(svg('circle', { cx: 32, cy: 32, r: r, class: 'ring-bg', 'stroke-width': 6 }));
    box.appendChild(svg('circle', { cx: 32, cy: 32, r: r, class: 'ring-fg', 'stroke-width': 6, 'stroke-dasharray': ((score || 0) / 100 * c).toFixed(1) + ' ' + c.toFixed(1), transform: 'rotate(-90 32 32)' }));
    var t = svg('text', { x: 32, y: 38, class: 'gauge-n', 'text-anchor': 'middle' }); t.textContent = score === null ? '–' : String(score); box.appendChild(t);
    return h('div', { class: 'gauge-box' }, box, h('span', { class: 'muted' }, label));
  }
  var ms = function (v) { return v >= 1000 ? (v / 1000).toFixed(1) + ' s' : Math.round(v) + ' ms'; };
  function metricText(m) { return m.id === 'cumulative-layout-shift' ? m.value.toFixed(2) : ms(m.value); }

  // What the page looked like in a real browser, desktop and phone.
  function looks(r, id) {
    var shots = r.screenshots || [];
    if (!shots.length) return null;
    var by = {}; shots.forEach(function (x) { by[x.name] = x; });
    function pic2(name, alt) {
      var img = h('img', { alt: alt, class: 'shot' });
      var a = h('a', { href: '#', target: '_blank', rel: 'noopener', class: 'shot-link', 'aria-label': 'Open ' + alt + ' in a new tab' }, img);
      ctx.picture(img, API + '/' + id + '/assets/' + name, a);
      return a;
    }
    function pic(name, alt) {
      if (!by[name]) return null;
      return pic2(name, alt);
    }
    var full = ['desktop-full.jpg', 'mobile-full.jpg'].filter(function (n) { return by[n]; }).map(function (n) {
      return assetLink(n, by[n].label + (by[n].cut ? ' (cut off at the bottom)' : ''), null);
    });
    // A link to a picture on the service: the picture is fetched through the host's sign-in and the link opens that copy.
    function assetLink(name, label, cls) {
      var a = h('a', { href: '#', target: '_blank', rel: 'noopener', class: cls }, label);
      a.addEventListener('click', function (e) { if (a.getAttribute('href') === '#') { e.preventDefault(); ctx.picture(h('img', {}), API + '/' + id + '/assets/' + name, a).then(function (ok) { if (ok) win.open(a.getAttribute('href'), '_blank', 'noopener'); }); } });
      return a;
    }
    var notes = r.annotations || {};
    var KEY = { tap: 'tap', text: 'text', alt: 'alt', contrast: 'contrast', overflow: 'overflow' };
    // The picture with the problems numbered when there is one, plus the key to the numbers and a link to the clean picture.
    function fig(side, cls, plainAlt, caption) {
      var plain = side + '-fold.jpg'; var marked = 'annotated-' + side + '-fold.jpg';
      if (!by[plain]) return null;
      var items = by[marked] && notes[side] ? notes[side] : [];
      return h('figure', { class: 'fig ' + cls }, pic(by[marked] ? marked : plain, plainAlt), h('figcaption', { class: 'muted' }, caption + (items.length ? ' (problems numbered)' : '')),
        items.length ? h('ol', { class: 'key', 'aria-label': 'Key to the numbers' }, items.map(function (it) { return h('li', { value: it.n, class: 'k-' + (KEY[it.kind] || 'tap') }, it.label); })) : null,
        items.length ? assetLink(plain, 'Without the numbers', 'noprint') : null);
    }
    return h('div', { class: 'card' }, h('h3', null, 'How it looks'),
      h('div', { class: 'shots' }, fig('desktop', 'desk', 'First screen of the homepage on a desktop', 'Desktop, first screen'), fig('mobile', 'phone', 'First screen of the homepage on a phone', 'Phone, first screen')),
      full.length ? h('p', { class: 'muted' }, 'Full-page pictures: ', full.map(function (a, i) { return [i ? ' · ' : '', a]; })) : null);
  }

  // How much the first screen changed since this person's last audit of the same site.
  function changes(r, id) {
    var c = r.changes;
    if (!c) return null;
    var tone2 = c.percent < 1 ? 'good' : c.percent < 15 ? 'ok' : 'bad';
    return h('div', { class: 'card' }, h('h3', null, 'Changed since your last audit'),
      h('p', null, h('span', { class: 'pill ' + tone2 }, c.percent + '% of the first screen differs'), h('span', { class: 'muted' }, ' compared with the audit from ' + date(c.since) + '. Moving banners and ads can show as changes.')),
      c.diff ? (function () { var img = h('img', { alt: 'The first screen with the differences marked in red', class: 'shot' }); var a = h('a', { href: '#', target: '_blank', rel: 'noopener', class: 'shot-link diff' }, img); ctx.picture(img, API + '/' + id + '/assets/' + c.diff, a); return a; })() : null);
  }

  // Lighthouse scores and the speed numbers behind them.
  function speed(r) {
    var perf = r.categories.filter(function (c) { return c.id === 'performance'; })[0];
    var runs = perf && perf.data && perf.data.lighthouse || [];
    if (!runs.length) return null;
    // The homepage run is the one whose requested address was the homepage; when that run failed, another page's scores are never shown as the homepage's.
    // (Reports saved before this carry no homeIndex; their first run was the homepage's.)
    var lh = runs[typeof perf.data.homeIndex === 'number' ? perf.data.homeIndex : 0] || null;
    var s = lh ? lh.scores : null;
    return h('div', { class: 'card' }, h('h3', null, 'Lighthouse (phone)'),
      lh ? h('div', { class: 'gauges' }, gauge('Speed', s.performance), gauge('Accessibility', s.accessibility), gauge('Best practices', s.bestPractices), gauge('SEO', s.seo)) : h('p', { class: 'muted' }, 'Lighthouse could not score the homepage, so only the other pages it could score are listed below.'),
      lh && lh.metrics.length ? h('dl', { class: 'kv' }, lh.metrics.map(function (m) { return [h('dt', null, m.label), h('dd', null, metricText(m))]; })) : null,
      lh && lh.opportunities.length ? h('div', null, h('h3', null, 'Biggest time savings'), h('ul', { class: 'plain' }, lh.opportunities.map(function (o) { return h('li', null, o.title, o.display ? h('span', { class: 'muted' }, ' — ' + o.display) : null); }))) : null,
      runs.length > 1 || !lh ? h('table', { class: 'pages' }, h('thead', null, h('tr', null, ['Page', 'Speed', 'Access.', 'Practices', 'SEO'].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, runs.map(function (x) { return h('tr', null, h('td', null, h('span', { class: 'muted' }, x.url)), [x.scores.performance, x.scores.accessibility, x.scores.bestPractices, x.scores.seo].map(function (n) { return h('td', null, n === null ? '–' : String(n)); })); }))) : null);
  }

  // Who is nearby and what the public sources say, from the Public footprint category.
  function footprintCards(r) {
    var fp = r.categories.filter(function (c) { return c.id === 'footprint'; })[0];
    var d = fp && fp.data;
    if (!d) return null;
    var cards = [];
    if (d.competitors && d.competitors.length) {
      cards.push(h('div', { class: 'card' }, h('h3', null, 'Nearby ' + (d.kind || 'competitors')),
        h('table', { class: 'pages' }, h('thead', null, h('tr', null, ['Business', 'Distance', 'Website'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, d.competitors.map(function (c) { return h('tr', null, h('td', null, c.name), h('td', null, c.distanceM === null ? '–' : c.distanceM < 1000 ? c.distanceM + ' m' : (c.distanceM / 1000).toFixed(1) + ' km'), h('td', null, h('span', { class: 'muted' }, c.website || '–'))); }))),
        h('p', { class: 'muted' }, 'Map data \u00a9 OpenStreetMap contributors (ODbL). Coverage varies, so treat this as a sample.')));
    }
    if (d.news && d.news.length) {
      cards.push(h('div', { class: 'card' }, h('h3', null, 'In the news (last 3 months)'),
        h('ul', { class: 'plain' }, d.news.map(function (n) { return h('li', null, n.title, h('span', { class: 'muted' }, ' — ' + n.domain)); }))));
    }
    if (d.records && d.records.length) {
      cards.push(h('div', { class: 'card' }, h('h3', null, 'Public records'),
        h('ul', { class: 'plain' }, d.records.map(function (x) { return h('li', null, h('strong', null, x.source + ': '), x.name, x.detail ? h('span', { class: 'muted' }, ' — ' + x.detail) : null); }))));
    }
    var idn = d.identity;
    if (idn) {
      var irows = [];
      var money = function (n) { return '$' + Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }); };
      if (idn.gleif) {
        irows.push(['Registered legal entity', idn.gleif.name]);
        if (idn.gleif.status) irows.push(['Entity status', idn.gleif.status.toLowerCase()]);
        if (idn.gleif.jurisdiction) irows.push(['Jurisdiction', idn.gleif.jurisdiction]);
        if (idn.gleif.registeredAt) irows.push(['Registered', String(idn.gleif.registeredAt).slice(0, 10)]);
      }
      if (idn.wikidata) {
        var w = idn.wikidata;
        if (w.founded) irows.push(['Founded', String(w.founded)]);
        if (w.industries.length) irows.push(['Industry', w.industries.slice(0, 3).join(', ')]);
        if (w.headquarters.length) irows.push(['Headquarters', w.headquarters[0]]);
        if (w.parents.length) irows.push(['Parent', w.parents.join(', ')]);
        if (w.subsidiaries.length) irows.push(['Subsidiaries', w.subsidiaries.slice(0, 4).join(', ')]);
        if (w.employees) irows.push(['Employees', Number(w.employees).toLocaleString('en-US')]);
      }
      if (idn.edgar) {
        var e = idn.edgar;
        if (e.tickers.length) irows.push(['Listed as', e.tickers.join(', ') + (e.exchanges.length ? ' (' + e.exchanges.join(', ') + ')' : '')]);
        if (e.industry) irows.push(['SEC industry', e.industry]);
        if (e.revenue) irows.push(['Annual revenue', money(e.revenue.value) + ' (' + e.revenue.end.slice(0, 4) + ')']);
        if (e.netIncome) irows.push(['Net income', money(e.netIncome.value)]);
        if (e.filings.length) irows.push(['Latest filing', e.filings[0].form + ', ' + e.filings[0].date]);
      }
      if (irows.length) {
        cards.push(h('div', { class: 'card' }, h('h3', null, 'Business identity'),
          h('dl', { class: 'kv' }, irows.map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })),
          h('p', { class: 'muted' }, 'Sources: the GLEIF legal entity register, Wikidata and SEC EDGAR. Matched by name, so check it is the same business.')));
      }
    }
    if (d.profiles && d.profiles.length) {
      cards.push(h('div', { class: 'card' }, h('h3', null, 'Social activity'),
        d.profiles.map(function (p) {
          var rc = p.recent;
          var rows = [['Followers', p.followers === null ? '\u2013' : Number(p.followers).toLocaleString('en-US')], ['Posts a month', rc ? String(rc.perMonth) : '\u2013'], ['Likes per post', rc ? String(rc.avgLikes) : '\u2013'], ['Last post', p.lastPost ? String(p.lastPost).slice(0, 10) : '\u2013']];
          return h('div', null, h('h4', null, p.platform + ' ' + p.handle), h('dl', { class: 'kv' }, rows.map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })));
        }),
        h('p', { class: 'muted' }, 'Public profiles only, read from each network\u2019s open API. Facebook, Instagram, LinkedIn and TikTok do not offer this without a login.')));
    }
    if (d.research && d.research.length) {
      cards.push(h('div', { class: 'card noprint' }, h('h3', null, 'Research further'),
        h('ul', { class: 'plain' }, d.research.map(function (l) { return h('li', null, web(l.url) ? h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer' }, l.label) : l.label, h('span', { class: 'muted' }, ' \u2014 ' + l.note)); })),
        h('p', { class: 'muted' }, 'These open in the other service. They have no free data feed, so nothing was fetched.')));
    }
    var mk = d.market;
    if (mk) {
      var rows = [];
      var num = function (n) { return Number(n).toLocaleString('en-US'); };
      if (mk.channel) {
        rows.push(['YouTube channel', mk.channel.title || 'Linked channel']);
        if (mk.channel.subscribers !== null && mk.channel.subscribers !== undefined) rows.push(['Subscribers', num(mk.channel.subscribers)]);
        if (mk.channel.videos !== null && mk.channel.videos !== undefined) rows.push(['Videos', num(mk.channel.videos)]);
        if (mk.channel.lastUpload) rows.push(['Latest video', String(mk.channel.lastUpload).slice(0, 10)]);
      }
      if (mk.area) {
        rows.push(['ZIP code', mk.area.zip]);
        if (mk.area.population !== null) rows.push(['Residents', num(mk.area.population)]);
        if (mk.area.medianIncome !== null) rows.push(['Median household income', '$' + num(mk.area.medianIncome)]);
      }
      if (mk.place) rows.push(['Nearest place', [mk.place.place, mk.place.region, mk.place.country].filter(Boolean).join(', ') + (mk.place.population ? ' (' + num(mk.place.population) + ' people)' : '')]);
      (mk.economy || []).forEach(function (e) { rows.push([e.label, e.value + (e.unit || '') + ' (' + e.date + ')']); });
      if (rows.length || (mk.off && mk.off.length)) {
        cards.push(h('div', { class: 'card' }, h('h3', null, 'Market context'),
          rows.length ? h('dl', { class: 'kv' }, rows.map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })) : null,
          rows.length ? h('p', { class: 'muted' }, 'Sources: YouTube Data API, US Census Bureau, GeoNames, FRED (St. Louis Fed) and the Bureau of Labor Statistics, as far as each applies.') : null,
          mk.off && mk.off.length ? h('p', { class: 'muted' }, 'Not switched on for this service: ' + mk.off.join(', ') + '.') : null));
      }
    }
    return cards.length ? h('div', { class: 'grid2' }, cards) : null;
  }

  // Each area's score as a bar, lowest first, so the weak spots show at a glance.
  function bars(r) {
    var scored = r.categories.filter(function (c) { return c.score !== null; }).sort(function (a, b) { return a.score - b.score; });
    if (!scored.length) return null;
    return h('div', { class: 'card' }, h('h3', null, 'Score by area'),
      h('div', { class: 'bars', role: 'list' }, scored.map(function (c) {
        var fill = h('div', { class: 'bar-fill ' + tone(c.score) }); fill.style.width = c.score + '%';
        return h('div', { class: 'brow', role: 'listitem' }, h('span', { class: 'bl' }, c.title), h('div', { class: 'bar-track thick' }, fill), h('span', { class: 'bn' }, String(c.score)));
      })));
  }

  // The plain-English summary: what is strong, what is weak, the services to offer, a proposal outline and, when the person has their own OpenAI key
  // saved, a written paragraph. The narrative is the model's text, so it is shown as plain text and split into paragraphs only.
  function summaryCard(r) {
    var s = r.summary;
    if (!s) return null;
    var list = function (items, render) { return h('ul', { class: 'plain' }, items.map(function (x) { return h('li', null, render(x)); })); };
    var narrative = s.narrative && s.narrative.text
      ? h('div', { class: 'narrative' }, String(s.narrative.text).split(/\n{2,}/).map(function (para) { return h('p', null, para); }),
          h('p', { class: 'muted' }, (s.narrative.source || 'Written by a model') + ', from the scores and findings above. Check it before you send it on.'))
      : h('p', { class: 'muted noprint' }, s.narrativeNote || 'Want a written version? Save your OpenAI key in SmartVideo\u2019s API settings and run the audit again. Your own key is used, and only for your audits.');
    return h('div', { class: 'card summary' }, h('h3', null, 'In plain English'),
      h('p', { class: 'lead' }, s.headline),
      narrative,
      s.strengths.length || s.weaknesses.length ? h('div', { class: 'grid2 tight' },
        s.strengths.length ? h('div', null, h('h4', null, 'Strong'), list(s.strengths, function (x) { return [x.title + ' ', h('span', { class: 'pill good' }, String(x.score))]; })) : null,
        s.weaknesses.length ? h('div', null, h('h4', null, 'Weak'), list(s.weaknesses, function (x) { return [x.title + ' ', h('span', { class: 'pill ' + tone(x.score) }, String(x.score))]; })) : null) : null,
      s.quickWins.length ? h('div', null, h('h4', null, 'Quick wins'), list(s.quickWins, function (x) { return [h('strong', null, x.category + ': '), x.fix]; })) : null,
      s.opportunities.length ? h('div', null, h('h4', null, 'Services this points to'),
        h('div', { class: 'opps' }, s.opportunities.map(function (o) {
          return h('div', { class: 'opp' }, h('div', null, h('strong', null, o.service), ' ', h('span', { class: 'chip ' + (o.priority === 'high' ? 'high' : 'medium') }, o.priority)),
            h('div', { class: 'muted' }, o.pitch), o.evidence ? h('div', { class: 'fix' }, 'Seen on the site: ' + o.evidence) : null);
        }))) : null,
      s.proposal.length ? h('div', null, h('h4', null, 'Proposal outline'), h('ol', { class: 'plain' }, s.proposal.map(function (x) { return h('li', null, x); }))) : null);
  }

  // An illustration of what a better enquiry rate could be worth, from numbers typed in here. Nothing is sent anywhere or measured from the site.
  function roiCard() {
    var R = { roi: roiOf, DEFAULTS: ROI_DEFAULTS };
    var d = R.DEFAULTS;
    var fields = [['visitors', 'Visitors a month', d.visitors, 'people'], ['conversionPct', 'Visitors who enquire now', d.conversionPct, '%'], ['liftPct', 'Improvement in that rate', d.liftPct, '%'], ['closePct', 'Enquiries that become customers', d.closePct, '%'], ['saleValue', 'Average sale value', d.saleValue, '']];
    var inputs = {};
    var out = h('dl', { class: 'kv roi-out', 'aria-live': 'polite' });
    var money = function (n) { return n.toLocaleString(undefined, { maximumFractionDigits: 0 }); };
    function update() {
      var v = {}; Object.keys(inputs).forEach(function (k) { v[k] = inputs[k].value; });
      var r = R.roi(v);
      while (out.firstChild) out.removeChild(out.firstChild);
      [['Enquiries a month now', r.leadsNow.toFixed(1)], ['Enquiries a month after', r.leadsAfter.toFixed(1)], ['Extra customers a month', r.extraCustomers.toFixed(1)], ['Extra revenue a month', money(r.monthly)], ['Extra revenue a year', money(r.yearly)]].forEach(function (x, i) {
        out.appendChild(h('dt', null, x[0])); out.appendChild(h('dd', { class: i >= 3 ? 'roi-big' : '' }, x[1]));
      });
    }
    var grid = h('div', { class: 'roi-in' }, fields.map(function (f) {
      var el = h('input', { type: 'number', min: '0', step: 'any', value: String(f[2]), 'aria-label': f[1], oninput: update });
      inputs[f[0]] = el;
      return h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, f[1] + (f[3] ? ' (' + f[3] + ')' : '')), el);
    }));
    update();
    return h('div', { class: 'card noprint' }, h('h3', null, 'What a better enquiry rate could be worth'),
      h('p', { class: 'muted' }, 'An illustration for a conversation with the client, not a forecast. Change the numbers to the business’s own; the Excel file has the same sheet with live formulas.'), grid, out);
  }

  // Search performance from the client's own Search Console export. The file is read here in the browser and goes nowhere.
  function gscCard(r) {
    var G = Gsc;
    var base = String(r.host || '').replace(/^www\./, '').split('.')[0];
    var loc = r.categories.filter(function (c) { return c.id === 'local'; })[0];
    var bizName = loc && loc.data && typeof loc.data.name === 'string' ? loc.data.name.replace(/[,]/g, ' ').trim() : '';
    var words = [bizName, base].filter(function (x, i, a) { return x && /[a-z]{3}/i.test(x) && a.indexOf(x) === i; });
    var brand = h('input', { type: 'text', value: words.join(', '), 'aria-label': 'Words in the business name' });
    var out = h('div', { 'aria-live': 'polite' });
    var last = null;
    var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
    function table(title, rows, note) {
      if (!rows.length) return null;
      return h('div', null, h('h4', null, title), note ? h('p', { class: 'muted' }, note) : null,
        h('table', { class: 'pages' }, h('thead', null, h('tr', null, ['Search or page', 'Impressions', 'Clicks', 'CTR', 'Position'].map(function (x) { return h('th', null, x); }))),
          h('tbody', null, rows.map(function (x) { return h('tr', null, h('td', null, x.key), h('td', null, fmt(x.impressions)), h('td', null, fmt(x.clicks)), h('td', null, x.ctr + '%'), h('td', null, x.position === null ? '\u2013' : String(x.position))); }))));
    }
    function show(text) {
      while (out.firstChild) out.removeChild(out.firstChild);
      var a = G.analyze(text, brand.value.split(',').map(function (x) { return x.trim(); }));
      if (!a) { out.appendChild(h('p', { class: 'muted' }, 'That file does not look like a Search Console Queries or Pages export. It needs columns for Clicks and Impressions.')); return; }
      var t = a.totals;
      out.appendChild(h('dl', { class: 'kv' }, [['Clicks', fmt(t.clicks)], ['Impressions', fmt(t.impressions)], ['Average CTR', t.ctr + '%'], ['Average position', t.position === null ? '\u2013' : String(t.position)], ['Rows read', fmt(a.rowCount) + ' (' + a.kind + ')']].map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })));
      if (a.brandSplit) out.appendChild(h('p', null, a.brandSplit.brandShare === 0 ? 'No clicks come from searches that include the words above; check they match how people search for the business.' : 'About ' + a.brandSplit.brandShare + '% of clicks come from searches that include the business name. ' + (a.brandSplit.brandShare === 0 ? '' : a.brandSplit.brandShare >= 70 ? 'Most visitors already know the business; there is room to be found by people who do not.' : 'A healthy share of visitors found the business without knowing its name.')));
      [table('Close to the top of page one', a.quickWins, 'Positions 4 to 10. A better title, clearer page or a link or two can win these.'), table('Just off the first page', a.pageTwo, 'Positions 11 to 20, where few people look.'), table('Ranked well, clicked little', a.lowCtr, 'These earn well under half the usual clicks for their position, which usually points to a weak title or description.'), table('Most clicks', a.top)].forEach(function (x) { if (x) out.appendChild(x); });
    }
    var file = h('input', { type: 'file', accept: '.csv,text/csv', 'aria-label': 'Search Console export', onchange: function () {
      var f = file.files && file.files[0];
      if (!f) return;
      if (f.size > 5000000) { while (out.firstChild) out.removeChild(out.firstChild); out.appendChild(h('p', { class: 'muted' }, 'That file is over 5 MB. Export the top rows only.')); return; }
      var rd = new FileReader();
      rd.onload = function () { last = String(rd.result || ''); show(last); };
      rd.readAsText(f);
    } });
    brand.addEventListener('change', function () { if (last) show(last); });
    return h('div', { class: 'card noprint' }, h('h3', null, 'Search performance (Search Console export)'),
      h('p', { class: 'muted' }, 'In the client\u2019s Google Search Console open Performance, then Export, Download CSV, and choose the file here. It is read in this browser and not uploaded. Connecting Search Console directly needs the client to sign in to Google, which this service does not do.'),
      h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Words in the business name (comma separated)'), brand), h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Queries.csv or Pages.csv'), file), out);
  }

  // The business profile: what the audit collected, field by field, to check before reports or proposals are made. Each row says where it came from,
  // when, and whether it was found, looked for and not found, or could not be looked for.
  function profileCard(r) {
    var p = r.profile;
    if (!p) return null;
    function text(v) {
      if (v == null) return '';
      if (Array.isArray(v)) return v.map(text).filter(Boolean).join('; ');
      if (typeof v === 'object') {
        // Lists of things read best by their main word: a name, a question, some text, or a platform with its address.
        if (v.name) return String(v.name) + (v.website ? ' (' + v.website + ')' : '');
        if (v.question) return String(v.question);
        if (v.platform) return v.platform + (v.url ? ' (' + v.url + ')' : '');
        if (v.text) return String(v.text) + (v.url ? ' (' + v.url + ')' : '');
        if (v.url) return String(v.url);
        return Object.keys(v).map(function (k) { var t = text(v[k]); return t ? k + ': ' + t : ''; }).filter(Boolean).join(', ');
      }
      return String(v);
    }
    var rows = [
      ['Business name', p.identity.name], ['Description', p.identity.description], ['Industry', p.identity.industry], ['Public records', p.identity.registered],
      ['Locations', p.locations], ['Phone numbers', p.contact.phones], ['Emails', p.contact.emails], ['Opening hours', p.contact.hours],
      ['Services', p.offerings.services], ['Products', p.offerings.products], ['Published prices', p.offerings.prices], ['Special offers', p.offerings.offers],
      ['Logo', p.media.logo], ['Photographs', p.media.photos], ['Brand colours', p.media.brandColors], ['Fonts', p.media.fonts],
      ['Headlines', p.marketing.headlines], ['Calls to action', p.marketing.callsToAction], ['Booking links', p.marketing.bookingLinks], ['Purchase links', p.marketing.purchaseLinks],
      ['Testimonials', p.marketing.testimonials], ['Videos', p.marketing.videos], ['Frequently asked questions', p.marketing.faqs],
      ['Social profiles', p.digital.socialProfiles], ['Blog', p.digital.blog], ['Technology', p.digital.technology], ['Nearby competitors', p.competitors]
    ];
    var counts = { found: 0, not_found: 0, unavailable: 0 };
    rows.forEach(function (x) { counts[x[1].availability] = (counts[x[1].availability] || 0) + 1; });
    var label = { found: 'found', not_found: 'not found', unavailable: 'could not be checked' };
    return h('div', { class: 'card' }, h('h3', null, 'Business profile'),
      h('p', { class: 'muted' }, 'Check this before you make reports or a proposal. ' + counts.found + ' found, ' + counts.not_found + ' looked for and not found, ' + counts.unavailable + ' could not be checked. Collected ' + date(p.collectedAt) + '. Nothing is filled in from outside the audit.'),
      h('div', { class: 'tablewrap' }, h('table', { class: 'prof' },
        h('thead', null, h('tr', null, h('th', null, 'Item'), h('th', null, 'What was found'), h('th', null, 'Source'))),
        h('tbody', null, rows.map(function (x) {
          var f = x[1]; var v = f.value == null ? '' : text(f.value);
          var src = f.source && /^https?:\/\//i.test(f.source) ? h('a', { href: f.source, target: '_blank', rel: 'noopener noreferrer' }, f.source.replace(/^https?:\/\//i, '').slice(0, 40)) : (f.source || '');
          return h('tr', { class: f.availability === 'found' ? '' : 'prof-miss' }, h('th', { scope: 'row' }, x[0]),
            h('td', null, f.availability === 'found' ? v.slice(0, 300) : h('span', { class: 'muted' }, label[f.availability])), h('td', { class: 'muted' }, f.availability === 'found' ? src : ''));
        })))));
  }
  // Reports and downloads: the six reports (web page, Word, PowerPoint, Excel; PDF by printing the web page) and the combined package, with the agency's own name and
  // colour on the cover. The branding is kept in this browser only and sent as part of each download link; nothing is stored on the service.
  var REPORTS = [
    ['audit', 'Comprehensive Business Audit', 'Profile, branding, digital presence, strengths and weaknesses, evidence'],
    ['competitors', 'Competitor Intelligence Report', 'Nearby competitors compared on the measures both sides could read'],
    ['website', 'Website and Conversion Audit', 'Performance, mobile, SEO, accessibility, links, calls to action, screenshots'],
    ['opportunities', 'Marketing Opportunity Report', 'Brand, video, social, content, email, reputation, and the services that cover them'],
    ['plan', '90-Day Marketing Action Plan', 'Tasks for days 1 to 30, 31 to 60 and 61 to 90, each with a way to measure it'],
    ['proposal', 'Personalized Sales Proposal', 'What we found, what to do, package options and next steps'],
  ];
  function reportsCard(id) {
    var KEY = 'smartreports.agency';
    var saved = {};
    try { saved = JSON.parse(win.localStorage.getItem(KEY) || '{}') || {}; } catch (e) { saved = {}; }
    var fields = {
      agency: h('input', { type: 'text', maxlength: '80', placeholder: 'Your agency name', value: saved.agency || '', autocomplete: 'organization' }),
      contact: h('input', { type: 'text', maxlength: '160', placeholder: 'Email, phone or booking link', value: saved.contact || '' }),
      tagline: h('input', { type: 'text', maxlength: '100', placeholder: 'A short line under your name (optional)', value: saved.tagline || '' }),
      accent: h('input', { type: 'color', value: /^#[0-9a-f]{6}$/i.test(saved.accent || '') ? saved.accent : '#d9ff00', 'aria-label': 'Accent colour' }),
    };
    // The agency logo is kept on the service for this person only (a picture is too big for a link), checked and re-encoded there. The reports pick it up by themselves.
    var LOGO = ctx.api + '/agency/logo';
    var logoNote = h('p', { class: 'muted small', role: 'status' });
    var logoImg = h('img', { class: 'logo-prev', alt: 'Your agency logo', hidden: 'hidden' });
    var logoPick = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp', 'aria-label': 'Choose your agency logo', class: 'visually-hidden', id: 'sr-logo-file' });
    var logoRemove = h('button', { type: 'button', class: 'btn ghost', hidden: 'hidden' }, 'Remove logo');
    function showLogo(on) { if (on) { ctx.picture(logoImg, LOGO + '?t=' + Date.now()).then(function (ok) { if (ok) { logoImg.removeAttribute('hidden'); logoRemove.removeAttribute('hidden'); } }); } else { logoImg.setAttribute('hidden', 'hidden'); logoImg.removeAttribute('src'); logoRemove.setAttribute('hidden', 'hidden'); } }
    // The first look at the saved logo can arrive after the person has already uploaded or removed one; a late answer must not undo that.
    var logoGen = 0; var firstGen = logoGen;
    ctx.raw(LOGO + '?info=1', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : { has: false }; }).then(function (b) { if (firstGen === logoGen) showLogo(Boolean(b && b.has)); }).catch(function () { if (firstGen === logoGen) showLogo(false); });
    logoPick.addEventListener('change', function () {
      var f = logoPick.files && logoPick.files[0];
      if (!f) return;
      if (f.size > 300 * 1024) { logoNote.textContent = 'That file is too large. Use a logo under 300 KB.'; logoPick.value = ''; return; }
      logoNote.textContent = 'Checking the picture…';
      logoGen++;
      ctx.raw(LOGO, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream', Accept: 'application/json' }, body: f })
        .then(function (r) { return r.json().catch(function () { return {}; }).then(function (b) { return { ok: r.ok, b: b }; }); })
        .then(function (x) { if (x.ok) { showLogo(true); logoNote.textContent = 'Logo saved. It appears on the cover of every report you download.'; } else logoNote.textContent = (x.b && x.b.message) || 'That picture could not be used.'; })
        .catch(function () { logoNote.textContent = 'The logo could not be saved. Try again.'; })
        .then(function () { logoPick.value = ''; });
    });
    logoRemove.addEventListener('click', function () {
      logoGen++;
      ctx.raw(LOGO, { method: 'DELETE', headers: { Accept: 'application/json' } })
        .then(function (r) { if (r.ok) { showLogo(false); logoNote.textContent = 'Logo removed.'; } else logoNote.textContent = 'The logo could not be removed. Try again.'; })
        .catch(function () { logoNote.textContent = 'The logo could not be removed. Try again.'; });
    });
    function qs(view) {
      var q = [];
      ['agency', 'contact', 'tagline'].forEach(function (k) { var v = fields[k].value.trim(); if (v) q.push(k + '=' + encodeURIComponent(v)); });
      if (fields.accent.value && fields.accent.value !== '#d9ff00') q.push('accent=' + encodeURIComponent(fields.accent.value));
      if (view) q.push('view=1');
      return q.length ? '?' + q.join('&') : '';
    }
    var pdfLinks = [];
    function link(which, fmt, label, view) {
      var cls = view || fmt === 'pdf' ? 'btn primary' : 'btn ghost';
      var urlOf = function () { return API + '/' + id + '/reports/' + which + '.' + fmt + qs(view); };
      // "View" opens the web page in an inert frame inside the studio (it has its own Print button); the rest are fetched and saved as files.
      var a = view ? h('button', { class: cls, type: 'button', onclick: function () { fileNote.textContent = ''; ctx.viewPage(urlOf(), label === 'View' ? (which === 'all' ? 'Complete package' : (REPORTS.filter(function (x) { return x[0] === which; })[0] || [0, 'Report'])[1]) : label); } }, label) : fileBtn(label, cls, urlOf, 'report-' + which + '.' + fmt);
      // A real PDF is printed by the service's own browser. The button appears only when the service says it has one; otherwise the web page's Print button is the way.
      if (fmt === 'pdf') { a.setAttribute('hidden', 'hidden'); pdfLinks.push(a); }
      return a;
    }
    function row(which, title, about) {
      return h('div', { class: 'rep-row' }, h('div', null, h('strong', null, title), h('div', { class: 'muted small' }, about)),
        h('div', { class: 'actions' }, link(which, 'html', 'View', true), link(which, 'pdf', 'PDF'), link(which, 'docx', 'Word'), link(which, 'pptx', 'PowerPoint'), link(which, 'xlsx', 'Excel')));
    }
    function refresh() {
      try { win.localStorage.setItem(KEY, JSON.stringify({ agency: fields.agency.value, contact: fields.contact.value, tagline: fields.tagline.value, accent: fields.accent.value })); } catch (e) { /* private mode: it is just not remembered */ }
    }
    var card = h('div', { class: 'card noprint', id: 'sr-reports' }, h('h3', null, 'Reports and downloads'),
      h('p', { class: 'muted' }, 'Six reports from this one audit, each as a web page, PDF, Word, PowerPoint and Excel file, or all together as one package. If there is no PDF button, open the web page and press Print / save as PDF. Every statement is marked Verified (seen on the site, with its source and date), Recommendation (a suggestion) or Hypothetical (an illustration from numbers a person typed).'),
      h('div', { class: 'brand-grid' },
        h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Agency name on the cover'), fields.agency), h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Contact line'), fields.contact),
        h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Tagline'), fields.tagline), h('label', { class: 'roi-f' }, h('span', { class: 'muted' }, 'Accent colour'), fields.accent)),
      h('div', { class: 'logo-row' }, h('label', { class: 'btn primary', for: 'sr-logo-file' }, 'Choose agency logo'), logoPick, logoImg, logoRemove),
      logoNote,
      h('p', { class: 'muted small' }, 'Your name, contact line, tagline and colour stay in this browser and go into the files you download. Your logo (PNG, JPEG or WebP, 300 KB at most) is kept on this service for your account only, as a re-encoded copy, until you remove it. The business’s own colours are used on the reports when you leave the accent as it is.'),
      h('div', { class: 'rep-row all' }, h('div', null, h('strong', null, 'Complete package'), h('div', { class: 'muted small' }, 'All six reports in one file')),
        h('div', { class: 'actions' }, link('all', 'html', 'View', true), link('all', 'pdf', 'PDF'), link('all', 'docx', 'Word'), link('all', 'pptx', 'PowerPoint'), link('all', 'xlsx', 'Excel'))),
      REPORTS.map(function (x) { return row(x[0], x[1], x[2]); }),
      h('div', { class: 'rep-row' }, h('div', null, h('strong', null, 'Brand kit (detected from the site)'), h('div', { class: 'muted small' }, 'The business’s logo, colours, fonts, description and pictures as the website shows them. Not a brand guideline the business published.')),
        h('div', { class: 'actions' }, fileBtn('Web page', 'btn ghost', API + '/' + id + '/brand-kit.html', 'brand-kit.html'), fileBtn('JSON', 'btn ghost', API + '/' + id + '/brand-kit.json', 'brand-kit.json'))));
    Object.keys(fields).forEach(function (k) { fields[k].addEventListener('input', refresh); });
    ctx.raw(API + '/' + id + '/reports', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (b) { if (b && b.pdf) pdfLinks.forEach(function (a) { a.removeAttribute('hidden'); }); }).catch(function () { /* no PDF button: the web page still prints */ });
    return card;
  }
  // The sales proposal: services, packages, timeline and the return illustration, all editable and saved with the audit, and the sales words made from the findings.
  // Prices and every figure in the illustration are only what the person types; the audit never suggests one. The result is shown as hypothetical.
  // Direct actions: the two that live in this service (the video report, the outreach words in the proposal) are always offered; the ones that open another
  // SmartVideo studio appear only when the window that framed this page says it supports them. Nothing is sent until a button is pressed, and nothing is
  // created, published or sent by it: the studio opens with the business filled in and the person decides what happens next.
  function nextStepsCard(id) {
    var HOST = [['thumbnail', 'Create personalized thumbnail', 'Opens the thumbnail designer with this business filled in.'], ['video-page', 'Create video page', 'Opens Video Pages with the findings from this audit ready as copy for a draft page. You pick the design and add your own video or picture.'], ['practice', 'Practice sales pitch', 'Opens SmartSales AI with what this audit found.'], ['personalize', 'Personalize with this business', 'Opens Personalization with this business filled in. You add the picture or video.'], ['outreach', 'Start a Video Outreach campaign', 'Adds this business to your Video Outreach draft as a prospect. Nothing is sent.']];
    var note = h('span', { class: 'muted small', role: 'status' });
    var row = h('div', { class: 'row' });
    // The record is read once, so a button that needs something in it (Video Outreach needs the business email the website published) is only offered when it is there.
    var record = null;
    call('GET', API + '/' + id + '/handoff').then(function (r) { record = r; draw(); }).catch(function () { /* the buttons still fetch it when pressed */ });
    function draw() {
      row.textContent = '';
      row.appendChild(h('button', { class: 'btn primary', type: 'button', onclick: function () { ctx.go('video', { id: id }); } }, 'Create personalized video'));
      row.appendChild(h('button', { class: 'btn primary', type: 'button', onclick: function () { var el = app.querySelector('#sr-sales'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus({ preventScroll: true }); } else note.textContent = 'The proposal is still loading.'; } }, 'Create outreach message'));
      var have = ctx.actions();
      HOST.forEach(function (x) {
        if (have.indexOf(x[0]) < 0) return;
        if (x[0] === 'outreach' && !(record && record.business && record.business.email)) return;
        row.appendChild(h('button', { class: 'btn primary', type: 'button', title: x[2], onclick: function () {
          note.textContent = 'Opening…';
          call('GET', API + '/' + id + '/handoff').then(function (payload) { return ctx.send(x[0], payload); }).then(function (notice) { note.textContent = notice || ''; }).catch(function (e) { note.textContent = e.message; });
        } }, x[1]));
      });
    }
    draw();
    ctx.onActions(draw);
    return h('div', { class: 'card noprint' }, h('h3', null, 'Use this audit'), h('p', { class: 'muted small' }, 'Nothing is created, published or sent by these buttons. Each one opens the studio with this business filled in, and you decide what happens next.'), row, note);
  }

  function proposalCard(id) {
    var body = h('div', { class: 'pro-body' }, h('p', { class: 'muted' }, 'Loading…'));
    var state = null; var view = null; var dirty = false; var status = h('span', { class: 'muted small', role: 'status' });
    // The form state is a copy of the saved proposal, with the audit's own reasons and priorities put back beside each suggested service.
    function adopt(out) {
      view = out; state = JSON.parse(JSON.stringify(out.proposal));
      var d = {}; (out.defaults && out.defaults.services || []).forEach(function (x) { d[x.id] = x; });
      state.services.forEach(function (x) { if (d[x.id] && !x.custom) { x.basis = d[x.id].basis; x.priority = d[x.id].priority; } });
    }
    function agency() { var a = {}; try { a = JSON.parse(win.localStorage.getItem('smartreports.agency') || '{}') || {}; } catch (e) { a = {}; } return { name: a.agency || '', contact: a.contact || '' }; }
    function money(n, cur) { try { return new Intl.NumberFormat('en-US', { style: 'currency', currency: cur || 'USD', minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(n); } catch (e) { return String(n); } }
    var LATE = 'Saved, but you changed something while it was saving. Save again to include the latest change.';
    var late = false; // a change was typed while a save was in flight, so the saved copy is already behind
    function mark() { dirty = true; status.textContent = 'You have unsaved changes. Save to update the totals, the illustration and your downloads.'; }
    function label(text, el, cls) { return h('label', { class: 'roi-f ' + (cls || '') }, h('span', { class: 'muted' }, text), el); }
    function text(value, onChange, opts) {
      var el = h('input', Object.assign({ type: 'text', value: value == null ? '' : String(value), autocomplete: 'off' }, opts || {}));
      el.addEventListener('input', function () { onChange(el.value); mark(); });
      return el;
    }
    function area(value, onChange, rows, ph) {
      var el = h('textarea', { rows: String(rows || 2), placeholder: ph || '' }); el.value = value || '';
      el.addEventListener('input', function () { onChange(el.value); mark(); });
      return el;
    }
    function select(value, options, onChange) {
      var el = h('select', null, options.map(function (o) { return h('option', { value: o[0] }, o[1]); })); el.value = value;
      el.addEventListener('change', function () { onChange(el.value); mark(); });
      return el;
    }
    function servicesBlock() {
      var wrap = h('div', { class: 'pro-svcs' });
      state.services.forEach(function (s, i) {
        var inc = h('input', { type: 'checkbox' }); inc.checked = s.included !== false;
        inc.addEventListener('change', function () { s.included = inc.checked; mark(); });
        wrap.appendChild(h('div', { class: 'svc' },
          h('div', { class: 'svc-top' }, h('label', { class: 'chk' }, inc, h('span', null, 'Include')), s.custom ? h('span', { class: 'chip low' }, 'added by you') : h('span', { class: 'chip medium' }, s.priority ? s.priority + ' priority' : 'recommended'),
            h('button', { type: 'button', class: 'btn ghost small', onclick: function () { var gone = state.services.splice(i, 1)[0]; state.packages.forEach(function (p) { p.serviceIds = p.serviceIds.filter(function (x) { return x !== gone.id; }); }); mark(); draw(); } }, 'Remove')),
          h('div', { class: 'biz-grid' },
            label('Service name', text(s.name, function (v) { s.name = v; }, { maxlength: '80' })),
            label('Billing', select(s.billing, [['one-time', 'One-time'], ['monthly', 'Monthly']], function (v) { s.billing = v; })),
            label('Price (' + state.roi.currency + ')', text(s.price == null ? '' : s.price, function (v) { s.price = v === '' ? null : v; }, { inputmode: 'decimal', placeholder: 'Your price' }))),
          label('What it covers', area(s.description, function (v) { s.description = v; }, 2), 'wide'),
          label('Deliverables (one per line)', area((s.deliverables || []).join('\n'), function (v) { s.deliverables = v.split('\n'); }, 3), 'wide'),
          s.basis && s.basis.length ? h('div', { class: 'muted small' }, 'Because the audit found: ' + s.basis.join('; ')) : null));
      });
      wrap.appendChild(h('button', { type: 'button', class: 'btn ghost', onclick: function () {
        if (state.services.length >= 20) return;
        state.services.push({ id: 'custom-' + Math.random().toString(36).slice(2, 8), name: 'New service', description: '', deliverables: [], billing: 'one-time', price: null, included: true, custom: true }); mark(); draw();
      } }, 'Add a custom service'));
      return wrap;
    }
    function packagesBlock() {
      return h('div', { class: 'grid2 tight pro-pk' }, state.packages.map(function (p, pi) {
        var t = view && view.totals && view.totals[pi];
        return h('div', { class: 'pk card' },
          label('Package name', text(p.name, function (v) { p.name = v; }, { maxlength: '40' })), label('One line summary', text(p.summary, function (v) { p.summary = v; }, { maxlength: '200' })),
          h('div', { class: 'muted small' }, 'Includes'),
          state.services.length ? state.services.map(function (s) {
            var c = h('input', { type: 'checkbox' }); c.checked = p.serviceIds.indexOf(s.id) >= 0;
            c.addEventListener('change', function () { p.serviceIds = p.serviceIds.filter(function (x) { return x !== s.id; }); if (c.checked) p.serviceIds.push(s.id); mark(); });
            return h('label', { class: 'chk' }, c, h('span', null, s.name || '(unnamed)'));
          }) : h('div', { class: 'muted small' }, 'Add a service first.'),
          label('Extra deliverables (one per line)', area((p.extras || []).join('\n'), function (v) { p.extras = v.split('\n'); }, 2), 'wide'),
          t ? h('div', { class: 'pk-total' }, h('strong', null, 'One-time: '), t.oneTimeCount ? ((t.oneTime || !t.unpricedOneTime) ? money(t.oneTime, state.roi.currency) : '') + (t.unpricedOneTime ? (t.oneTime ? ' + ' : '') + 'price not set' : '') : '–', h('br'), h('strong', null, 'Monthly: '), t.monthlyCount ? ((t.monthly || !t.unpricedMonthly) ? money(t.monthly, state.roi.currency) : '') + (t.unpricedMonthly ? (t.monthly ? ' + ' : '') + 'price not set' : '') : '–') : null);
      }));
    }
    function roiBlock() {
      var r = view && view.roi; var rows = r && r.rows;
      var fields = (view && view.roiFields) || [];
      return h('div', null,
        h('div', { class: 'biz-grid' }, fields.map(function (f) {
          return label(f.label, text(state.roi[f.id] == null ? '' : state.roi[f.id], function (v) { state.roi[f.id] = v === '' ? null : v; }, { inputmode: 'decimal' }));
        }), label('Investment is paid', select(state.roi.period, [['month', 'Every month'], ['once', 'Once']], function (v) { state.roi.period = v; })),
          label('Currency', select(state.roi.currency, ((view && view.currencies) || ['USD']).map(function (c) { return [c, c]; }), function (v) { state.roi.currency = v; draw(); }))),
        h('ul', { class: 'muted small roi-help' }, fields.map(function (f) { return h('li', null, h('strong', null, f.label.replace(/ \(.*/, '') + ': '), f.help); })),
        r && r.status === 'ready' ? h('div', { class: 'roi-res' },
          h('p', null, h('span', { class: 'chip medium' }, 'Hypothetical'), ' An illustration from the numbers above, not a forecast. Results are not guaranteed.'),
          h('table', { class: 'rt' }, h('tbody', null, rows.results.map(function (x) { return h('tr', null, h('th', { scope: 'row' }, x[0]), h('td', null, x[1])); }))),
          (r.warnings || []).map(function (w) { return h('p', { class: 'muted small' }, w); }))
          : h('p', { class: 'muted small' }, r && r.status === 'incomplete' ? 'Still needed to show an illustration: ' + r.missing.map(function (m) { var f = fields.filter(function (x) { return x.id === m; })[0]; return f ? f.label : m; }).join('; ') + '.' : 'Nothing is shown until you fill in every number above, and nothing is filled in for you.'));
    }
    function timelineBlock() {
      var wrap = h('div', null);
      state.timeline.forEach(function (t, i) {
        wrap.appendChild(h('div', { class: 'tl-row' }, label('When', text(t.when, function (v) { t.when = v; }, { maxlength: '40' })), label('What happens', text(t.what, function (v) { t.what = v; }, { maxlength: '300' })),
          h('button', { type: 'button', class: 'btn ghost small', onclick: function () { state.timeline.splice(i, 1); mark(); draw(); } }, 'Remove')));
      });
      wrap.appendChild(h('button', { type: 'button', class: 'btn ghost', onclick: function () { if (state.timeline.length < 12) { state.timeline.push({ when: '', what: '' }); mark(); draw(); } } }, 'Add a stage'));
      return wrap;
    }
    function copyBtn(textFn) {
      var b = h('button', { type: 'button', class: 'btn ghost small' }, 'Copy');
      b.addEventListener('click', function () {
        var t = textFn(); var done = function () { b.textContent = 'Copied'; ctx.after(function () { b.textContent = 'Copy'; }, 1500); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { b.textContent = 'Press Ctrl+C'; }); else b.textContent = 'Not supported here';
      });
      return b;
    }
    function salesBlock() {
      var c = view && view.sales; if (!c) return null;
      function sec(title, kids, text) { return h('details', { class: 'sales-sec' }, h('summary', null, title), h('div', { class: 'sales-in' }, kids, copyBtn(function () { return text; }))); }
      var q = c.discoveryQuestions; var pitch = c.pitch; var sc = c.presentationScript; var ob = c.objections; var ve = c.videoScript;
      var a = agency(); var qs = '?agency=' + encodeURIComponent(a.name) + '&contact=' + encodeURIComponent(a.contact);
      return h('div', null,
        h('p', { class: 'muted small' }, 'Made from this audit only: its measured findings and your services. Replace the bracketed parts and check every line is still true before you use it.'),
        sec('Discovery call questions', h('ol', null, q.map(function (x) { return h('li', null, x.q, h('div', { class: 'muted small' }, 'Why ask: ' + x.why)); })), q.map(function (x, i) { return (i + 1) + '. ' + x.q; }).join('\n')),
        sec('Personalized sales pitch', [pitch.opening, pitch.problem, pitch.solution, pitch.close].map(function (t) { return h('p', null, t); }), [pitch.opening, pitch.problem, pitch.solution, pitch.close].join('\n\n')),
        sec('Audit presentation script', h('ol', null, sc.map(function (x) { return h('li', null, h('strong', null, x.step + ': '), x.say); })), sc.map(function (x, i) { return (i + 1) + '. ' + x.step + ': ' + x.say; }).join('\n')),
        sec('Objection handling', ob.map(function (x) { return h('p', null, h('strong', null, '“' + x.objection + '” '), x.response); }), ob.map(function (x) { return '"' + x.objection + '"\n' + x.response; }).join('\n\n')),
        sec('Personalized outreach email', [h('p', null, h('strong', null, 'Subject: '), c.outreachEmail.subject), h('pre', { class: 'pkg-pre' }, c.outreachEmail.body)], 'Subject: ' + c.outreachEmail.subject + '\n\n' + c.outreachEmail.body),
        sec('Follow-up email', [h('p', null, h('strong', null, 'Subject: '), c.followUpEmail.subject), h('pre', { class: 'pkg-pre' }, c.followUpEmail.body)], 'Subject: ' + c.followUpEmail.subject + '\n\n' + c.followUpEmail.body),
        sec('Personalized video script', h('ol', null, ve.map(function (x) { return h('li', null, h('strong', null, x.scene + ': '), x.say, h('div', { class: 'muted small' }, 'Show: ' + x.show)); })), ve.map(function (x, i) { return (i + 1) + '. ' + x.scene + '\nSay: ' + x.say + '\nShow: ' + x.show; }).join('\n\n')),
        h('div', { class: 'row' }, fileBtn('Download all as text', 'btn ghost', function () { var a2 = agency(); return API + '/' + id + '/sales.txt?agency=' + encodeURIComponent(a2.name) + '&contact=' + encodeURIComponent(a2.contact); }, 'sales-content.txt')));
    }
    function draw() {
      body.textContent = '';
      var save = h('button', { type: 'button', class: 'btn primary' }, 'Save and update');
      save.addEventListener('click', function () {
        save.disabled = true; status.textContent = 'Saving…';
        var sent = JSON.stringify(state);
        call('POST', API + '/' + id + '/proposal', { proposal: state, agency: agency() }).then(function (out) {
            // Anything typed while the request was in flight is newer than the saved copy: keep it, and say it still needs saving.
            if (JSON.stringify(state) === sent) { adopt(out); dirty = false; late = false; status.textContent = 'Saved. Your reports now use this proposal.'; }
            else { view = out; dirty = true; late = true; status.textContent = LATE; }
            draw();
          },
          function (e) { save.disabled = false; status.textContent = 'Not saved: ' + (e && e.message ? e.message : 'try again'); });
      });
      var reset = h('button', { type: 'button', class: 'btn ghost' }, 'Start again from the audit’s suggestions');
      reset.addEventListener('click', function () { state = JSON.parse(JSON.stringify(view.defaults)); mark(); draw(); });
      body.appendChild(h('div', null,
        h('div', { class: 'biz-grid' }, label('Prepared for (client name)', text(state.clientName, function (v) { state.clientName = v; }, { maxlength: '100' }))),
        h('h4', null, 'Services'), h('p', { class: 'muted small' }, 'These start from what the audit recommended. Rename them, change what they cover, set one-time or monthly and type your own prices. Prices start empty on purpose.'), servicesBlock(),
        h('h4', null, 'Package options (Good, Better, Best)'), packagesBlock(),
        h('h4', null, 'Implementation timeline'), timelineBlock(),
        h('h4', null, 'Return on investment illustration'), roiBlock(),
        h('h4', null, 'Notes and terms'), label('Shown at the end of the proposal (optional)', area(state.notes, function (v) { state.notes = v; }, 3), 'wide'),
        h('div', { class: 'row' }, save, reset, status),
        h('h4', { id: 'sr-sales', tabindex: '-1' }, 'Sales content'), salesBlock()));
      if (dirty) status.textContent = late ? LATE : 'You have unsaved changes. Save to update the totals, the illustration and your downloads.';
    }
    call('GET', API + '/' + id + '/proposal' + '?agency=' + encodeURIComponent(agency().name) + '&contact=' + encodeURIComponent(agency().contact)).then(function (out) { adopt(out); draw(); },
      function () { body.textContent = ''; body.appendChild(h('p', { class: 'muted' }, 'The proposal could not be loaded.')); });
    return h('div', { class: 'card noprint', id: 'sr-proposal' }, h('h3', null, 'Sales proposal'),
      h('p', { class: 'muted' }, 'Choose the services to sell, set your own prices, pick three package options and add the numbers for a return illustration. Everything saves with this audit and goes into Report 6, the Personalized Sales Proposal, in the downloads above.'), body);
  }
  // The marketing package: plans, SWOT, posts, emails and scripts made from this audit's findings (no model, no key). The preview loads on demand.
  function packageCard(id) {
    var body = h('div', { class: 'pkg-body' });
    var loaded = false;
    function list(items) { return h('ul', { class: 'pkg-list' }, items.map(function (t) { return h('li', null, t); })); }
    function section(title) { return h('details', { class: 'pkg-sec' }, h('summary', null, title), Array.prototype.slice.call(arguments, 1)); }
    function show(res) {
      var p = res.pkg;
      body.textContent = '';
      body.appendChild(h('p', { class: 'muted' }, 'Items marked suggestion are ideas to review and edit before they reach a client. Nothing here is a measured result unless it says finding.'));
      body.appendChild(section('30, 60 and 90 day plan', h('h4', null, 'Days 1 to 30'), list(p.plans.d30), h('h4', null, 'Days 31 to 60'), list(p.plans.d60), h('h4', null, 'Days 61 to 90'), list(p.plans.d90)));
      body.appendChild(section('Strengths, weaknesses, opportunities and risks', ['strengths', 'weaknesses', 'opportunities', 'threats'].map(function (k) {
        return [h('h4', null, ({ strengths: 'Strengths', weaknesses: 'Weaknesses', opportunities: 'Opportunities', threats: 'Risks' })[k]), list(p.swot[k].map(function (x) { return x.text + (x.basis === 'recommendation' ? ' (suggestion)' : ''); }))];
      })));
      body.appendChild(section('Proposal packages', p.proposal.packages.map(function (k) { return [h('h4', null, k.name + ' (' + k.cadence + ')'), h('p', { class: 'muted' }, k.summary), list(k.includes)]; })));
      body.appendChild(section('First week of posts (' + res.counts.socialPosts + ' in the zip)', list(p.social.slice(0, 7).map(function (x) { return 'Day ' + x.day + ', ' + x.channel + ' (' + x.theme + '): ' + x.text; }))));
      body.appendChild(section('Blog ideas (' + res.counts.blogIdeas + ')', list(p.blog.map(function (x) { return x.title; }))));
      body.appendChild(section('First outreach email', h('p', null, h('strong', null, p.emails.outreach.subject)), h('pre', { class: 'pkg-pre' }, p.emails.outreach.body)));
      body.appendChild(section('Sales scripts', h('p', null, p.sales.elevator), h('h4', null, 'Discovery questions'), list(p.sales.discovery), h('h4', null, 'Objections'), list(p.sales.objections.map(function (o) { return o.objection + ' ' + o.reply; }))));
    }
    function load(btn) {
      if (loaded) return;
      btn.disabled = true; btn.textContent = 'Loading…';
      call('GET', API + '/' + id + '/package').then(function (res) { loaded = true; btn.remove(); show(res); })
        .catch(function (e) { btn.disabled = false; btn.textContent = 'Preview the package'; body.textContent = e.message; });
    }
    var btn = h('button', { class: 'btn ghost', type: 'button', onclick: function () { load(btn); } }, 'Preview the package');
    return h('div', { class: 'card noprint' }, h('h3', null, 'Marketing package'),
      h('p', { class: 'muted' }, 'A 30, 60 and 90 day plan, SWOT, proposal packages, 30 post ideas, blog ideas, emails, video and sales scripts, picture cards, a brand kit and a QR code, made from this audit with no key.'),
      h('div', { class: 'actions' }, btn, fileBtn('Download the package (zip)', 'btn ghost', API + '/' + id + '/package.zip', 'marketing-package.zip')), body);
  }
  // Reads the summary aloud with the browser's own speech (free, no key). Some browsers use online voices; the page sends nothing itself.
  function listenButton(r) {
    if (!('speechSynthesis' in win) || typeof win.SpeechSynthesisUtterance !== 'function') return null;
    return h('button', { class: 'btn ghost', type: 'button', onclick: function () {
      var s = win.speechSynthesis; ctx.cleanup(function () { if (s.speaking) s.cancel(); });
      if (s.speaking) { s.cancel(); return; }
      var text = (r.summary && r.summary.headline) || '';
      ((r.priorityFixes || []).slice(0, 3)).forEach(function (f, i) { text += ' ' + ['First', 'Second', 'Third'][i] + ': ' + f.text; });
      if (text.trim()) s.speak(new win.SpeechSynthesisUtterance(text.slice(0, 1500)));
    } }, 'Listen');
  }
  // A titled group of cards. The eight groups are: New business audit (the form), Business overview, Competitors, Website and marketing findings,
  // Marketing opportunities, Reports and downloads, Sales proposal and Audit history (the list under the report). The jump bar links to them.
  function section(id, title, lede, items) {
    return h('section', { class: 'grp', id: id, 'aria-labelledby': id + '-h' }, h('h2', { class: 'grp-h', id: id + '-h' }, title), h('p', { class: 'muted grp-lede' }, lede), items);
  }
  // Smooth scrolling to a section. Pictures and cards further up the page finish loading while the page is moving, which shifts the target; once the move
  // ends, if the section is not where it should be (just under the bar), move to it once more, straight away. Only runs for a moment after the click.
  function goTo(t) {
    t.scrollIntoView({ behavior: 'smooth', block: 'start' });
    var fixed = false;
    function settle() {
      if (fixed) return; fixed = true;
      var top = t.getBoundingClientRect().top;
      if (top < 60 || top > 200) t.scrollIntoView({ behavior: 'auto', block: 'start' });
    }
    if ('onscrollend' in win) ctx.on(win, 'scrollend', settle, { once: true });
    ctx.after(settle, 2200);
  }
  function jumpBar() {
    var links = [['s-new', 'New audit'], ['s-overview', 'Overview'], ['s-competitors', 'Competitors'], ['s-findings', 'Findings'], ['s-opps', 'Opportunities'], ['s-reports', 'Reports'], ['s-proposal', 'Proposal'], ['s-history', 'History']];
    return h('nav', { class: 'jump noprint', 'aria-label': 'Sections of this audit' }, links.map(function (l) {
      return h('a', { href: '#' + l[0], onclick: function (e) { e.preventDefault(); var t = app.querySelector('#' + l[0]); if (t) { goTo(t); if (t.focus) { t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); } } } }, l[1]);
    }));
  }

  function report(r, id) {
    var top = r.priorityFixes || [];
    return h('section', { class: 'report' },
      h('div', { class: 'card hero' }, ring(r.overall, r.grade),
        h('div', { class: 'hero-t' }, h('h2', null, r.host), h('p', { class: 'muted' }, r.finalUrl),
          r.partial ? h('p', null, h('span', { class: 'chip medium' }, 'Provisional'), ' ', (r.missing || []).map(function (x) { return x.title; }).join(' and ') + ' could not be measured, so this score covers the other checks only.') : null,
          h('p', null, h('strong', null, r.counts.fail + ' problems'), ' and ', h('strong', null, r.counts.warn + ' improvements'), ' found. Audited ' + date(r.startedAt) + ' in ' + Math.round(r.durationMs / 1000) + ' seconds.'),
          h('div', { class: 'actions noprint' },
            h('button', { class: 'btn ghost', onclick: function () { ctx.printNode(app.querySelector('.report')); } }, 'Print / save as PDF'),
            h('button', { class: 'btn ghost', onclick: function () { download(r); } }, 'Download JSON'),
            [['docx', 'Word'], ['pptx', 'PowerPoint'], ['xlsx', 'Excel']].map(function (x) { return fileBtn(x[1], 'btn ghost', API + '/' + id + '/export.' + x[0], 'site-audit.' + x[0]); }),
            h('button', { class: 'btn ghost', type: 'button', onclick: function () { ctx.go('video', { id: id }); } }, 'Video report'), aiOn ? h('button', { class: 'btn ghost', type: 'button', onclick: function () { ctx.go('ai', { id: id }); } }, 'Browser AI (optional)') : null, listenButton(r)))),
      jumpBar(r),
      section('s-overview', 'Business overview', 'Who the business is, what the audit found overall, and the details read from the website.', [
      summaryCard(r),
      profileCard(r),
      h('div', { class: 'grid2' }, snapshot(r), palette(r))
      ]),
      section('s-competitors', 'Competitors', 'Nearby competitors, how they compare, and the public records and market context around the business.', [
      comparisonCard(r),
      footprintCards(r),
      h('p', { class: 'muted small' }, 'For a wider local picture, ', h('button', { class: 'link', type: 'button', onclick: function () { ctx.go('market', {}); } }, 'run a market scan'), ' for the same town and industry. Its figures then appear in the Competitor and Marketing opportunity reports.')
      ]),
      section('s-findings', 'Website and marketing findings', 'What to fix first, how each area scored, and every check behind it.', [
      top.length ? h('div', { class: 'card' }, h('h3', null, 'Fix these first'),
        h('ol', { class: 'fixes' }, top.slice(0, 8).map(function (f) {
          return h('li', null, h('span', { class: 'chip ' + f.impact }, f.impact), ' ', h('strong', null, f.categoryTitle + ': '), f.text, f.fix ? h('div', { class: 'fix' }, f.fix) : null);
        }))) : h('div', { class: 'card' }, h('h3', null, 'Nothing urgent to fix'), h('p', { class: 'muted' }, 'This site passes every check that needs no API key.')),
      bars(r),
      looks(r, id),
      changes(r, id),
      speed(r),
      gscCard(r),
      h('h3', { class: 'sect' }, 'Every check'),
      r.categories.map(category),
      h('div', { class: 'card' }, h('h3', null, 'Pages read'), h('table', { class: 'pages' },
        h('thead', null, h('tr', null, ['Page', 'Status', 'Size', 'Time'].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, r.pages.map(function (p) { return h('tr', null, h('td', null, p.title ? p.title + ' — ' : '', h('span', { class: 'muted' }, p.url)), h('td', null, String(p.status || p.error || '–')), h('td', null, Math.round(p.bytes / 1024) + ' KB'), h('td', null, p.ms + ' ms')); }))))
      ]),
      section('s-opps', 'Marketing opportunities', 'Recommended actions with their evidence, and the video and email opportunities found.', [
      recommendationsCard(r, id),
      opportunityCard(r)
      ]),
      section('s-reports', 'Reports and downloads', 'Use this audit in another studio, download the six reports, or take the whole package.', [
      nextStepsCard(id),
      reportsCard(id),
      packageCard(id)
      ]),
      section('s-proposal', 'Sales proposal', 'Choose services, set prices, and illustrate a return. Prices and figures are yours; nothing is assumed.', [
      proposalCard(id),
      roiCard()
      ]),
      h('div', { class: 'card notes' }, h('h3', null, 'How to read this'), r.notes.map(function (n) { return h('p', { class: 'muted' }, n); }),
        h('p', { class: 'muted' }, 'No API keys were used. Google reviews, competitor data and private analytics are not part of this audit; the Audits page covers those once its keys are set.'))
    );
  }

  function download(r) {
    ctx.saveText('site-audit-' + r.host + '.json', JSON.stringify(r, null, 2), 'application/json');
  }

  var out = h('div', { class: 'sr-out' });
  var status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  var input = h('input', { type: 'text', id: 'sr-url', placeholder: 'Enter a business website, e.g. acmeplumbing.com', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Website address' });
  var go = h('button', { class: 'btn primary', type: 'submit' }, 'Run free audit');
  var nameIn = h('input', { type: 'text', id: 'sr-biz-name', maxlength: '80', placeholder: 'Business name (optional)', autocomplete: 'off', 'aria-label': 'Business name' });
  var industryIn = h('select', { id: 'sr-biz-industry', 'aria-label': 'Industry' }, h('option', { value: '' }, 'Industry (worked out from the site)'));
  var placeIn = h('input', { type: 'text', id: 'sr-biz-place', maxlength: '100', placeholder: 'Town or area, e.g. Austin, Texas (optional)', autocomplete: 'off', 'aria-label': 'Town or area' });
  var radiusIn = h('select', { id: 'sr-biz-radius', 'aria-label': 'Search radius' }, [['', 'Radius 5 km'], ['2', '2 km'], ['5', '5 km'], ['10', '10 km'], ['25', '25 km']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  ctx.raw(ctx.api + '/market/industries', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (j) {
    (j.industries || []).forEach(function (i) { industryIn.appendChild(h('option', { value: i.tag }, i.plural.charAt(0).toUpperCase() + i.plural.slice(1))); });
  }).catch(function () { /* the list is optional */ });
  var history = h('div', { class: 'card noprint', id: 's-history' });

  var current = null; // the audit being waited for, so it can be cancelled
  var note = null; // a card shown above the report, such as "this is your earlier audit"
  function cancelButton() { return h('button', { class: 'link danger', type: 'button', onclick: function () { if (!current) return; var id = current; call('POST', API + '/' + id + '/cancel').then(function () {}).catch(function () {}); } }, 'Cancel'); }
  function setStatus(text, kind, progress) {
    status.className = 'status ' + (kind || '');
    status.textContent = '';
    if (!text) return;
    status.appendChild(h('span', null, text));
    if (typeof progress === 'number') { status.appendChild(doc.createTextNode(' ')); status.appendChild(cancelButton()); var bar = h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill' })); bar.firstChild.style.width = Math.round(progress * 100) + '%'; status.appendChild(bar); }
  }

  function poll(id) {
    ctx.clear(timer);
    call('GET', API + '/' + id).then(function (j) {
      if (j.status === 'done') { current = null; go.disabled = false; setStatus(''); out.textContent = ''; if (note) { out.appendChild(note); note = null; } out.appendChild(report(j.report, id)); ctx.sync('audit', { id: id }); loadHistory(); return; }
      if (j.status === 'error') { current = null; go.disabled = false; setStatus(j.error || 'The audit failed.', 'error'); loadHistory(); return; }
      if (j.status === 'cancelled') { current = null; go.disabled = false; setStatus('The audit was cancelled.'); loadHistory(); return; }
      current = id;
      setStatus(j.stage || 'Working…', '', j.progress || 0);
      timer = ctx.after(function () { poll(id); }, 1200);
    }).catch(function (e) { go.disabled = false; setStatus(e.message, 'error'); });
  }

  function open(id) { out.textContent = ''; go.disabled = true; setStatus('Loading…'); poll(id); }

  function loadHistory() {
    call('GET', API).then(function (j) {
      history.textContent = '';
      history.appendChild(h('h3', null, 'Recent audits'));
      if (!j.jobs.length) { history.appendChild(h('p', { class: 'muted' }, 'Audits you run appear here for 60 days.')); return; }
      history.appendChild(h('ul', { class: 'hist' }, j.jobs.map(function (x) {
        return h('li', null,
          h('button', { class: 'link', onclick: function () { open(x.id); } }, x.host || x.url),
          ' ', x.status === 'done' ? pill(x.overall, x.grade) : h('span', { class: 'chip ' + (x.status === 'error' ? 'high' : 'low') }, x.status),
          h('span', { class: 'muted' }, ' ' + date(x.createdAt)), ' ',
          x.status === 'done' || x.status === 'error' || x.status === 'cancelled' ? h('button', { class: 'link danger', onclick: function () { call('DELETE', API + '/' + x.id).then(loadHistory).catch(function () {}); }, 'aria-label': 'Delete audit of ' + (x.host || x.url) }, 'Delete') : null);
      })));
    }).catch(function () {});
  }

  function start(fresh) {
    var v = input.value.trim();
    out.textContent = ''; go.disabled = true; setStatus('Starting…');
    call('POST', API, { url: v, name: nameIn.value.trim(), industry: industryIn.value, place: placeIn.value.trim(), radiusKm: radiusIn.value ? Number(radiusIn.value) : undefined, fresh: fresh }).then(function (j) {
      note = null;
      if (j.cached) {
        note = (h('div', { class: 'card noprint' }, h('p', null, 'This is your audit from ' + date(j.cachedAt) + '. Audits of the same address are reused for a day. '),
          h('button', { class: 'btn ghost', type: 'button', onclick: function () { start(true); } }, 'Run a fresh audit')));
      }
      poll(j.id);
    }).catch(function (err) { go.disabled = false; setStatus(err.message, 'error'); });
  }
  var form = h('form', { class: 'card start noprint', id: 's-new', onsubmit: function (e) {
    e.preventDefault();
    var v = input.value.trim();
    if (!v) { setStatus('Enter a website address.', 'error'); return; }
    start(false);
  } },
    h('h1', null, 'New business audit'),
    h('p', { class: 'muted' }, 'Enter any business website. SmartReports reads its public pages and checks search visibility, security, accessibility, broken links, email setup, conversion, content, video and brand. No API keys needed.'),
    h('div', { class: 'row' }, input, go),
    h('div', { class: 'biz-grid' }, nameIn, industryIn, placeIn, radiusIn),
    h('p', { class: 'muted small' }, 'Only the website is needed. A business name, industry, area and radius help find nearby competitors on OpenStreetMap, which has no coverage in some areas.'), status);

  // The market scan (or a host studio) can open this screen with a website, a business name and a town; they only fill the boxes, the person still presses Audit.
  var P = ctx.params;
  var pre = P.get('audit') || P.get('url');
  if (pre && /^https?:\/\//i.test(pre) && pre.length <= 2048) input.value = pre;
  else if (pre && pre.length <= 2048 && /^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(\/\S*)?$/i.test(pre)) input.value = pre;
  var preName = P.get('name').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80); if (preName) nameIn.value = preName;
  var prePlace = P.get('place').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 100); if (prePlace) placeIn.value = prePlace;
  app.appendChild(form); app.appendChild(fileNote); app.appendChild(out); app.appendChild(history);
  loadHistory();
  var openId = P.get('id').toLowerCase();
  if (/^[a-f0-9]{32}$/.test(openId)) open(openId);
  return { destroy: function () { ctx.clear(timer); } };
}
