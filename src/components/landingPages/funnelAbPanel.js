// Analytics tab cards: form funnel (started / completed / abandoned) and the headline + button A/B test.
// Counts only; no field values are ever read or shown here.
import { fetchFunnelStats, updatePage } from '../../lib/landingPages/client.js';
import { funnelRates } from '../../lib/landingPages/formFunnel.js';
import { abResults, sanitizeAbTest, abActive, MIN_VIEWS_WARNING, MIN_VIEWS_FOR_WINNER } from '../../lib/landingPages/pageAbTest.js';

const INPUT = 'rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary/50';
const PRIMARY = 'inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-black text-black hover:bg-white';

function el(tag, className, text) {
  const n = document.createElement(tag);
  if (className) n.className = className;
  if (text !== undefined) n.textContent = text;
  return n;
}
const pct = (v) => `${v}%`;

/** Rows for the funnel card. */
export function funnelCards(counts) {
  const f = funnelRates({ starts: counts.formStarts, submits: counts.formSubmits });
  return [['Forms started', f.started], ['Forms completed', `${f.completed} (${pct(f.completedRate)})`], ['Abandoned', `${f.abandoned} (${pct(f.abandonedRate)})`]];
}

export function funnelAbPanel({ page, getClient, onConfigSaved }) {
  const box = el('div', 'flex flex-col gap-4');
  (async () => {
    const client = await getClient();
    let counts;
    try { counts = await fetchFunnelStats(client, page.id); } catch {
      box.appendChild(el('p', 'text-xs text-secondary', 'Form and A/B counts are not available yet: the database update that stores them has not been applied.'));
      counts = null;
    }
    if (counts) {
      const f = el('section', 'rounded-2xl border border-white/10 bg-panel-bg p-4 flex flex-col gap-3'); f.dataset.card = 'funnel';
      f.appendChild(el('h3', 'text-sm font-extrabold uppercase tracking-wide', 'Form abandonment'));
      const g = el('div', 'grid gap-3 grid-cols-3');
      funnelCards(counts).forEach(([k, v]) => { const c = el('div', 'rounded-xl border border-white/10 p-3'); c.append(el('div', 'text-[11px] uppercase tracking-wide text-secondary', k), el('div', 'text-xl font-black', String(v))); g.appendChild(c); });
      f.append(g, el('p', 'text-xs text-secondary', 'Started means someone clicked or typed in the form. Only these counts are recorded, never what was typed.'));
      box.appendChild(f);
    }
    box.appendChild(abCard({ page, client, counts, onConfigSaved }));
  })().catch((err) => box.appendChild(el('p', 'text-sm text-red-300', err?.message || 'Could not load form statistics.')));
  return box;
}

function abCard({ page, client, counts, onConfigSaved }) {
  const card = el('section', 'rounded-2xl border border-white/10 bg-panel-bg p-4 flex flex-col gap-3'); card.dataset.card = 'ab';
  card.appendChild(el('h3', 'text-sm font-extrabold uppercase tracking-wide', 'A/B test: headline and button'));
  card.appendChild(el('p', 'text-xs text-secondary', 'Version A is the page as written. Version B swaps in the text below. Each visitor is given one version at random and keeps it (a random id kept in their browser, nothing that identifies the device).'));
  let ab = sanitizeAbTest(page.config?.abTest);
  const on = el('input'); on.type = 'checkbox'; on.checked = ab.enabled; on.dataset.k = 'enabled';
  const row = el('label', 'flex items-center gap-2 text-sm'); row.append(on, el('span', '', 'Run the test'));
  const h = el('input', `${INPUT} w-full`); h.placeholder = 'Version B headline (empty = same as A)'; h.value = ab.headlineB; h.dataset.k = 'headlineB';
  const c = el('input', `${INPUT} w-full`); c.placeholder = 'Version B button text (empty = same as A)'; c.value = ab.ctaLabelB; c.dataset.k = 'ctaLabelB';
  const status = el('p', 'text-xs text-secondary', '');
  const save = el('button', PRIMARY, 'Save test'); save.type = 'button'; save.className = `${PRIMARY} self-start`;
  save.addEventListener('click', async () => {
    const next = sanitizeAbTest({ enabled: on.checked, headlineB: h.value, ctaLabelB: c.value });
    try {
      const config = { ...(page.config || {}), abTest: next };
      const saved = await updatePage(client, page.id, { config });
      ab = next; onConfigSaved?.(next, saved);
      status.textContent = next.enabled ? 'Saved. Counting starts with the next visit to the live page.' : (on.checked ? 'Nothing to test yet: write a different headline or button text for version B.' : 'Saved. The test is off.');
    } catch (err) { status.textContent = err?.message || 'Could not save.'; }
  });
  const results = el('div'); results.dataset.results = '1';
  card.append(row, h, c, save, status, results);
  if (counts) drawResults(results, counts);
  return card;
}

export function drawResults(host, counts) {
  const r = abResults({ views_a: counts.views_a, views_b: counts.views_b, cta_a: counts.cta_a, cta_b: counts.cta_b });
  const t = el('table', 'w-full text-sm text-left');
  const head = el('tr', 'text-[11px] uppercase tracking-wide text-secondary');
  ['Version', 'Views', 'Button clicks', 'Click rate', ''].forEach((x) => head.appendChild(el('th', 'px-2 py-1', x)));
  t.appendChild(el('thead')).appendChild(head);
  const tb = el('tbody');
  r.rows.forEach((x) => {
    const tr = el('tr', 'border-t border-white/5');
    tr.append(el('td', 'px-2 py-1 font-bold', x.variant), el('td', 'px-2 py-1', String(x.views)), el('td', 'px-2 py-1', String(x.ctaClicks)), el('td', 'px-2 py-1', `${Math.round(x.rate * 1000) / 10}%`), el('td', 'px-2 py-1 text-amber-300', x.smallSample ? 'Sample too small' : ''));
    tb.appendChild(tr);
  });
  t.appendChild(tb);
  const msg = el('p', `text-xs ${r.winner ? 'text-emerald-300' : 'text-secondary'}`, r.message); msg.dataset.verdict = '1';
  host.replaceChildren(t, msg, el('p', 'text-xs text-secondary', `A winner is only named after ${MIN_VIEWS_FOR_WINNER} views per version and a gap that chance alone rarely produces. Under ${MIN_VIEWS_WARNING} views the numbers are noise.`));
}
