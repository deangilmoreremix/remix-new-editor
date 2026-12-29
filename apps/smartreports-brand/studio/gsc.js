// Search performance from a Google Search Console export. A person downloads the Queries or Pages table from the client's own Search Console
// (Performance > Export > Download CSV) and drops it on the report; it is read in this browser and never sent anywhere. This takes the place of
// the Search Console API, which needs the client to sign in to Google with an approved OAuth app.
(function (root) {
  'use strict';
  var MAX_ROWS = 50000;
  // Roughly how often a result gets clicked at each position; used only to flag results that earn clearly less than usual.
  var EXPECTED_CTR = { 1: 28, 2: 15, 3: 11, 4: 8, 5: 6, 6: 5, 7: 4, 8: 3, 9: 2.5, 10: 2 };

  /** CSV text to rows of cells: quotes, doubled quotes, a leading byte-order mark, and comma, semicolon or tab separators. */
  function parseCsv(text) {
    var s = String(text || '').replace(/^\uFEFF/, '');
    var first = s.split(/\r?\n/, 1)[0] || '';
    var sep = [',', ';', '\t'].map(function (c) { return [c, first.split(c).length]; }).sort(function (a, b) { return b[1] - a[1]; })[0][0];
    var rows = [], row = [], cell = '', quoted = false;
    for (var i = 0; i < s.length && rows.length <= MAX_ROWS; i++) {
      var ch = s[i];
      if (quoted) {
        if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch;
      } else if (ch === '"') quoted = true;
      else if (ch === sep) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i++; row.push(cell); cell = ''; if (row.some(function (c) { return c !== ''; })) rows.push(row); row = []; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); if (row.some(function (c) { return c !== ''; })) rows.push(row); }
    return rows;
  }

  // "1,234" is a thousand; "12,5" (semicolon files from some locales) is a decimal.
  var number = function (v) { var t = String(v).replace(/\s/g, ''); if (t === '') return null; t = /^-?\d+,\d{1,2}%?$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, ''); var n = Number(t.replace('%', '')); return isFinite(n) ? n : null; };
  var pct = number;
  var round = function (n, d) { var f = Math.pow(10, d); return Math.round(n * f) / f; };

  /**
   * csv: the exported text. brand: words that mean the business's own name (for splitting brand from other searches).
   * Returns null when the file is not a Search Console table.
   */
  function analyze(csv, brand) {
    var table = parseCsv(csv);
    if (table.length < 2) return null;
    var head = table[0].map(function (c) { return String(c).trim().toLowerCase(); });
    var col = function (re) { for (var i = 0; i < head.length; i++) if (re.test(head[i])) return i; return -1; };
    var iKey = 0, iClicks = col(/^(clicks|klicks|clics)/), iImp = col(/^(impressions|impressionen)/), iCtr = col(/^ctr/), iPos = col(/^(average )?position|^pos/);
    if (iClicks < 0 || iImp < 0) return null;
    var kind = /page|url|seite|pagina|página/.test(head[0]) ? 'pages' : /quer|search|keyword|suche|requ|consult/.test(head[0]) ? 'queries' : 'queries';
    var words = (brand || []).map(function (w) { return String(w).trim().toLowerCase(); }).filter(function (w) { return w.length >= 3; });
    var rows = [];
    for (var r = 1; r < table.length; r++) {
      var c = table[r];
      var clicks = number(c[iClicks]), imps = number(c[iImp]);
      if (clicks === null || imps === null || !c[iKey]) continue;
      var ctr = iCtr >= 0 ? pct(c[iCtr]) : null;
      if (ctr === null) ctr = imps ? (clicks / imps) * 100 : 0;
      var pos = iPos >= 0 ? number(c[iPos]) : null;
      var key = String(c[iKey]).slice(0, 300);
      rows.push({ key: key, clicks: clicks, impressions: imps, ctr: ctr, position: pos, brand: kind === 'queries' && words.some(function (w) { return key.toLowerCase().indexOf(w) >= 0; }) });
    }
    if (!rows.length) return null;
    var clicks = 0, imps = 0, posW = 0, posN = 0;
    rows.forEach(function (x) { clicks += x.clicks; imps += x.impressions; if (x.position !== null) { posW += x.position * x.impressions; posN += x.impressions; } });
    var by = function (fn, key) { return rows.filter(fn).sort(function (a, b) { return b[key] - a[key]; }); };
    var mini = function (x) { return { key: x.key, clicks: x.clicks, impressions: x.impressions, ctr: round(x.ctr, 1), position: x.position === null ? null : round(x.position, 1) }; };
    var out = {
      kind: kind, rowCount: rows.length,
      totals: { clicks: clicks, impressions: imps, ctr: imps ? round((clicks / imps) * 100, 2) : 0, position: posN ? round(posW / posN, 1) : null },
      top: rows.slice().sort(function (a, b) { return b.clicks - a.clicks; }).slice(0, 10).map(mini),
      // Close to the first page's top: a small push could win clicks.
      quickWins: by(function (x) { return x.position !== null && x.position > 3 && x.position <= 10 && x.impressions >= 20; }, 'impressions').slice(0, 10).map(mini),
      // Just off the first page, where almost nobody looks.
      pageTwo: by(function (x) { return x.position !== null && x.position > 10 && x.position <= 20 && x.impressions >= 20; }, 'impressions').slice(0, 10).map(mini),
      // Ranked well but clicked far less than usual: a weak title or description.
      lowCtr: by(function (x) { var e = x.position !== null ? EXPECTED_CTR[Math.round(x.position)] : null; return e && x.impressions >= 50 && x.ctr < e * 0.5; }, 'impressions').slice(0, 10).map(mini),
      brandSplit: null,
    };
    if (kind === 'queries' && words.length) {
      var b = { clicks: 0, impressions: 0, queries: 0 }, n = { clicks: 0, impressions: 0, queries: 0 };
      rows.forEach(function (x) { var t = x.brand ? b : n; t.clicks += x.clicks; t.impressions += x.impressions; t.queries++; });
      out.brandSplit = { brand: b, other: n, brandShare: clicks ? round((b.clicks / clicks) * 100, 0) : 0 };
    }
    return out;
  }

  root.SmartGsc = { parseCsv: parseCsv, analyze: analyze };
})(typeof globalThis !== 'undefined' ? globalThis : this);
