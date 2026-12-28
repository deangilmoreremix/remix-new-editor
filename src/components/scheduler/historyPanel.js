// The History tab of the Smart Video Scheduler: filters, totals and a CSV export of everything that was scheduled or published.
// It reads the rows the page already loaded (the owner's own destinations). Counting and CSV rules are in src/lib/publishingHistory.js.
//
// Not shown on purpose: views, likes and other engagement (MuAPI's publish API does not return them) and costs (publishing is
// billed to the customer's own MuAPI account and there is no verified price list to estimate from).

import { campaignOf, campaignsIn, csvFileName, filterHistory, historyToCsv, statusBucket, summarizeHistory } from '../../lib/publishingHistory.js';
import { accountsIn, formatDateTime, PLATFORM_META } from '../../lib/schedulerCalendar.js';
import { postLink, postTitle, safeHttpUrl } from '../../lib/scheduledPostsView.js';
import { STATUS_LABELS } from '../../lib/socialSchedule.js';
import { el } from './calendarViews.js';

const CTRL = 'rounded-lg bg-white/5 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-lime-400/60';
const MAX_ROWS = 200;
const BUCKETS = [['all', 'All statuses'], ['published', 'Published'], ['pending', 'Scheduled / in progress'], ['failed', 'Failed'], ['attention', 'Needs attention'], ['cancelled', 'Cancelled']];

/** Download text as a file. Pulled out so tests can replace it. */
export function downloadText(name, text, doc = document) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = doc.createElement('a');
  a.href = url;
  a.download = name;
  doc.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function table(title, map) {
  const entries = Object.entries(map).sort((a, b) => b[1].total - a[1].total);
  const box = el('div', 'rounded-xl border border-white/10 bg-white/5 p-3');
  box.appendChild(el('div', 'text-xs font-bold uppercase tracking-wider text-white/40 mb-2', title));
  if (entries.length === 0) { box.appendChild(el('div', 'text-xs text-white/40', 'None yet')); return box; }
  entries.slice(0, 12).forEach(([name, c]) => {
    const row = el('div', 'flex items-center gap-2 text-xs text-white/80 py-0.5');
    row.appendChild(el('span', 'flex-1 truncate', PLATFORM_META[name]?.label || name));
    row.appendChild(el('span', 'text-emerald-300', `${c.published} published`));
    row.appendChild(el('span', 'text-red-300', `${c.failed} failed`));
    row.appendChild(el('span', 'text-white/50', `${c.total} total`));
    box.appendChild(row);
  });
  return box;
}

/**
 * ctx: { posts, tz, filters, onChange(), exportCsv?(name, text) }
 * `filters` is the page's own object; this panel edits it and calls onChange() so the page keeps the choices between redraws.
 */
export function renderHistory(ctx) {
  const { posts, tz, filters } = ctx;
  const visible = filterHistory(posts, { ...filters, tz });
  const sum = summarizeHistory(visible);
  const wrap = el('div', 'pt-4 flex flex-col gap-4');
  wrap.dataset.role = 'history';

  // ---- filters
  const bar = el('div', 'flex items-center gap-2 flex-wrap');
  const date = (key, label) => {
    const i = el('input', CTRL);
    i.type = 'date';
    i.value = filters[key] || '';
    i.dataset.filter = `history-${key}`;
    i.setAttribute('aria-label', label);
    i.onchange = () => { filters[key] = i.value; ctx.onChange(); };
    return i;
  };
  bar.append(el('span', 'text-xs text-white/50', 'From'), date('from', 'From date'), el('span', 'text-xs text-white/50', 'to'), date('to', 'To date'));

  const select = (key, label, options) => {
    const s = el('select', CTRL);
    s.dataset.filter = `history-${key}`;
    s.setAttribute('aria-label', label);
    options.forEach(([v, text]) => { const o = el('option', '', text); o.value = v; s.appendChild(o); });
    s.value = filters[key] || options[0][0];
    s.onchange = () => { filters[key] = s.value; ctx.onChange(); };
    return s;
  };
  bar.appendChild(select('platform', 'Platform', [['', 'All platforms'], ...Object.keys(PLATFORM_META).map((p) => [p, PLATFORM_META[p].label])]));
  bar.appendChild(select('account', 'Account', [['', 'All accounts'], ...accountsIn(posts).map((a) => [String(a.id), `${PLATFORM_META[a.platform]?.label || a.platform} · account ${a.id}`])]));
  bar.appendChild(select('campaign', 'Campaign', [['', 'All campaigns'], ...campaignsIn(posts).map((c) => [c, c])]));
  bar.appendChild(select('status', 'Status', BUCKETS));
  const search = el('input', `${CTRL} w-44`);
  search.type = 'search';
  search.placeholder = 'Search title, caption, campaign';
  search.value = filters.query || '';
  search.dataset.filter = 'history-query';
  search.setAttribute('aria-label', 'Search history');
  search.onchange = () => { filters.query = search.value; ctx.onChange(); };
  bar.appendChild(search);
  const clear = el('button', 'text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/70 hover:text-white hover:bg-white/10', 'Clear');
  clear.type = 'button';
  clear.onclick = () => { Object.assign(filters, { from: '', to: '', platform: '', account: '', campaign: '', status: 'all', query: '' }); ctx.onChange(); };
  bar.appendChild(clear);
  const exp = el('button', 'text-xs px-3 py-1.5 rounded-lg font-bold bg-lime-400 text-black hover:bg-lime-300 disabled:opacity-50 ml-auto', 'Export CSV');
  exp.type = 'button';
  exp.dataset.action = 'export-csv';
  exp.disabled = visible.length === 0;
  exp.onclick = () => (ctx.exportCsv || downloadText)(csvFileName(), historyToCsv(visible));
  bar.appendChild(exp);
  wrap.appendChild(bar);

  // ---- totals
  const cards = el('div', 'grid grid-cols-2 md:grid-cols-5 gap-3');
  [['Total', sum.total], ['Published', sum.published], ['Scheduled / in progress', sum.pending], ['Failed', sum.failed], ['Needs attention', sum.attention]].forEach(([label, value]) => {
    const c = el('div', 'p-4 rounded-xl bg-white/5 border border-white/10');
    c.appendChild(el('div', 'text-2xl font-black text-white', String(value)));
    c.appendChild(el('div', 'text-xs text-white/50 mt-1', label));
    cards.appendChild(c);
  });
  wrap.appendChild(cards);
  if (sum.cancelled) wrap.appendChild(el('div', 'text-xs text-white/40', `${sum.cancelled} cancelled (not counted above).`));

  // ---- breakdowns
  const grid = el('div', 'grid grid-cols-1 md:grid-cols-3 gap-3');
  grid.append(table('By platform', sum.byPlatform), table('By account', sum.byAccount), table('By campaign', sum.byCampaign));
  wrap.appendChild(grid);

  // ---- rows
  const list = el('div', 'rounded-xl border border-white/10 divide-y divide-white/5');
  list.dataset.role = 'history-rows';
  const rows = [...visible].sort((a, b) => new Date(b.run_at) - new Date(a.run_at));
  if (rows.length === 0) list.appendChild(el('div', 'p-4 text-sm text-white/50', posts.length === 0 ? 'Nothing has been scheduled yet.' : 'No posts match these filters.'));
  rows.slice(0, MAX_ROWS).forEach((p) => {
    const row = el('div', 'p-3 flex items-center gap-3 flex-wrap text-sm');
    row.dataset.historyRow = p.id;
    row.appendChild(el('span', 'text-white truncate flex-1 min-w-[10rem]', postTitle(p)));
    row.appendChild(el('span', 'text-xs text-white/60', `${PLATFORM_META[p.platform]?.label || p.platform} · ${p.account_id}`));
    const campaign = campaignOf(p);
    if (campaign) row.appendChild(el('span', 'text-xs text-white/50', campaign));
    row.appendChild(el('span', 'text-xs text-white/60', formatDateTime(new Date(p.published_at || p.run_at), tz)));
    const bucket = statusBucket(p.status);
    const tone = { published: 'text-emerald-300', failed: 'text-red-300', attention: 'text-orange-300', cancelled: 'text-white/40', pending: 'text-sky-300' }[bucket];
    row.appendChild(el('span', `text-xs font-bold ${tone}`, STATUS_LABELS[p.status] || p.status));
    const link = postLink(p);
    if (link && safeHttpUrl(link)) {
      const a = el('a', 'text-xs text-lime-300 underline', 'View post');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      row.appendChild(a);
    }
    if (p.error && (bucket === 'failed' || bucket === 'attention')) row.appendChild(el('div', 'basis-full text-xs text-white/50', p.error));
    list.appendChild(row);
  });
  wrap.appendChild(list);
  if (rows.length > MAX_ROWS) wrap.appendChild(el('div', 'text-xs text-white/40', `Showing the newest ${MAX_ROWS} of ${rows.length}. The CSV export has all of them.`));

  wrap.appendChild(el('p', 'text-xs text-white/40', 'This is your own scheduling record. Views, likes and other engagement are not available from MuAPI, and publishing costs are billed to your MuAPI account, so neither is shown here.'));
  return wrap;
}
