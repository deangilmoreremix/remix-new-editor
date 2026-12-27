// Page type filter for the design list (VP-081 video sales letter, VP-082 product demonstration, VP-083 service proposal).
// Uses categorizeTemplate from enhance/sales.js, which tags each design from its id, name and the sections it holds.
import { DESIGN_CATEGORIES, categorizeTemplate } from '../../lib/landingPages/enhance/sales.js';
import { createTip } from '../../lib/landingPages/tip.js';

/** Pure: how many designs fall in each page type, and the designs for one type ('all' = every design). The kept id is never dropped. */
export function groupByPageType(templates, kind = 'all', keepId = '') {
  const kindOf = new Map(templates.map((t) => [t.id, categorizeTemplate(t)]));
  const counts = {};
  kindOf.forEach((k) => { counts[k] = (counts[k] || 0) + 1; });
  const list = templates.filter((t) => kind === 'all' || kindOf.get(t.id) === kind || t.id === keepId);
  return { counts, list, kindOf };
}

/**
 * A "Page type" select that re-fills `designSelect` with the designs of the chosen type.
 * @returns {HTMLElement} wrapper holding the label, help button and select
 */
export function pageTypeFilter({ templates, designSelect, getCurrent }) {
  const wrap = document.createElement('label');
  wrap.className = 'flex items-center gap-1 text-xs text-secondary';
  wrap.dataset.pageTypeFilter = '';
  const text = document.createElement('span'); text.className = 'font-bold'; text.textContent = 'Page type';
  const sel = document.createElement('select');
  sel.className = 'rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-white';
  sel.setAttribute('aria-label', 'Page type');
  const { counts } = groupByPageType(templates);
  const add = (v, l) => { const o = document.createElement('option'); o.value = v; o.textContent = l; sel.appendChild(o); };
  add('all', `All page types (${templates.length})`);
  DESIGN_CATEGORIES.filter((c) => counts[c.id]).forEach((c) => add(c.id, `${c.label} (${counts[c.id]})`));
  const fill = () => {
    const keep = getCurrent();
    const { list } = groupByPageType(templates, sel.value, keep);
    designSelect.replaceChildren(...list.map((t) => { const o = document.createElement('option'); o.value = t.id; o.textContent = t.name; return o; }));
    designSelect.value = keep;
    const hint = DESIGN_CATEGORIES.find((c) => c.id === sel.value)?.hint || '';
    sel.title = hint;
  };
  sel.addEventListener('change', fill);
  wrap.append(text, sel, createTip('pageTypeFilter'));
  fill();
  return wrap;
}
