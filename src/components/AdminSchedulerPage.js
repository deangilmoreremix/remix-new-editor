// src/components/AdminSchedulerPage.js
//
// #/admin/scheduler: health of scheduled social publishing, for admins. Hidden (no menu or Apps entry). It shows nothing the server did
// not return: the report comes from /api/admin/scheduler, which answers only for the Clerk users listed in ADMIN_CLERK_USER_IDS. Anyone
// else (or no sign-in, or any failure) sees one plain line, with no hint of what is here. Every value is written with textContent,
// never as HTML.
//
// An administrator can look, pause and resume, and that is all. There is deliberately no button to retry, re-send or resolve a post:
// a post whose outcome is unknown is only ever resolved by its owner after checking the platform.
const el = (tag, cls = '', txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };

const LEVEL = {
  critical: 'border-red-400/50 bg-red-500/10 text-red-200',
  warning: 'border-amber-400/40 bg-amber-500/10 text-amber-100',
  info: 'border-sky-400/30 bg-sky-500/10 text-sky-100',
};
const BTN = 'px-3 py-2 rounded-lg text-xs font-bold border border-white/15 text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-50';
const BTN_DANGER = 'px-3 py-2 rounded-lg text-xs font-bold bg-red-500 text-white hover:bg-red-400 disabled:opacity-50';
const BTN_OK = 'px-3 py-2 rounded-lg text-xs font-bold bg-lime-400 text-black hover:bg-lime-300 disabled:opacity-50';

/** "2 min ago" / "3 h ago" / "never" from a timestamp, relative to `now`. */
export function formatAge(value, now = new Date()) {
  if (!value) return 'never';
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return 'never';
  const s = Math.max(0, Math.round((now.getTime() - t) / 1000));
  if (s < 60) return `${s} s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export function formatDuration(ms) {
  const n = Number(ms);
  if (ms === null || ms === undefined || !Number.isFinite(n)) return '-';
  return n < 1000 ? `${Math.round(n)} ms` : `${(n / 1000).toFixed(1)} s`;
}

const count = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? '-' : String(Number(v)));

export function AdminSchedulerPage({
  fetchImpl = (...a) => globalThis.fetch(...a),
  getToken = async () => globalThis.window?.Clerk?.session?.getToken?.() || null,
  now = () => new Date(),
  refreshMs = 30_000,
} = {}) {
  const root = el('div', 'w-full h-full overflow-y-auto bg-app-bg text-white');
  root.setAttribute('data-admin-scheduler', '');
  const inner = el('div', 'mx-auto w-full max-w-5xl px-4 py-8 md:px-8 md:py-12');
  root.appendChild(inner);

  let seq = 0;
  let data = null;
  let notice = null; // { kind: 'ok' | 'error', text }
  let refreshWarning = false; // the last reload failed while a pause or resume result is on screen
  let busy = false;
  let pausing = false; // the reason form is open
  let reason = '';
  let timer = null;

  const unavailable = () => { data = null; inner.replaceChildren(el('p', 'py-24 text-center text-sm text-white/60', 'This page is not available.')); };

  async function request(method, body) {
    let token = null;
    try { token = await getToken(); } catch { token = null; }
    if (!token) return { status: 401, body: null };
    try {
      const res = await fetchImpl('/api/admin/scheduler', {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      let parsed = null;
      try { parsed = await res.json(); } catch { parsed = null; }
      return { status: res.status, body: parsed };
    } catch {
      return { status: 0, body: null };
    }
  }

  async function load({ quiet = false, keepNotice = false } = {}) {
    const mine = ++seq;
    if (!quiet && !data) inner.replaceChildren(el('p', 'py-24 text-center text-sm text-white/50', 'Loading...'));
    const res = await request('GET');
    if (mine !== seq) return;
    if (res.status === 200 && res.body?.ok === true && res.body.overview) {
      data = res.body;
      if (notice?.refresh) notice = null; // a refresh that now works clears only its own warning, never a pause or resume result
      refreshWarning = false;
      draw();
      return;
    }
    if (data && res.status !== 401 && res.status !== 403) {
      // After a pause or resume, the result of that change is the more useful message: do not replace it with a refresh error.
      if (keepNotice && notice) refreshWarning = true; // keep the action's result AND say the counts may be stale
      else notice = { kind: 'error', text: 'Could not refresh. Showing the last report.', refresh: true };
      draw();
      return;
    }
    unavailable();
  }

  async function change(action) {
    if (busy) return;
    busy = true;
    notice = null;
    refreshWarning = false;
    draw();
    const res = await request('POST', action === 'pause' ? { action, reason: reason.trim() } : { action });
    busy = false;
    if (res.status === 200 && res.body?.ok) {
      notice = { kind: 'ok', text: action === 'pause' ? 'Scheduled publishing is paused.' : 'Scheduled publishing is running.' };
      pausing = false;
      reason = '';
      // The server confirmed the new state: show it now, so a failed reload below cannot leave the page saying the opposite.
      const s = res.body.scheduler;
      if (data && s && typeof s === 'object' && typeof s.paused === 'boolean') {
        data = { ...data, overview: { ...data.overview, scheduler: {
          ...data.overview.scheduler,
          paused: s.paused,
          paused_reason: s.paused ? s.paused_reason ?? null : null,
          paused_at: s.paused ? s.paused_at ?? null : null,
          paused_by: s.paused ? data.overview.scheduler?.paused_by ?? null : null,
          ...(typeof s.legacy_netlify_worker_enabled === 'boolean' ? { legacy_netlify_worker_enabled: s.legacy_netlify_worker_enabled } : {}),
        } } };
      }
    } else if (res.status === 409 || res.status === 400) {
      notice = { kind: 'error', text: String(res.body?.message || 'The change was refused.').slice(0, 300) };
    } else {
      notice = { kind: 'error', text: 'The change could not be made.' };
    }
    await load({ quiet: true, keepNotice: true });
  }

  function card(label, value, tone = '') {
    const c = el('div', 'p-4 rounded-xl bg-white/5 border border-white/10');
    c.appendChild(el('div', `text-2xl font-black ${tone || 'text-white'}`, count(value)));
    c.appendChild(el('div', 'text-xs text-white/50 mt-1', label));
    return c;
  }

  function section(title, node) {
    const wrap = el('section', 'mt-8');
    wrap.appendChild(el('h2', 'text-sm font-bold uppercase tracking-wider text-white/50 mb-3', title));
    wrap.appendChild(node);
    return wrap;
  }

  function kv(rows) {
    const box = el('div', 'rounded-xl border border-white/10 divide-y divide-white/5');
    rows.forEach(([k, v]) => {
      const row = el('div', 'flex items-center justify-between gap-4 px-4 py-2.5 text-sm');
      row.appendChild(el('span', 'text-white/60', k));
      row.appendChild(el('span', 'text-white text-right', v));
      box.appendChild(row);
    });
    return box;
  }

  function draw() {
    if (!data) return;
    const { overview: o, problems = [], alerts = [], usage = {} } = data;
    const sch = o.scheduler || {};
    const wk = o.worker || {};
    const q = o.queue || {};
    const at = now();
    inner.replaceChildren();

    // ---- header and switch
    const head = el('div', 'flex flex-wrap items-center gap-3');
    head.appendChild(el('h1', 'text-2xl font-black flex-1 min-w-[12rem]', 'Scheduler health'));
    const refresh = el('button', BTN, 'Refresh');
    refresh.type = 'button';
    refresh.dataset.action = 'refresh';
    refresh.onclick = () => load({ quiet: true });
    head.appendChild(refresh);
    inner.appendChild(head);

    const state = el('div', `mt-4 flex flex-wrap items-center gap-3 rounded-xl border px-4 py-3 ${sch.paused ? LEVEL.warning : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-100'}`);
    state.dataset.role = 'state';
    const stateText = sch.paused
      ? `Paused${sch.paused_by ? ` by ${sch.paused_by}` : ''}${sch.paused_at ? `, ${formatAge(sch.paused_at, at)}` : ''}${sch.paused_reason ? `: ${sch.paused_reason}` : ''}`
      : 'Running: due posts are published by the shared worker.';
    state.appendChild(el('span', 'flex-1 text-sm font-semibold', stateText));
    if (sch.paused) {
      const resume = el('button', BTN_OK, 'Resume publishing');
      resume.type = 'button';
      resume.dataset.action = 'resume';
      resume.disabled = busy;
      resume.onclick = () => change('resume');
      state.appendChild(resume);
    } else if (!pausing) {
      const pause = el('button', BTN_DANGER, 'Pause publishing');
      pause.type = 'button';
      pause.dataset.action = 'pause-open';
      pause.onclick = () => { pausing = true; draw(); };
      state.appendChild(pause);
    }
    inner.appendChild(state);

    if (!sch.paused && pausing) {
      const form = el('div', 'mt-3 flex flex-wrap items-center gap-2');
      form.dataset.role = 'pause-form';
      const input = el('input', 'flex-1 min-w-[14rem] rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-lime-400/60');
      input.type = 'text';
      input.maxLength = 300;
      input.placeholder = 'Why are you pausing? (shown in the log and on this page)';
      input.value = reason;
      input.dataset.field = 'pause-reason';
      input.setAttribute('aria-label', 'Reason for pausing publishing');
      const confirm = el('button', BTN_DANGER, 'Pause now');
      confirm.type = 'button';
      confirm.dataset.action = 'pause-confirm';
      confirm.disabled = busy || reason.trim().length < 3;
      input.oninput = () => { reason = input.value; confirm.disabled = busy || reason.trim().length < 3; };
      confirm.onclick = () => change('pause');
      const cancel = el('button', BTN, 'Cancel');
      cancel.type = 'button';
      cancel.dataset.action = 'pause-cancel';
      cancel.onclick = () => { pausing = false; reason = ''; draw(); };
      form.append(input, confirm, cancel);
      inner.appendChild(form);
    }
    if (notice) {
      const n = el('div', `mt-3 rounded-lg border px-3 py-2 text-sm ${notice.kind === 'ok' ? 'border-emerald-400/30 text-emerald-200' : 'border-red-400/40 text-red-200'}`, notice.text);
      n.dataset.role = 'notice';
      inner.appendChild(n);
    }
    if (refreshWarning) {
      const w = el('div', 'mt-2 rounded-lg border border-amber-400/40 px-3 py-2 text-sm text-amber-200', 'Could not refresh. The counts below may be out of date.');
      w.dataset.role = 'refresh-warning';
      inner.appendChild(w);
    }

    // ---- alerts
    const alertBox = el('div', 'mt-6 flex flex-col gap-2');
    alertBox.dataset.role = 'alerts';
    if (alerts.length === 0) alertBox.appendChild(el('div', 'rounded-lg border border-white/10 px-3 py-2 text-sm text-white/60', 'Nothing needs attention.'));
    alerts.forEach((a) => {
      const row = el('div', `rounded-lg border px-3 py-2 text-sm ${LEVEL[a.level] || LEVEL.info}`);
      row.dataset.alert = String(a.id || '');
      row.appendChild(el('span', 'font-bold uppercase text-[10px] tracking-wider mr-2', String(a.level || 'info')));
      row.appendChild(el('span', '', String(a.message || '')));
      alertBox.appendChild(row);
    });
    inner.appendChild(alertBox);

    // ---- queue
    const cards = el('div', 'grid grid-cols-2 md:grid-cols-5 gap-3');
    cards.append(
      card('Due now', q.due_now, q.due_now > 0 ? 'text-sky-300' : ''), card('Overdue 5+ min', q.overdue_5m, q.overdue_5m > 0 ? 'text-red-300' : ''),
      card('In flight', q.in_flight), card('Stuck', q.stuck, q.stuck > 0 ? 'text-amber-300' : ''), card('Retrying', q.retrying),
      card('Outcome unknown', q.outcome_unknown, q.outcome_unknown > 0 ? 'text-amber-300' : ''), card('Needs reconnect', q.authorization_required),
      card('Failed (24 h)', q.failed_24h, q.failed_24h > 0 ? 'text-red-300' : ''), card('Published (24 h)', q.published_24h, 'text-emerald-300'), card('Upcoming', q.upcoming),
    );
    inner.appendChild(section('Queue', cards));

    // ---- worker
    inner.appendChild(section('Worker', kv([
      ['Cron job', wk.cron_job_active === true ? 'Active' : wk.cron_job_active === false ? 'Not active' : 'Unknown'],
      ['Old Netlify scheduler', sch.legacy_netlify_worker_enabled ? 'Still enabled' : 'Off'],
      ['Last run', formatAge(wk.last_run_at, at)],
      ['Last successful run', formatAge(wk.last_ok_run_at, at)],
      ['Runs / failed runs (24 h)', `${count(wk.runs_24h)} / ${count(wk.errors_24h)}`],
      ['Average / longest run (24 h)', `${formatDuration(wk.avg_duration_ms_24h)} / ${formatDuration(wk.max_duration_ms_24h)}`],
      ['Last worker error', wk.last_error ? `${wk.last_error} (${formatAge(wk.last_error_at, at)})` : 'None'],
    ])));

    // ---- error codes
    const codes = Array.isArray(o.errors_24h) ? o.errors_24h : [];
    const codeBox = codes.length
      ? kv(codes.map((c) => [String(c.code), `${count(c.count)} post${Number(c.count) === 1 ? '' : 's'}`]))
      : el('div', 'rounded-xl border border-white/10 px-4 py-3 text-sm text-white/50', 'No failures in the last 24 hours.');
    inner.appendChild(section('Why posts failed (24 h)', codeBox));

    // ---- recent problems
    const list = el('div', 'rounded-xl border border-white/10 divide-y divide-white/5');
    list.dataset.role = 'problems';
    if (problems.length === 0) list.appendChild(el('div', 'px-4 py-3 text-sm text-white/50', 'No failed or waiting posts.'));
    problems.forEach((p) => {
      const row = el('div', 'px-4 py-3 text-sm flex flex-wrap items-center gap-x-4 gap-y-1');
      row.dataset.problem = String(p.id || '');
      row.appendChild(el('span', 'font-semibold', String(p.platform || '')));
      row.appendChild(el('span', 'text-white/70', String(p.status || '').replace(/_/g, ' ')));
      if (p.error_code) row.appendChild(el('span', 'text-white/50', String(p.error_code)));
      row.appendChild(el('span', 'text-white/50', String(p.owner || '')));
      row.appendChild(el('span', 'text-white/50', `${count(p.attempts)} attempt${Number(p.attempts) === 1 ? '' : 's'}`));
      row.appendChild(el('span', 'text-white/50', formatAge(p.updated_at, at)));
      list.appendChild(row);
    });
    inner.appendChild(section('Failed and waiting posts', list));
    inner.appendChild(el('p', 'mt-2 text-xs text-white/40', 'Posts with an unknown outcome are never re-sent from here. Only their owner can mark them published or not published, after checking the platform.'));

    // ---- usage
    const owners = o.owners || {};
    const keys = o.keys || {};
    inner.appendChild(section('Usage', kv([
      ['Worker runs, last 30 days', `${count(usage.worker_runs_30d)} (at most ${Number(usage.worker_runs_max_per_month || 0).toLocaleString('en-US')} a month, and only when posts are due)`],
      ['Stored media', usage.media_objects === null || usage.media_objects === undefined ? 'Unknown' : `${count(usage.media_objects)} files, ${usage.media_megabytes} MB`],
      ['Customers with unsent posts', `${count(owners.with_pending)} (most by one customer: ${count(owners.max_pending)} of 100)`],
      ['Stored MuAPI keys', `${count(keys.stored)} active, ${count(keys.revoked)} revoked (the keys themselves are never shown)`],
    ])));
    inner.appendChild(el('p', 'mt-6 text-xs text-white/30', `Updated ${formatAge(o.generated_at, at)}. Refreshes every 30 seconds.`));
  }

  load();
  if (refreshMs > 0) {
    timer = setInterval(() => {
      if (!root.isConnected) { clearInterval(timer); timer = null; return; }
      if (globalThis.document?.hidden || busy || pausing) return;
      load({ quiet: true });
    }, refreshMs);
  }
  root.stop = () => { if (timer) clearInterval(timer); timer = null; seq += 1; };
  return root;
}
