// The optional Browser AI page. Off by default: nothing is downloaded until a person presses a filled button and then confirms the size. A model runs in this tab only;
// what it writes is checked here and again on the server, is always labelled, and reaches the reports only if the person presses "Add to reports".
import { AiError, createRunner, detectHardware } from './core.mjs';

(function () {
  'use strict';
  var BASE = '/_gate/free-audit';
  var id = (new URLSearchParams(location.search).get('id') || '').toLowerCase();
  var app = document.getElementById('app');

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
  function call(method, url, body) {
    return fetch(url, { method: method, credentials: 'same-origin', headers: { 'X-Requested-With': 'smartreports', 'Content-Type': 'application/json', Accept: 'application/json' }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.message || 'Something went wrong.'); return j; }); });
  }
  var mb = function (n) { return n >= 1000 ? (n / 1000).toFixed(1) + ' GB' : n + ' MB'; };
  var pct = function (x) { return Math.round(x * 100) + '%'; };
  var TONE = { POSITIVE: 'Positive', NEGATIVE: 'Negative', UNCLEAR: 'Unclear' };

  if (!/^[a-f0-9]{32}$/.test(id)) { app.textContent = ''; app.appendChild(h('p', { class: 'ai-err' }, 'Open this page from a finished audit.')); return; }

  var cfg; var data; var hw; var runner; var ctl = null;
  var st = { sentiment: [], summary: null, why: null, busy: null, progress: null, text: '', err: null, confirm: null, models: {} };

  function loadEngine(model, opts) {
    var file = model.engine === 'webllm' ? 'engine-webllm.js' : 'engine-transformers.js';
    return import(BASE + '/ai/' + file).then(function (m) { return m.load(model, { host: cfg.base, wasmBase: cfg.wasmBase, onProgress: opts.onProgress, signal: opts.signal }); });
  }

  function stop() { if (ctl) ctl.abort(); }
  function begin(label) { ctl = new AbortController(); st.busy = label; st.progress = null; st.text = ''; st.err = null; draw(); return ctl.signal; }
  function finish() { st.busy = null; st.progress = null; ctl = null; draw(); }
  /** The browser's own wording for a network failure ("Failed to fetch") says nothing a person can act on. */
  function plain(e) {
    if (e && e.code === 'ABORTED') return 'Stopped. Nothing was kept from that run.';
    var m = String((e && e.message) || '');
    if (/^(failed to fetch|load failed|networkerror|network error|network request failed)/i.test(m)) return 'The model could not be downloaded. Check that its address can be reached from this device, then try again. Nothing was kept.';
    return m || 'That did not work.';
  }
  function fail(e) { st.err = plain(e); finish(); }
  var onProgress = function (p) { st.progress = p; drawProgress(); };

  function runSentiment(model) {
    var signal = begin('Loading ' + model.label); st.sentiment = []; st.models.sentiment = model.id;
    runner.sentiment({ modelId: model.id, items: data.input.texts, signal: signal, onProgress: onProgress, onItem: function (r) { st.sentiment.push(r); st.busy = 'Reading the wording (' + st.sentiment.length + ' of ' + data.input.texts.length + ')'; st.progress = null; draw(); } })
      .then(function () { finish(); }, function (e) { st.sentiment = []; fail(e); });
  }
  function runWrite(model) {
    var signal = begin('Loading ' + model.label); st.summary = null; st.why = null; st.models.generate = model.id;
    runner.write({ modelId: model.id, facts: data.input.facts, ids: data.input.ids, signal: signal, onProgress: onProgress, onToken: function (t) { st.busy = 'Writing…'; st.progress = null; st.text = t; drawText(); } })
      .then(function (v) {
        if (v.ok) { st.summary = v.text; st.why = v.why || null; } else { st.err = 'The model’s answer was refused because ' + v.reason + '. Nothing was kept, and the built-in summary is unchanged.'; }
        finish();
      }, function (e) { fail(e); });
  }

  function save(body) {
    st.busy = 'Saving…'; st.err = null; draw();
    return call('POST', BASE + '/api/jobs/' + id + '/browser-ai', body).then(function (v) { data = v; st.busy = null; draw(); }, function (e) { st.busy = null; st.err = e.message; draw(); });
  }
  function addToReports() {
    var body = { models: st.models };
    if (st.sentiment.length) body.sentiment = st.sentiment.map(function (r) { return { id: r.id, label: r.label, score: r.score }; });
    if (st.summary) { body.summary = st.summary; body.why = st.why || {}; }
    save(body);
  }

  var progressEl = null; var textEl = null;
  function drawProgress() {
    if (!progressEl) return;
    var p = st.progress; var f = p && typeof p.fraction === 'number' ? p.fraction : null;
    progressEl.bar.value = f === null ? 0 : Math.round(f * 100); progressEl.bar.hidden = f === null;
    progressEl.label.textContent = (st.busy || '') + (f === null ? '' : ' ' + pct(f)) + (p && p.text ? ' · ' + p.text : '');
  }
  function drawText() { if (textEl) textEl.textContent = st.text; if (progressEl) progressEl.label.textContent = st.busy || ''; }

  function busyBox() {
    if (!st.busy) return null;
    var bar = h('progress', { class: 'ai-bar', max: 100, value: 0, 'aria-label': 'Download progress' });
    var label = h('p', { class: 'ai-small', role: 'status' }, st.busy);
    progressEl = { bar: bar, label: label };
    textEl = h('div', { class: 'ai-out', hidden: !st.text }, st.text);
    var box = h('div', null, bar, label, textEl, h('div', { class: 'ai-row' }, h('button', { class: 'btn ghost', type: 'button', onclick: stop }, 'Cancel')));
    setTimeout(drawProgress, 0);
    return box;
  }

  function modelCard(model, can, why, run, runLabel) {
    var inTab = runner.loadedId === model.id;
    var src = model.licenceSource && model.licenceSource.url ? h('a', { href: model.licenceSource.url, target: '_blank', rel: 'noopener noreferrer' }, 'licence source') : null;
    var kids = [
      h('h3', null, model.label),
      h('p', { class: 'ai-small' }, h('span', { class: 'ai-chip ok' }, 'Licence: ' + model.licence), ' ', h('span', { class: 'ai-chip' }, '≈ ' + mb(model.downloadMB) + ' download'), ' ', h('span', { class: 'ai-chip' }, 'revision ' + String(model.revision).slice(0, 8)), ' ', src),
      h('p', { class: 'ai-small' }, model.note + (model.verifiedOn ? ' Licence read on ' + model.verifiedOn + '.' : '') + ' Downloaded from ' + cfg.base + '.'),
    ];
    if (!can) kids.push(h('p', { class: 'ai-warn' }, why));
    else if (st.confirm === model.id) {
      kids.push(h('p', { class: 'ai-warn' }, 'This downloads about ' + mb(model.downloadMB) + ' from ' + cfg.base + ' into this browser. Continue?'));
      kids.push(h('div', { class: 'ai-row' }, h('button', { class: 'btn primary', type: 'button', disabled: Boolean(st.busy), onclick: function () { st.confirm = null; run(model); } }, 'Confirm and download'), h('button', { class: 'btn ghost', type: 'button', onclick: function () { st.confirm = null; draw(); } }, 'Not now')));
    } else kids.push(h('div', { class: 'ai-row' }, h('button', { class: 'btn primary', type: 'button', disabled: Boolean(st.busy), onclick: function () { if (inTab) run(model); else { st.confirm = model.id; draw(); } } }, inTab ? runLabel : 'Download and ' + runLabel.toLowerCase())));
    return h('div', { class: 'ai-card' }, kids);
  }

  function draw() {
    app.textContent = ''; progressEl = null; textEl = null;
    var root = h('div', { class: 'ai' });
    root.appendChild(h('h1', null, 'Browser AI (optional)'));
    root.appendChild(h('p', { class: 'muted' }, 'Reads and rewords what this audit found, using a small model that runs inside this browser tab. It is off until you press a button. The audit, its scores and every verified finding work without it and are never changed by it.'));
    root.appendChild(h('p', { class: 'ai-small' }, h('a', { href: BASE + '#' + id }, '← Back to the audit')));

    var usable = cfg.models; var sModels = usable.filter(function (m) { return m.task === 'sentiment'; }); var gModels = usable.filter(function (m) { return m.task === 'generate'; });
    if (!cfg.assets || !usable.length) {
      var why = !cfg.assets && usable.length ? 'This server does not have the Browser AI files.' : 'Browser AI is not turned on for this server.';
      root.appendChild(h('div', { class: 'ai-card' }, h('h2', null, 'Not available'), h('p', null, why), cfg.refused.map(function (r) { return h('p', { class: 'ai-small' }, r.label + ': ' + r.why + '.'); }), cfg.problems.map(function (p) { return h('p', { class: 'ai-err' }, p + '.'); }),
        h('p', { class: 'ai-small' }, 'The operator turns it on by naming one https host to load models from (BROWSER_AI_MODEL_HOST). Nothing is loaded from anywhere else.')));
      app.appendChild(root); return;
    }

    root.appendChild(h('div', { class: 'ai-card' }, h('h2', null, 'This device'),
      h('p', null, h('span', { class: 'ai-chip ' + (hw.can.sentiment ? 'ok' : 'no') }, 'Sentiment: ' + (hw.can.sentiment ? 'can run' : 'cannot run')), ' ', h('span', { class: 'ai-chip ' + (hw.can.generate ? 'ok' : 'no') }, 'Writing: ' + (hw.can.generate ? 'can run' : 'cannot run'))),
      hw.reasons.sentiment ? h('p', { class: 'ai-warn' }, hw.reasons.sentiment) : null, hw.reasons.generate ? h('p', { class: 'ai-warn' }, hw.reasons.generate) : null,
      h('p', { class: 'ai-small' }, 'WebGPU: ' + (hw.webgpu ? 'yes' : 'no') + ' · memory: ' + (hw.memoryGB === null ? 'not reported' : hw.memoryGB + ' GB') + ' · cores: ' + (hw.cores === null ? 'not reported' : hw.cores))));

    var texts = data.input.texts;
    var sec1 = h('div', { class: 'ai-card' }, h('h2', null, 'Tone of the wording'),
      h('p', { class: 'ai-small' }, 'A sentiment model reads the real wording this audit collected: ' + (texts.length ? texts.length + ' piece' + (texts.length === 1 ? '' : 's') + '.' : 'none was found, so there is nothing to read.')),
      texts.length ? h('ul', { class: 'ai-small' }, texts.map(function (t) { return h('li', null, t.kind + ': “' + t.text + '”'); })) : null);
    if (texts.length) sModels.forEach(function (m) { sec1.appendChild(modelCard(m, hw.can.sentiment, hw.reasons.sentiment, runSentiment, 'Read the tone')); });
    if (st.sentiment.length) {
      var byId = {}; texts.forEach(function (t) { byId[t.id] = t; });
      sec1.appendChild(h('table', { class: 'ai-table' }, h('tr', null, h('th', null, 'Wording'), h('th', null, 'Tone'), h('th', null, 'Confidence')),
        st.sentiment.map(function (r) { return h('tr', null, h('td', null, '“' + (byId[r.id] ? byId[r.id].text : '') + '”'), h('td', null, h('span', { class: 'ai-model-label' }, 'Model estimate'), TONE[r.label]), h('td', null, pct(r.score))); })));
      sec1.appendChild(h('p', { class: 'ai-small' }, 'Unclear means the model was less than 60% sure.'));
      if (st.sentiment.some(function (r) { return byId[r.id] && byId[r.id].kind !== 'Customer quote'; })) sec1.appendChild(h('p', { class: 'ai-warn' }, 'Headlines and descriptions are marketing copy, not opinions. This model learned from movie reviews, so its tone for them is a rough guide only; the customer quotes are what it is good at.'));
    }
    root.appendChild(sec1);

    var sec2 = h('div', { class: 'ai-card' }, h('h2', null, 'A plain-words summary'),
      h('p', { class: 'ai-small' }, 'A text model rewords the audit’s own facts. If it uses a number, price, address or promise that is not in the audit, its answer is thrown away.'));
    gModels.forEach(function (m) { sec2.appendChild(modelCard(m, hw.can.generate, hw.reasons.generate, runWrite, 'Write the summary')); });
    if (!gModels.length) sec2.appendChild(h('p', { class: 'ai-small' }, 'No text model is turned on: ' + cfg.refused.filter(function (r) { return /^llm|writing|text generation|Qwen|SmolLM/i.test(r.label + ' ' + r.why); }).map(function (r) { return r.label + ' (' + r.why + ')'; }).join('; ') + '.'));
    if (st.summary) {
      sec2.appendChild(h('div', { class: 'ai-out' }, h('span', { class: 'ai-model-label' }, 'Written by a model in your browser, check before sending'), '\n\n' + st.summary));
      var recs = {}; (data.input.recs || []).forEach(function (r) { recs[r.id] = r.title; });
      if (st.why) sec2.appendChild(h('ul', null, Object.keys(st.why).map(function (k) { return h('li', null, (recs[k] || k) + ': ' + st.why[k]); })));
    }
    root.appendChild(sec2);

    var bb = busyBox(); if (bb) root.appendChild(h('div', { class: 'ai-card' }, bb));
    if (st.err) root.appendChild(h('p', { class: 'ai-err', role: 'alert' }, st.err));

    var has = st.sentiment.length || st.summary;
    var saved = data.saved;
    root.appendChild(h('div', { class: 'ai-card' }, h('h2', null, 'Reports'),
      saved ? h('p', null, 'Added to Report 1 on ' + new Date(saved.at).toLocaleString() + ', labelled “Model estimates (not verified)”.') : h('p', { class: 'ai-small' }, 'Nothing from here is in your reports unless you add it. It would appear in Report 1 under “Model estimates (not verified)”.'),
      h('div', { class: 'ai-row' },
        h('button', { class: 'btn primary', type: 'button', disabled: !has || Boolean(st.busy), onclick: addToReports }, saved ? 'Replace what is in the reports' : 'Add to reports'),
        saved ? h('button', { class: 'btn ghost', type: 'button', disabled: Boolean(st.busy), onclick: function () { save({ remove: true }); } }, 'Remove from reports') : null,
        h('button', { class: 'btn ghost', type: 'button', disabled: Boolean(st.busy) || !runner.loadedId, onclick: function () { runner.dispose().then(draw); } }, 'Free the memory'))));
    app.appendChild(root);
  }

  window.addEventListener('pagehide', function () { stop(); runner.dispose(); });
  Promise.all([call('GET', BASE + '/ai-config'), call('GET', BASE + '/api/jobs/' + id + '/browser-ai'), detectHardware()]).then(function (r) {
    cfg = r[0]; data = r[1]; hw = r[2];
    runner = createRunner({ loadEngine: loadEngine, models: cfg.models });
    draw();
  }).catch(function (e) { app.textContent = ''; app.appendChild(h('p', { class: 'ai-err' }, e instanceof AiError || e instanceof Error ? e.message : 'Could not open Browser AI.')); });
})();
