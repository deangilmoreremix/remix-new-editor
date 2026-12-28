/**
 * Notification center: the bell's panel (dropdown on desktop, full width on phones, expandable to a large view).
 * List with search and category / priority / read / date filters, grouped by day; mark read/unread, archive, delete,
 * detail view, infinite scroll, keyboard navigation, and device settings (toasts, desktop, sound, vibration, badge,
 * Do Not Disturb, test notification). All text is set with textContent: stored alert text is never interpreted as HTML.
 */
import { CATEGORIES, CATEGORY_LABEL } from '../../lib/notifications/categories.js';
import { getPermission, requestPermission, permissionHelp } from '../../lib/notifications/permission.js';

const OPEN_FLAG = 'remix_open_projects';
const SAME_SITE = /^\/[^/\\]/;

export function relTime(iso, now = Date.now()) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString();
}

export function dayGroup(iso, now = new Date()) {
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return 'Earlier';
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= startToday) return 'Today';
  if (t >= startToday - 86400000) return 'Yesterday';
  if (t >= startToday - 6 * 86400000) return 'This week';
  return 'Earlier';
}

function el(doc, tag, attrs = {}, ...kids) {
  const e = doc.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v === true ? '' : String(v));
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) e.append(kid);
  return e;
}

export function createNotificationCenter({ store, notifications, navigate, getClient, getUserId = () => '', doc = globalThis.document, env = globalThis }) {
  let open = false; let expanded = false; let view = 'list'; let selected = null; let anchor = null;
  let rows = []; let hasMore = false; let loading = false; let error = ''; let seq = 0; let searchTimer = null; let refreshTimer = null;
  const filters = { category: 'all', priority: 'all', read: 'all', search: '', from: '', to: '', archived: false };
  let settingsMsg = ''; let dnd = { until: null, supported: true };

  const root = el(doc, 'div', { class: 'hidden' });
  root.setAttribute('data-testid', 'notification-center');
  doc.body.appendChild(root);
  const backdrop = el(doc, 'div', { class: 'hidden fixed inset-0 z-[59]', 'aria-hidden': 'true', onclick: () => close() });
  doc.body.appendChild(backdrop);

  const panel = el(doc, 'section', { role: 'dialog', 'aria-label': 'Notifications', class: 'fixed z-[60] flex flex-col bg-app-bg text-white border border-white/10 shadow-2xl rounded-xl overflow-hidden' });
  root.appendChild(panel);

  const place = () => {
    panel.className = `fixed z-[60] flex flex-col bg-app-bg text-white border border-white/10 shadow-2xl rounded-xl overflow-hidden ${expanded
      ? 'inset-2 md:inset-8' : 'top-14 right-2 left-2 sm:left-auto sm:right-4 sm:w-[430px] max-h-[82vh]'}`;
    panel.setAttribute('aria-modal', expanded ? 'true' : 'false');
  };

  const openItem = (row) => {
    try {
      const url = typeof row.action_url === 'string' && SAME_SITE.test(row.action_url) ? row.action_url : null;
      close();
      if (url) { const a = el(doc, 'a', { href: url }); doc.body.appendChild(a); a.click(); a.remove(); return; }
      // alerts raised before links existed (video / lead alerts) open the Timeline editor's alerts, as the bell always did
      try { env.sessionStorage?.setItem(OPEN_FLAG, '1'); } catch { /* ignore */ }
      if (/^#\/timeline(?![-\w])/.test(env.location?.hash || '') || /^#\/timeline-classic/.test(env.location?.hash || '')) env.dispatchEvent?.(new env.CustomEvent('remix:open-projects'));
      else navigate?.('timeline');
    } catch { /* navigation problems never break the panel */ }
  };

  // ---------------------------------------------------------------- data
  async function load(reset = true) {
    if (loading && !reset) return;
    const mine = ++seq; loading = true; error = '';
    if (reset) { rows = []; hasMore = false; }
    draw();
    try {
      const page = await store.list({
        category: filters.category, priority: filters.priority, archived: filters.archived,
        unread: filters.read === 'unread' ? true : filters.read === 'read' ? false : undefined,
        search: filters.search, from: filters.from ? new Date(`${filters.from}T00:00:00`).toISOString() : '', to: filters.to ? new Date(`${filters.to}T23:59:59`).toISOString() : '',
        offset: reset ? 0 : rows.length,
      });
      if (mine !== seq) return;
      rows = reset ? page.rows : [...rows, ...page.rows]; hasMore = page.hasMore;
    } catch (e) { if (mine === seq) error = e?.message || 'Could not load notifications'; }
    if (mine === seq) { loading = false; draw(); }
  }

  const onStore = () => { // new alert / counts changed (live): refresh the visible page shortly, never on every tick
    if (!open || view !== 'list') return;
    clearTimeout(refreshTimer); refreshTimer = setTimeout(() => load(true), 400);
  };
  const offStore = store.subscribe(onStore);

  const act = async (fn, row) => {
    try { await fn([row]); } catch (e) { error = e?.message || 'That did not work'; }
    if (filters.read === 'unread' || filters.archived || fn === store.remove || fn === store.archive || fn === store.restore) rows = rows.filter((r) => r.id !== row.id);
    draw();
  };

  // ---------------------------------------------------------------- list view
  const chip = (label, active, onClick, count) => {
    const b = el(doc, 'button', { type: 'button', class: `shrink-0 px-2.5 py-1 rounded-full text-xs border ${active ? 'bg-white text-black border-white' : 'border-white/15 text-secondary hover:text-white'}`, 'aria-pressed': String(active), onclick: onClick }, label);
    if (count > 0) b.append(el(doc, 'span', { class: `ml-1 ${active ? 'text-black/60' : 'text-white/60'}`, text: String(count > 99 ? '99+' : count) }));
    return b;
  };

  const itemEl = (row) => {
    const unread = !row.read_at;
    const pr = row.priority === 'urgent' || row.priority === 'high';
    const open = el(doc, 'button', { type: 'button', class: 'flex-1 min-w-0 text-left p-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-l-lg', 'data-nc-open': row.id, onclick: () => { selected = row; view = 'detail'; if (unread) act(store.markRead, row); else draw(); } },
      el(doc, 'span', { class: 'flex items-center gap-2' },
        unread ? el(doc, 'span', { class: 'w-2 h-2 rounded-full bg-sky-400 shrink-0', role: 'img', 'aria-label': 'Unread' }) : null,
        el(doc, 'span', { class: `truncate text-sm ${unread ? 'font-semibold' : 'text-white/80'}`, text: row.title }),
        pr ? el(doc, 'span', { class: `shrink-0 text-[10px] uppercase tracking-wide px-1.5 rounded ${row.priority === 'urgent' ? 'bg-red-500/90' : 'bg-amber-500/80 text-black'}`, text: row.priority }) : null),
      row.summary ? el(doc, 'span', { class: 'block text-xs text-secondary mt-0.5 line-clamp-2', text: row.summary }) : null,
      el(doc, 'span', { class: 'block text-[11px] text-white/40 mt-1', text: `${CATEGORY_LABEL[row.category] || 'System alerts'} · ${relTime(row.created_at)}` }));
    const btn = (label, text, fn) => el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-[11px] text-secondary hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded', 'aria-label': `${label}: ${row.title}`, onclick: (e) => { e.stopPropagation(); fn(); } }, text);
    const actions = el(doc, 'div', { class: 'flex flex-col sm:flex-row items-end sm:items-center gap-0 pr-1 py-1 shrink-0' },
      btn(unread ? 'Mark as read' : 'Mark as unread', unread ? 'Read' : 'Unread', () => act(unread ? store.markRead : store.markUnread, row)),
      btn(filters.archived ? 'Restore' : 'Archive', filters.archived ? 'Restore' : 'Archive', () => act(filters.archived ? store.restore : store.archive, row)),
      btn('Delete', 'Delete', () => act(store.remove, row)));
    return el(doc, 'li', { role: 'listitem', class: `flex items-stretch border-b border-white/5 ${unread ? 'bg-white/[0.03]' : ''}` }, open, actions);
  };

  const listBody = () => {
    const body = el(doc, 'div', { class: 'flex-1 overflow-y-auto', 'data-nc-scroll': '' });
    body.addEventListener('scroll', () => { if (hasMore && !loading && body.scrollTop + body.clientHeight >= body.scrollHeight - 80) load(false); });
    body.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const items = [...body.querySelectorAll('[data-nc-open]')]; const i = items.indexOf(doc.activeElement);
      if (i === -1 && e.key === 'ArrowDown') items[0]?.focus(); else if (i >= 0) items[Math.min(items.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
      e.preventDefault();
    });
    if (error) body.append(el(doc, 'p', { class: 'p-4 text-sm text-red-300', role: 'alert', text: error }));
    if (!rows.length && !loading && !error) body.append(el(doc, 'p', { class: 'p-8 text-center text-sm text-secondary', text: filters.archived ? 'Nothing archived.' : (filters.search || filters.category !== 'all' || filters.priority !== 'all' || filters.read !== 'all' ? 'No notifications match these filters.' : 'You are all caught up.') }));
    let group = null; let ul = null;
    for (const r of rows) {
      const g = dayGroup(r.created_at);
      if (g !== group) { group = g; body.append(el(doc, 'h3', { class: 'px-3 pt-3 pb-1 text-[11px] uppercase tracking-wide text-white/40', text: g })); ul = el(doc, 'ul', { role: 'list' }); body.append(ul); }
      ul.append(itemEl(r));
    }
    if (loading) body.append(el(doc, 'p', { class: 'p-3 text-xs text-secondary', 'aria-busy': 'true', text: 'Loading…' }));
    if (hasMore && !loading) body.append(el(doc, 'button', { type: 'button', class: 'w-full p-3 text-xs text-secondary hover:text-white', onclick: () => load(false) }, 'Load more'));
    return body;
  };

  const listView = () => {
    const searchBox = el(doc, 'input', { type: 'search', class: 'w-full bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm placeholder-white/40', placeholder: 'Search notifications', 'aria-label': 'Search notifications', value: filters.search,
      oninput: (e) => { filters.search = e.target.value; clearTimeout(searchTimer); searchTimer = setTimeout(() => load(true), 300); } });
    searchBox.value = filters.search;
    const sel = (label, key, options) => {
      const s = el(doc, 'select', { class: 'bg-white/5 border border-white/10 rounded-md px-2 py-1 text-xs', 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; load(true); } },
        options.map(([v, l]) => el(doc, 'option', { value: v, text: l })));
      s.value = filters[key]; return s;
    };
    const dateIn = (label, key) => { const i = el(doc, 'input', { type: 'date', class: 'bg-white/5 border border-white/10 rounded-md px-2 py-1 text-xs', 'aria-label': label, onchange: (e) => { filters[key] = e.target.value; load(true); } }); i.value = filters[key]; return i; };
    return [
      el(doc, 'div', { class: 'p-3 space-y-2 border-b border-white/5' },
        searchBox,
        el(doc, 'div', { class: 'flex gap-1.5 overflow-x-auto pb-1', role: 'group', 'aria-label': 'Category' },
          chip('All activity', filters.category === 'all', () => { filters.category = 'all'; load(true); }, store.total),
          CATEGORIES.map(([k, l]) => chip(l, filters.category === k, () => { filters.category = k; load(true); }, store.byCategory[k] || 0))),
        el(doc, 'div', { class: 'flex flex-wrap items-center gap-2' },
          sel('Priority', 'priority', [['all', 'Any priority'], ['urgent', 'Urgent'], ['high', 'High'], ['normal', 'Normal'], ['low', 'Low']]),
          sel('Read state', 'read', [['all', 'Read and unread'], ['unread', 'Unread'], ['read', 'Read']]),
          dateIn('From date', 'from'), dateIn('To date', 'to'))),
      listBody(),
    ];
  };

  // ---------------------------------------------------------------- detail view
  const detailView = () => {
    const r = selected;
    const kv = (k, v) => (v ? el(doc, 'div', { class: 'flex gap-2 text-xs' }, el(doc, 'dt', { class: 'w-24 shrink-0 text-white/40', text: k }), el(doc, 'dd', { class: 'min-w-0 break-words', text: v })) : null);
    const m = r.metrics && typeof r.metrics === 'object' ? Object.entries(r.metrics).filter(([k, v]) => k !== 'src' && ['string', 'number'].includes(typeof v)).slice(0, 6) : [];
    return [el(doc, 'div', { class: 'flex-1 overflow-y-auto p-4 space-y-3' },
      el(doc, 'button', { type: 'button', class: 'text-xs text-secondary hover:text-white', onclick: () => { view = 'list'; selected = null; draw(); } }, '← Back'),
      el(doc, 'h3', { class: 'text-base font-semibold', text: r.title }),
      r.summary ? el(doc, 'p', { class: 'text-sm text-white/80', text: r.summary }) : null,
      r.suggestion ? el(doc, 'p', { class: 'text-sm text-sky-200', text: r.suggestion }) : null,
      el(doc, 'dl', { class: 'space-y-1' }, kv('Category', CATEGORY_LABEL[r.category] || 'System alerts'), kv('Priority', r.priority), kv('When', new Date(r.created_at).toLocaleString()), kv('Status', r.archived_at ? 'Archived' : r.read_at ? 'Read' : 'Unread'), m.map(([k, v]) => kv(k, String(v)))),
      el(doc, 'div', { class: 'flex flex-wrap gap-2 pt-2' },
        el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg bg-white text-black text-sm font-medium', onclick: () => openItem(r) }, 'Open'),
        el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-white/15 text-sm', onclick: async () => { await act(r.read_at ? store.markUnread : store.markRead, r); } }, r.read_at ? 'Mark as unread' : 'Mark as read'),
        el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-white/15 text-sm', onclick: async () => { await act(r.archived_at ? store.restore : store.archive, r); view = 'list'; selected = null; draw(); } }, r.archived_at ? 'Restore' : 'Archive'),
        el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-red-400/40 text-red-300 text-sm', onclick: async () => { await act(store.remove, r); view = 'list'; selected = null; draw(); } }, 'Delete')))];
  };

  // ---------------------------------------------------------------- settings view
  const loadDnd = async () => {
    try { const c = await getClient(); const { data, error: err } = await c.from('retarget_preferences').select('dnd_until').eq('clerk_user_id', getUserId()).maybeSingle();
      if (err) { dnd = { until: null, supported: !/dnd_until|column/i.test(err.message || '') }; } else dnd = { until: data?.dnd_until || null, supported: true };
    } catch { /* offline */ }
    if (view === 'settings') draw();
  };
  const setDnd = async (until) => {
    try {
      const c = await getClient();
      const { error: err } = await c.from('retarget_preferences').upsert({ clerk_user_id: getUserId(), dnd_until: until }, { onConflict: 'clerk_user_id' });
      if (err) throw new Error(err.message);
      dnd = { until, supported: true }; settingsMsg = until ? 'Do Not Disturb is on. Push and e-mail pause; alerts still appear here.' : 'Do Not Disturb is off.';
    } catch (e) { settingsMsg = /dnd_until|column/i.test(String(e?.message)) ? 'Do Not Disturb is not available yet on this account.' : 'Could not save. Try again.'; dnd.supported = !/dnd_until|column/i.test(String(e?.message)); }
    draw();
  };

  const settingsView = () => {
    const prefs = notifications.getPrefs(); const perm = getPermission(env); const help = permissionHelp(env);
    const set = (patch) => { notifications.setPrefs(patch); draw(); };
    const toggle = (label, checked, onChange, hint, disabled) => el(doc, 'label', { class: `flex items-start gap-2 py-1.5 text-sm ${disabled ? 'opacity-50' : ''}` },
      el(doc, 'input', { type: 'checkbox', checked: checked ? true : false, disabled: disabled ? true : false, onchange: (e) => onChange(e.target.checked) }), el(doc, 'span', {}, label, hint ? el(doc, 'span', { class: 'block text-[11px] text-white/40', text: hint }) : null));
    const sec = (title, ...kids) => el(doc, 'fieldset', { class: 'border-t border-white/5 pt-3 mt-3' }, el(doc, 'legend', { class: 'text-xs uppercase tracking-wide text-white/40 pr-2', text: title }), ...kids);
    const canVibrate = typeof env.navigator?.vibrate === 'function';
    const soundOn = prefs.sound.enabled && !prefs.sound.silent;
    const vol = el(doc, 'input', { type: 'range', min: '0', max: '100', step: '5', 'aria-label': 'Sound volume', class: 'w-full', disabled: !soundOn ? true : false, onchange: (e) => set({ sound: { volume: Number(e.target.value) / 100 } }) });
    vol.value = String(Math.round(prefs.sound.volume * 100));
    const preview = (kind, label) => el(doc, 'button', { type: 'button', class: 'px-2.5 py-1 text-xs rounded border border-white/15 hover:border-white/40', onclick: () => { notifications.sound.play(kind, { force: true }); if (prefs.vibrate && canVibrate) env.navigator.vibrate(kind === 'priority' ? [200, 80, 200] : [100]); } }, label);
    const dndLeft = dnd.until && new Date(dnd.until) > new Date() ? new Date(dnd.until).toLocaleString() : null;
    const tomorrow8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return d.toISOString(); };
    return [el(doc, 'div', { class: 'flex-1 overflow-y-auto p-4' },
      el(doc, 'button', { type: 'button', class: 'text-xs text-secondary hover:text-white', onclick: () => { view = 'list'; settingsMsg = ''; draw(); } }, '← Back'),
      el(doc, 'h3', { class: 'text-base font-semibold mt-2', text: 'Notification settings for this device' }),
      sec('Where alerts appear',
        toggle('In-app toasts while this page is open', prefs.toasts, (v) => set({ toasts: v })),
        toggle('Desktop notifications when this tab is in the background', prefs.desktop, (v) => set({ desktop: v }), perm === 'granted' ? 'Allowed by your browser.' : perm === 'denied' ? 'Blocked in your browser.' : perm === 'unsupported' ? 'Not supported here.' : 'Not allowed yet.', perm === 'unsupported'),
        perm === 'default' ? el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg bg-white text-black text-sm font-medium', onclick: async () => { await requestPermission(env); draw(); } }, 'Allow desktop notifications') : null,
        help ? el(doc, 'p', { class: 'text-xs text-amber-200 mt-1', text: help }) : null,
        toggle('Unread count on the app icon and tab title', prefs.badge, (v) => set({ badge: v })),
        toggle('Only high-priority alerts on this device', prefs.highPriorityOnly, (v) => set({ highPriorityOnly: v }), 'Everything still appears in this list.')),
      sec('Sound',
        toggle('Play a sound for new alerts', prefs.sound.enabled, (v) => set({ sound: { enabled: v } })),
        toggle('Silent mode (no sounds at all)', prefs.sound.silent, (v) => set({ sound: { silent: v } })),
        vol,
        el(doc, 'div', { class: 'flex flex-wrap gap-2 mt-2' }, preview('lead', 'Preview: new lead'), preview('priority', 'Preview: high priority'), preview('complete', 'Preview: finished'), preview('error', 'Preview: error')),
        el(doc, 'details', { class: 'mt-2' }, el(doc, 'summary', { class: 'text-xs text-secondary cursor-pointer', text: 'Sound by category' }),
          CATEGORIES.map(([k, l]) => toggle(l, prefs.sound.categories[k] !== false, (v) => set({ sound: { categories: { ...prefs.sound.categories, [k]: v } } }))))),
      sec('Vibration', toggle('Vibrate for new alerts', prefs.vibrate, (v) => set({ vibrate: v }), canVibrate ? null : 'This device does not support vibration.', !canVibrate)),
      sec('Do Not Disturb',
        dnd.supported ? el(doc, 'div', { class: 'flex flex-wrap gap-2 items-center' },
          dndLeft ? el(doc, 'span', { class: 'text-xs text-secondary', text: `On until ${dndLeft}` }) : null,
          el(doc, 'button', { type: 'button', class: 'px-2.5 py-1 text-xs rounded border border-white/15', onclick: () => setDnd(new Date(Date.now() + 3600000).toISOString()) }, 'Pause push and e-mail for 1 hour'),
          el(doc, 'button', { type: 'button', class: 'px-2.5 py-1 text-xs rounded border border-white/15', onclick: () => setDnd(tomorrow8()) }, 'Until tomorrow 8:00'),
          dndLeft ? el(doc, 'button', { type: 'button', class: 'px-2.5 py-1 text-xs rounded border border-white/15', onclick: () => setDnd(null) }, 'Turn off') : null)
          : el(doc, 'p', { class: 'text-xs text-secondary', text: 'Do Not Disturb is not available yet on this account.' }),
        el(doc, 'p', { class: 'text-[11px] text-white/40 mt-1', text: 'Alerts still appear in this list. Quiet hours and the alert types you push are set under Alert types and push.' })),
      sec('Test and manage',
        el(doc, 'div', { class: 'flex flex-wrap gap-2' },
          el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-white/15 text-sm', onclick: () => { notifications.notify({ type: 'system.test', category: 'system', priority: 'high', title: 'Test notification', message: 'This is how alerts look on this device.', persist: false, dedupe: `test:${Date.now()}` }); settingsMsg = 'Test sent. Switch to another tab to see the desktop version.'; draw(); } }, 'Send a test notification'),
          el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-white/15 text-sm', onclick: () => { try { env.sessionStorage?.setItem(OPEN_FLAG, '1'); } catch { /* ignore */ } close(); navigate?.('timeline'); } }, 'Alert types, push and quiet hours'),
          el(doc, 'button', { type: 'button', class: 'px-3 py-1.5 rounded-lg border border-red-400/40 text-red-300 text-sm', onclick: (e) => { const b = e.currentTarget; if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = 'Click again to delete all history'; return; } store.clearHistory().then(() => { rows = []; settingsMsg = 'History cleared.'; draw(); }).catch(() => { settingsMsg = 'Could not clear history.'; draw(); }); } }, 'Clear notification history'))),
      settingsMsg ? el(doc, 'p', { class: 'mt-3 text-xs text-sky-200', role: 'status', text: settingsMsg }) : null)];
  };

  // ---------------------------------------------------------------- frame
  function draw() {
    if (!open) return;
    place();
    const head = el(doc, 'header', { class: 'flex items-center justify-between gap-2 px-3 py-2 border-b border-white/5' },
      el(doc, 'h2', { class: 'text-sm font-semibold', text: filters.archived ? 'Archived' : 'Notifications' }),
      el(doc, 'div', { class: 'flex items-center gap-1' },
        el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-xs text-secondary hover:text-white disabled:opacity-40', disabled: store.total === 0 ? true : false, onclick: async () => { try { await store.markAllRead(); rows.forEach((r) => { r.read_at = r.read_at || new Date().toISOString(); }); } catch (e) { error = e?.message || 'Could not mark all as read'; } draw(); } }, 'Mark all read'),
        el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-xs text-secondary hover:text-white', onclick: () => { filters.archived = !filters.archived; view = 'list'; load(true); } }, filters.archived ? 'Inbox' : 'Archived'),
        el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-xs text-secondary hover:text-white', 'aria-label': 'Notification settings', onclick: () => { view = view === 'settings' ? 'list' : 'settings'; if (view === 'settings') loadDnd(); draw(); } }, 'Settings'),
        el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-xs text-secondary hover:text-white', 'aria-label': expanded ? 'Shrink' : 'Expand', onclick: () => { expanded = !expanded; draw(); } }, expanded ? 'Shrink' : 'Expand'),
        el(doc, 'button', { type: 'button', class: 'px-2 py-1 text-sm text-secondary hover:text-white', 'aria-label': 'Close notifications', onclick: () => close() }, '✕')));
    const keepScroll = panel.querySelector('[data-nc-scroll]')?.scrollTop || 0;
    panel.replaceChildren(head, ...(view === 'settings' ? settingsView() : view === 'detail' && selected ? detailView() : listView()));
    const sc = panel.querySelector('[data-nc-scroll]'); if (sc) sc.scrollTop = keepScroll;
  }

  function show() {
    if (open) return; open = true; view = 'list'; selected = null; root.classList.remove('hidden'); backdrop.classList.remove('hidden'); draw(); load(true);
    store.refresh();
    const first = panel.querySelector('input[type=search]'); first?.focus?.();
  }
  function close() {
    if (!open) return; open = false; root.classList.add('hidden'); backdrop.classList.add('hidden'); clearTimeout(searchTimer); clearTimeout(refreshTimer);
    // The anchor may be a function, so the target is chosen now: a bell that was on screen when the center opened can be hidden by now.
    try { (typeof anchor === 'function' ? anchor() : anchor)?.focus?.(); } catch { /* ignore */ }
  }
  doc.addEventListener('keydown', (e) => { if (open && e.key === 'Escape') { e.stopPropagation(); close(); } });

  return {
    element: root,
    toggle(a) { anchor = a || anchor; open ? close() : show(); },
    open: show, close, isOpen: () => open,
    destroy() { offStore(); clearTimeout(searchTimer); clearTimeout(refreshTimer); root.remove(); backdrop.remove(); },
  };
}
