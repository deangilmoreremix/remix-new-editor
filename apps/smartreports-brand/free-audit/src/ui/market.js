// The market scan page. Everything the public sources say (business names, places, register entries) is untrusted, so the page is built with
// textContent and createElement only, never innerHTML.
(function () {
  'use strict';
  var BASE = '/_gate/free-audit';
  var API = BASE + '/api/market';
  var app = document.getElementById('app');
  var timer = null;

  function h(tag, props) {
    var el = document.createElement(tag);
    var kids = Array.prototype.slice.call(arguments, 2);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'class') el.className = props[k];
      else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), props[k]);
      else if (props[k] !== false && props[k] != null) el.setAttribute(k, props[k]);
    });
    kids.flat(Infinity).forEach(function (c) { if (c != null && c !== false) el.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return el;
  }
  function svg(tag, attrs) {
    var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.keys(attrs).forEach(function (k) { el.setAttribute(k, attrs[k]); });
    return el;
  }
  function call(method, url, body) {
    return fetch(url, {
      method: method, credentials: 'same-origin',
      headers: { 'X-Requested-With': 'smartreports', 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || 'Something went wrong.'); return j; }); });
  }
  var tone = function (n) { return n === null || n === undefined ? 'none' : n >= 65 ? 'good' : n >= 45 ? 'ok' : 'bad'; };
  var date = function (s) { try { return new Date(s).toLocaleString(); } catch (e) { return s; } };
  var num = function (n) { return n === null || n === undefined ? '–' : Number(n).toLocaleString('en-US'); };
  var money = function (n) { return n === null || n === undefined ? '–' : '$' + Math.round(n).toLocaleString('en-US'); };
  var pct = function (n) { return n === null || n === undefined ? '–' : (Math.round(n * 10) / 10) + '%'; };
  var dist = function (m) { return m === null || m === undefined ? '–' : m < 1000 ? m + ' m' : (m / 1000).toFixed(1) + ' km'; };
  var rows = function (list) { return list.filter(function (x) { return x[1] !== null && x[1] !== undefined && x[1] !== '' && x[1] !== '–'; }); };
  var kv = function (list) { var r = rows(list); return r.length ? h('dl', { class: 'kv' }, r.map(function (x) { return [h('dt', null, x[0]), h('dd', null, x[1])]; })) : null; };

  function ring(score, label) {
    var r = 54; var c = 2 * Math.PI * r; var color = tone(score) === 'good' ? '#22c55e' : tone(score) === 'ok' ? '#f59e0b' : '#ef4444';
    var fg = svg('circle', { class: 'ring-fg', cx: 70, cy: 70, r: r, stroke: color, 'stroke-dasharray': (c * score) / 100 + ' ' + c, transform: 'rotate(-90 70 70)' });
    var s = svg('svg', { class: 'ring', viewBox: '0 0 140 140', role: 'img', 'aria-label': 'Opportunity ' + score + ' out of 100, ' + label });
    s.appendChild(svg('circle', { class: 'ring-bg', cx: 70, cy: 70, r: r }));
    s.appendChild(fg);
    var t1 = svg('text', { class: 'ring-n', x: 70, y: 78, 'text-anchor': 'middle' }); t1.textContent = String(score); s.appendChild(t1);
    var t2 = svg('text', { class: 'ring-g', x: 70, y: 98, 'text-anchor': 'middle' }); t2.textContent = '/ 100'; s.appendChild(t2);
    return s;
  }

  // The competitor map: a square grid over the search circle, shaded by how many businesses each square holds, with every business as a dot
  // (orange when no website is listed) and the empty squares inside the circle outlined as gaps.
  function map(r) {
    var d = r.density; if (!d) return null;
    var W = 480; var n = d.n; var cell = W / n;
    var s = svg('svg', { class: 'mapbox', viewBox: '0 0 ' + W + ' ' + W, role: 'img', 'aria-label': 'Map of ' + r.industry.plural + ' within ' + r.radiusKm + ' kilometres, with the squares that list none outlined' });
    var max = Math.max.apply(null, d.cells.map(function (c) { return c.count; })) || 1;
    d.cells.forEach(function (c) { s.appendChild(svg('rect', { class: 'map-grid', x: c.c * cell, y: c.r * cell, width: cell, height: cell, 'fill-opacity': c.count ? 0.12 + 0.5 * (c.count / max) : 0 })); });
    s.appendChild(svg('circle', { class: 'map-ring', cx: W / 2, cy: W / 2, r: W / 2 - 1 }));
    d.gaps.slice(0, 40).forEach(function (g) { s.appendChild(svg('rect', { class: 'map-gap', x: g.c * cell + 3, y: g.r * cell + 3, width: cell - 6, height: cell - 6, rx: 4 })); });
    var latPerKm = 1 / 110.574; var lonPerKm = 1 / (111.32 * Math.max(0.2, Math.cos(r.place.lat * Math.PI / 180)));
    r.businesses.forEach(function (b) {
      if (typeof b.lat !== 'number' || typeof b.lon !== 'number') return;
      var x = W / 2 + ((b.lon - r.place.lon) / lonPerKm) * (W / (2 * r.radiusKm)); var y = W / 2 - ((b.lat - r.place.lat) / latPerKm) * (W / (2 * r.radiusKm));
      if (x < 0 || x > W || y < 0 || y > W) return;
      var dot = svg('circle', { class: 'map-biz' + (b.website ? '' : ' nosite'), cx: x.toFixed(1), cy: y.toFixed(1), r: 4.5 });
      var t = svg('title', {}); t.textContent = b.name + (b.website ? '' : ' (no website listed)'); dot.appendChild(t); s.appendChild(dot);
    });
    s.appendChild(svg('circle', { class: 'map-me', cx: W / 2, cy: W / 2, r: 6 }));
    return h('div', null, s, h('div', { class: 'legend' }, h('span', null, h('i', { class: 'l' }), 'Search centre'), h('span', null, h('i'), 'Has a website listed'), h('span', null, h('i', { class: 'o' }), 'No website listed'), h('span', null, '- - -  squares that list none')));
  }

  function bars(ages) {
    var labels = [['under18', 'Under 18'], ['age18to34', '18 to 34'], ['age35to54', '35 to 54'], ['age55to64', '55 to 64'], ['age65plus', '65 and over']];
    return h('div', null, labels.filter(function (l) { return ages && ages[l[0]] !== null && ages[l[0]] !== undefined; }).map(function (l) {
      var fill = h('div', { class: 'fill' }); fill.style.width = Math.min(100, ages[l[0]]) + '%';
      return h('div', { class: 'agebar' }, h('span', null, l[1]), h('div', { class: 'track' }, fill), h('span', { class: 'bn' }, pct(ages[l[0]])));
    }));
  }

  function vs(local, other, f) { return other === null || other === undefined || local === null || local === undefined ? '' : ' (' + f(other) + ' ' + 'US)'; }

  function demographics(r) {
    var d = r.demographics; if (!d) return null;
    if (d.place && !d.area) return h('div', { class: 'card' }, h('h3', null, 'The place'), kv([['City', d.place.place], ['Region', d.place.region], ['Country', d.place.country], ['Population', num(d.place.population)], ['Time zone', d.place.timezone]]), h('p', { class: 'muted' }, 'Source: GeoNames.'));
    var a = d.area; var n = d.nation || {}; var p = d.power || {};
    var list = kv([
      ['Area', a.name], ['Residents', num(a.population)], ['Households', num(a.households)], ['Median age', a.medianAge === null ? null : String(a.medianAge)],
      ['Median household income', money(a.medianIncome) + vs(a.medianIncome, n.medianIncome, money)], ['Income per person', money(a.perCapitaIncome) + vs(a.perCapitaIncome, n.perCapitaIncome, money)],
      ['Median home value', money(a.medianHomeValue) + vs(a.medianHomeValue, n.medianHomeValue, money)], ['People with a degree (bachelor’s or higher)', a.bachelorsPct === null ? null : pct(a.bachelorsPct) + vs(a.bachelorsPct, n.bachelorsPct, pct)],
      ['Below the poverty line', a.povertyPct === null ? null : pct(a.povertyPct) + vs(a.povertyPct, n.povertyPct, pct)], ['Homes that are owner-occupied', pct(a.ownerPct)],
    ]);
    return h('div', { class: 'card' }, h('h3', null, 'Who lives here'), list,
      a.ages ? h('div', null, h('h4', null, 'Age mix'), bars(a.ages)) : null,
      p.incomePerHeadIndex !== null && p.incomePerHeadIndex !== undefined ? h('p', null, h('strong', null, 'Purchasing power: '), 'income per person is ' + p.incomePerHeadIndex + '% of the US figure' + (p.householdIncomeIndex ? ', household income ' + p.householdIncomeIndex + '%' : '') + (p.totalResidentIncome ? '. Residents earn roughly ' + money(p.totalResidentIncome) + ' a year in total.' : '.')) : null,
      h('p', { class: 'muted' }, 'Source: US Census Bureau, American Community Survey ' + a.year + ' 5-year estimates (' + (d.state && d.state.name ? d.state.name + ' and the ' : '') + 'US figures shown for comparison).'));
  }

  function industry(r) {
    var s = r.saturation; var g = r.growth; if (!s && !g) return null;
    return h('div', { class: 'card' }, h('h3', null, 'How crowded and how healthy the industry is'),
      s ? kv([
        ['Businesses in the county (Census)', num(s.county.establishments)], ['Employees', num(s.county.employees)], ['Average pay per employee', money(s.county.payPerEmployee)],
        ['Businesses per 10,000 residents', s.perTenK === null ? null : String(s.perTenK) + (s.statePerTenK !== null ? ' (state ' + s.statePerTenK + ')' : '')],
        ['Compared with the state', s.ratio === null ? null : s.ratio.toFixed(2) + ' times' + (s.ratio < 0.8 ? ' — fewer than average' : s.ratio > 1.25 ? ' — more crowded than average' : ' — about average')],
      ]) : null,
      g ? kv([['Latest year (BLS)', g.year], ['Private firms', num(g.establishments) + (g.establishmentsChangePct !== null ? ' (' + (g.establishmentsChangePct >= 0 ? '+' : '') + pct(g.establishmentsChangePct) + ' on the year)' : '')], ['Employment', num(g.employees) + (g.employmentChangePct !== null ? ' (' + (g.employmentChangePct >= 0 ? '+' : '') + pct(g.employmentChangePct) + ')' : '')], ['Average weekly wage', money(g.weeklyWage) + (g.wageChangePct !== null ? ' (' + (g.wageChangePct >= 0 ? '+' : '') + pct(g.wageChangePct) + ')' : '')]]) : null,
      h('p', { class: 'muted' }, 'Sources: Census County Business Patterns' + (s ? ' ' + s.county.year : '') + ' (industry code ' + (s ? s.county.naics : g.naics) + '), BLS Quarterly Census of Employment and Wages.'));
  }

  function economy(r) {
    var e = r.economy; if (!e) return null;
    var list = [];
    if (e.unemployment && e.unemployment.county) list.push(['County unemployment rate', e.unemployment.county.rate + '% (' + e.unemployment.county.month + (e.unemployment.county.yearAgo !== null ? ', ' + e.unemployment.county.yearAgo + '% a year earlier' : '') + ')']);
    if (e.unemployment && e.unemployment.nation) list.push(['US unemployment rate', e.unemployment.nation.rate + '% (' + e.unemployment.nation.month + ')']);
    (e.fred || []).forEach(function (f) { list.push([f.label, f.value + (f.unit || '') + ' (' + f.date + ')']); });
    return list.length ? h('div', { class: 'card' }, h('h3', null, 'Local economy'), kv(list), h('p', { class: 'muted' }, 'Sources: BLS Local Area Unemployment Statistics' + ((e.fred || []).length ? ' and the St. Louis Fed (FRED)' : '') + '.')) : null;
  }

  function identity(r) {
    if (!r.identity || !r.identity.length) return null;
    return h('div', { class: 'card' }, h('h3', null, 'Who the business is, on public registers'), r.identity.map(function (x) {
      if (x.source === 'Wikidata') return h('div', null, h('h4', null, 'Wikidata: ' + x.label), kv([['About', x.description], ['Kind', (x.types || []).join(', ')], ['Industry', (x.industries || []).join(', ')], ['Founded', x.founded], ['Headquarters', (x.headquarters || []).join(', ')], ['Parent company', (x.parents || []).join(', ')], ['Subsidiaries', (x.subsidiaries || []).join(', ')], ['Employees', num(x.employees)], ['Revenue', x.revenue ? money(x.revenue) : null]]));
      if (x.source === 'GLEIF') return h('div', null, h('h4', null, 'Legal entity register (GLEIF): ' + x.name), kv([['Status', x.status], ['Registration', x.registrationStatus], ['Jurisdiction', x.jurisdiction], ['Legal form code', x.legalForm], ['Based in', [x.city, x.region, x.country].filter(Boolean).join(', ')], ['First registered', x.registeredAt ? x.registeredAt.slice(0, 10) : null], ['Renewal due', x.renewalDue ? x.renewalDue.slice(0, 10) : null]]));
      return h('div', null, h('h4', null, 'SEC filings: ' + x.name), kv([['Ticker', (x.tickers || []).join(', ')], ['Exchange', (x.exchanges || []).join(', ')], ['Industry', x.industry], ['Revenue', x.revenue ? money(x.revenue.value) + ' (year ending ' + x.revenue.end + ')' : null], ['Net income', x.netIncome ? money(x.netIncome.value) : null], ['Total assets', x.assets ? money(x.assets.value) : null], ['Recent filings', (x.filings || []).map(function (f) { return f.form + ' ' + f.date; }).join(', ')]]));
    }), h('p', { class: 'muted' }, 'Sources: Wikidata, the GLEIF legal entity register and SEC EDGAR. Small businesses are usually not on these.'));
  }

  function businesses(r) {
    if (!r.businesses.length) return null;
    var show = r.businesses.slice(0, 40);
    return h('div', { class: 'card' }, h('h3', null, r.businesses.length + ' ' + r.industry.plural + ' listed within ' + r.radiusKm + ' km'),
      h('p', { class: 'muted' }, r.businesses.filter(function (b) { return !b.website; }).length + ' list no website. The nearest ' + show.length + ' are below; the download has all of them.'),
      h('table', { class: 'pages' }, h('thead', null, h('tr', null, ['Business', 'Distance', 'Website', 'Phone', ''].map(function (x) { return h('th', null, x); }))),
        h('tbody', null, show.map(function (b) {
          var ok = /^https?:\/\//i.test(b.website);
          return h('tr', null, h('td', null, b.name), h('td', null, dist(b.distanceM)), h('td', null, ok ? h('span', { class: 'muted' }, b.website.replace(/^https?:\/\//i, '').slice(0, 40)) : h('span', { class: 'chip medium' }, 'none listed')), h('td', null, b.phone || '–'),
            h('td', null, ok ? h('a', { href: BASE + '?url=' + encodeURIComponent(b.website), class: 'noprint' }, 'Audit site') : null));
        }))));
  }

  function report(r, id) {
    var o = r.opportunity;
    return h('div', { class: 'out' },
      h('div', { class: 'card hero' }, o.scored ? ring(o.score, o.label) : null,
        h('div', { class: 'hero-t' }, h('h2', null, r.industry.plural.charAt(0).toUpperCase() + r.industry.plural.slice(1) + ' near ' + r.place.short), h('p', { class: 'muted' }, r.place.label),
          h('p', null, h('span', { class: 'pill ' + tone(o.score) }, o.label), ' ', h('span', { class: 'muted' }, o.scored ? 'An indicator built from the factors below, not a forecast.' : 'Too little public data to move the score from the middle.')),
          h('div', { class: 'actions noprint' }, h('button', { class: 'btn ghost', onclick: function () { window.print(); } }, 'Print / save as PDF'),
            h('a', { class: 'btn ghost', href: API + '/' + id + '/prospects.csv', download: 'smartreports-prospects.csv' }, 'Download prospect list (CSV)'),
            h('button', { class: 'btn ghost', onclick: function () { var a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })), download: 'smartreports-market-scan.json' }); document.body.appendChild(a); a.click(); a.remove(); } }, 'Download JSON')))),
      o.factors.length ? h('div', { class: 'card' }, h('h3', null, 'Why this score'), h('ul', { class: 'plain' }, o.factors.map(function (f) { return h('li', null, h('span', { class: 'pts ' + (f.points > 0 ? 'up' : 'down') }, (f.points > 0 ? '+' : '') + f.points), ' ', h('strong', null, f.label + '. '), f.note); }))) : null,
      h('div', { class: 'card' }, h('h3', null, 'What to do with this'), h('ul', { class: 'plain' }, r.recommendations.map(function (x) { return h('li', null, h('strong', null, x.area + ': '), x.text); }))),
      r.density ? h('div', { class: 'card' }, h('h3', null, 'Competitor map'), h('p', { class: 'muted' }, (r.density.truncated ? 'At least ' : '') + r.density.count + ' listed in ' + r.density.areaKm2 + ' km² (' + (r.density.truncated ? 'at least ' : '') + r.density.perKm2 + ' per km²). ' + (r.density.truncated ? 'Too many to place on the map, so empty squares are not shown; use a smaller radius.' : r.density.gaps.length ? r.density.gaps.length + ' squares inside the circle list none; the nearest is about ' + r.density.gaps[0].distanceKm + ' km ' + r.density.gaps[0].direction + ' of the centre.' : 'Every square inside the circle has at least one.')), map(r)) : null,
      businesses(r), demographics(r), industry(r), economy(r), identity(r),
      h('div', { class: 'card notes' }, h('h3', null, 'How to read this'), r.notes.map(function (n) { return h('p', { class: 'muted' }, n); }),
        r.skipped.length ? h('p', { class: 'muted' }, 'Sources that could not be reached and were skipped: ' + r.skipped.map(function (x) { return x.split(':')[0]; }).join(', ') + '.') : null,
        h('p', { class: 'muted' }, 'Generated ' + date(r.startedAt) + ' from public data: OpenStreetMap, US Census Bureau, Bureau of Labor Statistics, Wikidata, GLEIF and SEC EDGAR.')));
  }

  var status = h('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  var out = h('div', { class: 'out' });
  var history = h('div', { class: 'card noprint' });
  var place = h('input', { type: 'text', id: 'm-place', name: 'place', placeholder: 'Austin, Texas', maxlength: '160', autocomplete: 'off', required: 'required' });
  var kind = h('select', { id: 'm-kind', name: 'industry' }, h('option', { value: '' }, 'Loading…'));
  var radius = h('select', { id: 'm-radius', name: 'radiusKm' }, [2, 5, 10, 25].map(function (k) { return h('option', { value: String(k), selected: k === 5 ? 'selected' : false }, k + ' km'); }));
  var biz = h('input', { type: 'text', id: 'm-biz', name: 'business', placeholder: 'Optional: a business to look up on public registers', maxlength: '100', autocomplete: 'off' });
  var go = h('button', { class: 'btn primary', type: 'submit' }, 'Scan the market');

  function setStatus(text, kindName, progress) {
    status.textContent = ''; status.className = 'status' + (kindName ? ' ' + kindName : '');
    if (!text) return;
    status.appendChild(h('span', null, text));
    if (typeof progress === 'number') { var bar = h('div', { class: 'bar-track' }, h('div', { class: 'bar-fill' })); bar.firstChild.style.width = Math.round(progress * 100) + '%'; status.appendChild(bar); }
  }

  function poll(id) {
    clearTimeout(timer);
    call('GET', API + '/' + id).then(function (j) {
      if (j.status === 'done') { go.disabled = false; setStatus(''); out.textContent = ''; out.appendChild(report(j.report, id)); location.hash = id; loadHistory(); return; }
      if (j.status === 'error') { go.disabled = false; setStatus(j.error || 'The scan failed.', 'error'); loadHistory(); return; }
      setStatus(j.stage || 'Working…', '', j.progress || 0);
      timer = setTimeout(function () { poll(id); }, 1500);
    }).catch(function (e) { go.disabled = false; setStatus(e.message, 'error'); });
  }
  function open(id) { out.textContent = ''; go.disabled = true; setStatus('Loading…'); poll(id); }

  function loadHistory() {
    call('GET', API).then(function (j) {
      history.textContent = '';
      history.appendChild(h('h3', null, 'Recent scans'));
      if (!j.jobs.length) { history.appendChild(h('p', { class: 'muted' }, 'Scans you run appear here for 60 days.')); return; }
      history.appendChild(h('ul', { class: 'hist' }, j.jobs.map(function (x) {
        return h('li', null, h('button', { class: 'link', onclick: function () { open(x.id); } }, x.industry + ' near ' + x.place + ' (' + x.radiusKm + ' km)'), ' ',
          x.status === 'done' && x.score !== null ? h('span', { class: 'pill ' + tone(x.score) }, x.score + ' · ' + x.label) : h('span', { class: 'chip ' + (x.status === 'error' ? 'high' : 'low') }, x.status),
          h('span', { class: 'muted' }, ' ' + date(x.createdAt)), ' ',
          x.status === 'done' || x.status === 'error' ? h('button', { class: 'link danger', 'aria-label': 'Delete this scan', onclick: function () { call('DELETE', API + '/' + x.id).then(loadHistory).catch(function () {}); } }, 'Delete') : null);
      })));
    }).catch(function () {});
  }

  var form = h('form', { class: 'card start noprint', onsubmit: function (e) {
    e.preventDefault();
    if (!kind.value) { setStatus('Choose a kind of business.', 'error'); return; }
    out.textContent = ''; go.disabled = true; setStatus('Starting…');
    call('POST', API, { place: place.value.trim(), industry: kind.value, radiusKm: Number(radius.value), business: biz.value.trim() }).then(function (j) { poll(j.id); }).catch(function (err) { go.disabled = false; setStatus(err.message, 'error'); });
  } },
    h('h1', null, 'Market scan'),
    h('p', { class: 'muted' }, 'Pick a town and a kind of business. SmartReports lists the local competitors, shows where the map has gaps, finds businesses with no website, and adds the area’s demographics, how crowded the industry is, local wages and unemployment. It uses free public data (OpenStreetMap, the US Census, the Bureau of Labor Statistics) and needs no keys.'),
    h('div', { class: 'mform' },
      h('label', { for: 'm-place' }, 'Town or address', place), h('label', { for: 'm-kind' }, 'Kind of business', kind), h('label', { for: 'm-radius' }, 'Radius', radius), h('label', { for: 'm-biz' }, 'Business to look up (optional)', biz),
      h('div', null, go)), status);

  call('GET', API + '/industries').then(function (j) {
    kind.textContent = '';
    kind.appendChild(h('option', { value: '' }, 'Choose…'));
    j.industries.forEach(function (x) { kind.appendChild(h('option', { value: x.tag }, x.plural.charAt(0).toUpperCase() + x.plural.slice(1))); });
  }).catch(function () { kind.textContent = ''; kind.appendChild(h('option', { value: '' }, 'Could not load the list')); });

  app.appendChild(form); app.appendChild(out); app.appendChild(history);
  loadHistory();
  if (/^#[a-f0-9]{32}$/.test(location.hash)) open(location.hash.slice(1));
})();
