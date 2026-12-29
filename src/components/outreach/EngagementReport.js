// src/components/outreach/EngagementReport.js
//
// The "Engagement report" card on the Outreach Campaigns step (checklist section 19), built on src/lib/outreach/engagementReport.js:
// pick a campaign and a date range, filter by prospect or business, see every prospect's real numbers (plays, pauses, replays, thumbnail
// clicks, furthest point, rule-based score with reasons), compare thumbnail designs and campaigns, and export the rows on screen as CSV.
// It only reads. If the database function is not installed yet it says so instead of showing zeros.
import { RANGES, rangeFor, mapEngagement, mapThumbnails, reportRows, filterReport, reportTotals, compareCampaigns, compareThumbnails, reportCsv, REPORT_HEADERS, countText, rateText, LEGEND, NOT_MEASURED } from '../../lib/outreach/engagementReport.js';

const PAGE = 100;
const plural = (v, w) => (countText(v) === NOT_MEASURED ? `${w}s: ${NOT_MEASURED}` : `${v} ${w}${v === 1 ? '' : 's'}`);
const named = (v, w) => (countText(v) === NOT_MEASURED ? `${w}: ${NOT_MEASURED}` : `${v} ${w}`);
const secs = (v) => (countText(v) === NOT_MEASURED ? NOT_MEASURED : `${v}s`);

/**
 * @param {{ ui:{el:Function,button:Function,card:Function}, getCampaigns:()=>{id:string,name:string,contacts?:number,summary:object}[],
 *           getPeople:(id:string)=>{links:object[],contacts:Record<string,object>},
 *           load:(id:string, range:{from:string,to:string})=>Promise<{engagement:object[]|null, thumbnails:object[]|null}>,
 *           download?:(name:string, text:string)=>void, now?:()=>Date }} ctx
 */
export function createEngagementReport({ ui, getCampaigns, getPeople, load, download = () => {}, now = () => new Date() }) {
  const { el, button, card } = ui;
  let current = null;
  let refocus = false;
  // Redraw only this card in place, so typing in the filter keeps the cursor and the rest of the studio is left alone.
  const rerender = () => {
    if (!current?.isConnected) return;
    const next = build();
    current.replaceWith(next); current = next;
    if (refocus) { const q = next.querySelector('[data-report-query]'); if (q) { q.focus(); q.setSelectionRange?.(q.value.length, q.value.length); } refocus = false; }
  };
  const state = { id: '', range: '30d', query: '', onlyActive: false, limit: PAGE, status: 'idle', error: '', data: null };

  async function run() {
    if (!state.id) return;
    state.status = 'loading'; state.error = ''; rerender();
    try {
      const got = await load(state.id, rangeFor(state.range, now()));
      state.data = got; state.status = got?.engagement === null ? 'missing' : 'ready';
    } catch (err) {
      state.status = 'error'; state.error = err?.message || 'Could not load the report.';
    }
    rerender();
  }

  const select = (options, value, onChange, label) => {
    const s = el('select', 'rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white outline-none focus:border-primary/60');
    s.setAttribute('aria-label', label);
    for (const [v, t] of options) { const o = el('option', '', t); o.value = v; o.selected = v === value; o.className = 'bg-card-bg'; s.appendChild(o); }
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };

  function table(headers, rows, attr) {
    const wrap = el('div', 'overflow-x-auto');
    const t = el('table', 'w-full text-left text-xs');
    if (attr) t.setAttribute(attr, '');
    const head = el('tr');
    headers.forEach((h) => head.appendChild(el('th', 'whitespace-nowrap py-1.5 pr-3 font-semibold text-white/45', h)));
    t.appendChild(el('thead')).appendChild(head);
    const body = el('tbody');
    rows.forEach((cells) => { const tr = el('tr', 'border-t border-white/5'); cells.forEach((c) => tr.appendChild(el('td', 'py-1.5 pr-3 align-top text-white/80', String(c)))); body.appendChild(tr); });
    t.appendChild(body); wrap.appendChild(t);
    return wrap;
  }

  function renderCompare(box) {
    const cmp = compareCampaigns(getCampaigns());
    const d = el('details', 'rounded-xl border border-white/10 p-3');
    d.setAttribute('data-report-campaign-compare', '');
    d.appendChild(el('summary', 'cursor-pointer text-sm font-semibold text-white/80', `Compare campaigns (${cmp.rows.length})`));
    if (cmp.rows.length) {
      d.appendChild(table(['Campaign', 'Prospects', 'Opened', 'Watched', 'Watched of opened', 'Finished of watched', 'Button clicks (not bookings)', 'Form submissions', ''],
        cmp.rows.map((r) => [r.name, r.contacts, countText(r.opened), countText(r.watched), rateText(r.watchedRate, r.watched, r.opened), rateText(r.finishedRate, r.finished, r.watched), countText(r.clicks), countText(r.leads), r.id === cmp.leader ? 'Highest watched rate' : (r.measured === false ? 'Numbers not loaded' : '')]), 'data-report-campaign-table'));
    }
    d.appendChild(el('p', 'mt-2 text-[11px] text-white/45', `${cmp.note ? `${cmp.note} ` : ''}These totals cover each campaign's whole life, not the date range above.`));
    box.appendChild(d);
  }

  function build() {
    const camps = getCampaigns();
    const box = card('Engagement report', 'Real numbers from what the page recorded, for one campaign and date range. A rate appears only when it has something to divide by, and nothing here predicts who will buy.');
    box.setAttribute('data-outreach-report', '');
    if (!camps.length) { box.appendChild(el('p', 'text-sm text-secondary', 'No campaigns yet. The report appears once a dynamic video is generated.')); return box; }
    if (!state.id || !camps.some((c) => c.id === state.id)) state.id = camps[0].id;

    const controls = el('div', 'flex flex-wrap items-center gap-2');
    controls.append(
      select(camps.map((c) => [c.id, c.name]), state.id, (v) => { state.id = v; state.data = null; state.status = 'idle'; rerender(); }, 'Campaign'),
      select(RANGES.map(([v, t]) => [v, t]), state.range, (v) => { state.range = v; state.data = null; state.status = 'idle'; rerender(); }, 'Date range'),
    );
    const go = button(state.status === 'loading' ? 'Loading...' : 'Show report', { primary: true, small: true });
    go.disabled = state.status === 'loading'; go.setAttribute('data-report-load', ''); go.addEventListener('click', run);
    controls.appendChild(go);
    box.appendChild(controls);

    if (state.status === 'error') box.appendChild(el('p', 'text-sm text-amber-300', state.error));
    if (state.status === 'missing') box.appendChild(el('p', 'text-sm text-amber-300', 'The report needs a database update that has not been applied to this account yet, so there are no numbers to show.'));
    if (state.status === 'ready') {
      const { links, contacts } = getPeople(state.id);
      const all = reportRows(mapEngagement(state.data.engagement), links, contacts, { now: now().getTime() });
      const shown = filterReport(all, { query: state.query, onlyActive: state.onlyActive });
      const t = reportTotals(shown);

      const filters = el('div', 'flex flex-wrap items-center gap-2');
      const q = el('input', 'rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm text-white placeholder:text-white/35 outline-none focus:border-primary/60');
      q.type = 'search'; q.placeholder = 'Filter by prospect or business'; q.value = state.query; q.setAttribute('aria-label', 'Filter by prospect or business'); q.setAttribute('data-report-query', '');
      q.addEventListener('input', () => { state.query = q.value; state.limit = PAGE; refocus = true; rerender(); });
      const act = el('label', 'flex items-center gap-2 text-xs text-white/70');
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = state.onlyActive; cb.addEventListener('change', () => { state.onlyActive = cb.checked; rerender(); });
      act.append(cb, el('span', '', 'Only prospects with activity'));
      const exp = button('Export CSV', { small: true }); exp.setAttribute('data-report-export', ''); exp.disabled = !shown.length;
      exp.addEventListener('click', () => download(`engagement-${state.id}-${state.range}.csv`, reportCsv(shown)));
      filters.append(q, act, exp);
      box.appendChild(filters);

      const summaryLine = [`${t.prospects} prospect${t.prospects === 1 ? '' : 's'} shown`, named(t.opened, 'opened'), `${named(t.watched, 'played')} (${rateText(t.watchedRate, t.watched, t.opened)} of opened)`, plural(t.thumbnailClicks, 'thumbnail click'), plural(t.pauses, 'pause'), plural(t.replays, 'replay'), `${named(t.ctaClicks, 'button clicks')} (not bookings)`, plural(t.leads, 'form submission'), `watch time ${secs(t.watchSeconds)}`].join(' · ');
      box.appendChild(el('p', 'text-xs text-white/60', summaryLine));
      const sorted = [...shown].sort((a, b) => b.score - a.score || (Date.parse(b.lastSeen) || 0) - (Date.parse(a.lastSeen) || 0));
      box.appendChild(table(['Prospect', 'Business', 'Sessions', 'Unique viewers', 'Plays', 'Pauses', 'Replays', 'Furthest', 'Watch time', 'Thumb clicks', 'Button clicks', 'Form submissions', 'Score', 'Why'],
        sorted.slice(0, state.limit).map((r) => [r.name || `Contact ${r.contactId}`, r.business, countText(r.sessions), countText(r.uniqueViewers), countText(r.plays), countText(r.pauses), countText(r.replays), r.progress === null ? NOT_MEASURED : `${r.progress}%`, secs(r.watchSeconds), countText(r.thumbnailClicks), countText(r.ctaClicks), countText(r.leads), r.score, r.reasons.join(', ')]), 'data-report-table'));
      if (sorted.length > state.limit) { const more = button(`Show ${Math.min(PAGE, sorted.length - state.limit)} more`, { small: true }); more.addEventListener('click', () => { state.limit += PAGE; rerender(); }); box.appendChild(more); }
      box.appendChild(el('p', 'text-[11px] text-white/45', 'Unique viewers count a random id kept in the viewer’s own browser, only when they allow analytics: an estimate, never a person. A viewer who blocks it still counts as a session. Form contents are never recorded here, only that a form was sent.'));

      box.appendChild(el('p', 'text-[11px] text-white/45', LEGEND)).setAttribute('data-report-legend', '');
      const mapped = mapThumbnails(state.data.thumbnails);
      const th = compareThumbnails(mapped || []);
      const tbox = el('div', 'flex flex-col gap-2'); tbox.setAttribute('data-report-thumbnails', '');
      tbox.appendChild(el('div', 'text-sm font-semibold text-white/80', 'Thumbnail designs compared'));
      if (mapped === null) tbox.appendChild(el('p', 'text-[11px] text-amber-300', 'Thumbnail results: Not measured (the thumbnail database function is not installed or did not load). This is not the same as zero clicks.'));
      else if (th.rows.length) tbox.appendChild(table(['Design', 'Clicks', 'Played', 'Played of clicks', 'Finished of played', 'Button clicks of clicks', ''], th.rows.map((r) => [r.variant, r.clicks, r.played, rateText(r.playedRate, r.played, r.clicks), rateText(r.finishedRate, r.completed, r.played), rateText(r.ctaRate, r.ctaSessions, r.clicks), r.variant === th.leader ? 'Highest played rate' : ''])));
      if (mapped !== null && th.note) tbox.appendChild(el('p', 'text-[11px] text-white/45', th.note));
      box.appendChild(tbox);
    }
    renderCompare(box);
    return box;
  }
  const render = () => { current = build(); return current; };
  return { render, state, run, headers: REPORT_HEADERS };
}
