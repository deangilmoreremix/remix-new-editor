/**
 * Projects panel: list/grid of saved timeline projects with search, filters,
 * sorting, cards and a six-tab detail view. DOM-only (matches the editor's
 * panel pattern); all I/O comes through injected `deps`.
 *
 * deps:
 *   getClient(): Promise<supabase client>
 *   getPublished(ids): Promise<{[projectId]: {id, published, slug?}}>
 *   getStats(ids):     Promise<{[projectId]: stats}|null>   (null/absent => unavailable)
 *   getRetention?(videoId): Promise<{positionPercent, retentionPercent}[]>   (optional override for the card's heatmap strip;
 *                      by default the panel asks `video_retention_curve` through getClient())
 *   getCurrentProjectId(): string|null
 *   onOpen(row), onCreate(), onPreview(row), onExport(row),
 *   onShare(row), onToast(msg, type)
 *   tabs?: { analytics, audience, retarget, notifications }  each (host, ctx) => void
 */
import {
  listProjects, loadProject, renameProject, duplicateProject, deleteProject, toCard, filterCards,
} from './projectStore.js';
import { heatBuckets, heatBarHeight } from './analytics/heatBuckets.js';
import { loadRetentionCurves } from './analytics/retentionLoader.js';

export const DETAIL_TABS = Object.freeze([
  ['overview', 'Overview'],
  ['analytics', 'Analytics'],
  ['audience', 'Audience'],
  ['retarget', 'Retarget'],
  ['notifications', 'Notifications'],
  ['share', 'Publish & Share'],
]);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const fmtDuration = (s) => {
  if (s == null) return '—';
  const total = Math.round(s);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};
export const fmtDate = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
};
const metric = (v, suffix = '') => (v == null ? '<span class="prj-na" title="Not collected yet">—</span>' : `${v}${suffix}`);
const RENDER_LABEL = { not_rendered: 'Not rendered', rendering: 'Rendering', complete: 'Rendered', failed: 'Render failed' };

// Cards fetch at most this many retention curves at a time (one request per published video).
const HEAT_CONCURRENCY = 4;

/** The heatmap strip for one card: bars from the video's retention curve. */
export function heatStripHtml(points) {
  const buckets = heatBuckets(points, 34);
  if (!buckets.length) return '';
  const first = Math.round(Number(points[0]?.retentionPercent) || 0);
  const last = Math.round(Number(points[points.length - 1]?.retentionPercent) || 0);
  return `<span class="prj-heat-cap">Where viewers stay</span>`
    + `<div class="prj-heat" role="img" aria-label="Audience retention across the video: starts at ${first}%, ends at ${last}%">`
    + buckets.map((v) => `<span style="height:${heatBarHeight(v)}%"></span>`).join('')
    + '</div>';
}

const HEAT_NOTES = {
  unpublished: 'Publish and share this video to see where viewers stay.',
  unwatched: 'No viewer data yet. Share your video to see where viewers stay.',
  unavailable: 'Viewer data is not available right now.',
};

/**
 * The same area with no bars yet: a muted strip plus an honest note (never made-up numbers).
 * @param {'loading'|'unpublished'|'unwatched'|'unavailable'} state
 */
export function heatPlaceholderHtml(state) {
  const note = HEAT_NOTES[state];
  return `<span class="prj-heat-cap">Where viewers stay</span>`
    + `<div class="prj-heat prj-heat-empty" role="img" aria-label="${esc(note || 'Loading viewer data')}">`
    + Array.from({ length: 34 }, () => '<span></span>').join('')
    + '</div>'
    + (note ? `<span class="prj-heat-note">${esc(note)}</span>` : '');
}

/** A completed (rendered) video always shows the heatmap area; so does any video that already has viewer data. */
export const wantsHeat = (c) => c.renderStatus === 'complete' || (c.published && !!c.publishedId && (c.plays || 0) > 0);
/** A curve can only exist for a published video that has been played. */
export const canHaveHeat = (c) => c.published && !!c.publishedId && (c.plays || 0) > 0;


export function renderProjectsPanel(host, deps) {
  const ui = { view: 'grid', search: '', published: 'all', render: 'all', followUp: false, sort: 'updated', selected: null, tab: 'overview' };
  let cards = [];
  let rows = {};
  let loading = true;
  let error = null;
  let alive = true;
  let unread = null;
  let portfolio = null; // owner-wide numbers (unique viewers de-duplicated across videos); null => derived from the cards
  let tabCleanup = null; // set by tabs that mount something (e.g. React) and need tearing down
  const heat = {};    // published video id -> retention points (fills in after the cards are drawn)
  const heatMiss = {}; // published video id -> true once its curve came back empty or failed
  let heatRun = 0;    // bumps on every refresh so a slow response from an older run is ignored

  host.classList.add('prj-root');
  host.innerHTML = `
    <div class="prj-title"><div><h3 class="prj-h">My Video Projects</h3><p class="prj-sub">Everything you have saved, published and measured</p></div><span class="prj-pill">Timeline Editor</span></div>
    <div class="prj-summary" data-role="summary"></div>
    <div class="prj-head">
      <label class="prj-searchbox"><span aria-hidden="true">⌕</span><input class="prj-search" type="search" placeholder="Search projects..." aria-label="Search projects" /></label>
      <button type="button" class="prj-filter-btn" data-toggle-filters aria-expanded="false" aria-controls="prj-filters" aria-label="Filters and sorting">☰</button>
      <button class="primary-btn prj-new" type="button">＋ New project</button>
    </div>
    <div class="prj-filters" id="prj-filters" role="group" aria-label="Project filters" hidden>
      <select class="text-input" data-f="published" aria-label="Published status">
        <option value="all">All</option><option value="published">Published</option><option value="unpublished">Unpublished</option></select>
      <select class="text-input" data-f="render" aria-label="Render status">
        <option value="all">Any render</option><option value="not_rendered">Not rendered</option><option value="complete">Rendered</option><option value="failed">Failed</option></select>
      <select class="text-input" data-f="sort" aria-label="Sort">
        <option value="updated">Last modified</option><option value="created">Created</option><option value="name">Name</option>
        <option value="viewed">Most viewed</option><option value="engaged">Most engaged</option><option value="leads">Most leads</option></select>
      <label class="prj-chk"><input type="checkbox" data-f="followUp" /> Needs follow-up</label>
      <span class="prj-views" role="group" aria-label="View">
        <button type="button" class="mini-btn active" data-view="grid" aria-pressed="true">▦</button>
        <button type="button" class="mini-btn" data-view="list" aria-pressed="false">☰</button>
      </span>
    </div>
    <div class="prj-body" data-role="body"></div>
    <div class="prj-detail" data-role="detail" hidden></div>`;

  const $ = (s) => host.querySelector(s);
  const body = $('[data-role="body"]');
  host.querySelector('[data-toggle-filters]').addEventListener('click', (e) => { const f = $('#prj-filters'); f.hidden = !f.hidden; e.currentTarget.setAttribute('aria-expanded', String(!f.hidden)); });
  const detail = $('[data-role="detail"]');

  const toast = (m, t) => deps.onToast?.(m, t);

  async function refresh() {
    loading = true; error = null; draw();
    try {
      const client = await deps.getClient();
      let all = [];
      for (let offset = 0; offset < 1000; offset += 200) {            // a row filter needs the whole list, not just the newest page
        const page = await listProjects(client, { limit: 200, offset });
        all = all.concat(page);
        if (page.length < 200 || !deps.filterRows) break;
      }
      const list = deps.filterRows ? deps.filterRows(all) : all; // e.g. the new editor only lists its own projects
      const ids = list.map((r) => r.id);
      const [pub, stats] = await Promise.all([
        deps.getPublished ? deps.getPublished(ids).catch(() => ({})) : {},
        deps.getStats ? deps.getStats(ids).catch(() => null) : null,
      ]);
      unread = deps.getUnread ? await deps.getUnread().catch(() => null) : null;
      portfolio = deps.getPortfolio ? await deps.getPortfolio().catch(() => null) : null;
      rows = Object.fromEntries(list.map((r) => [r.id, r]));
      cards = list.map((r) => toCard(r, { published: pub?.[r.id] || null, stats: stats?.[r.id] || null }));
    } catch (e) {
      error = e.message || 'Could not load projects';
    }
    loading = false;
    if (alive) draw();
    if (alive && !error) loadHeat();
  }

  /** Fetch each published video's retention curve (a few at a time) and paint its card's strip as it arrives. */
  async function loadHeat() {
    const run = ++heatRun;
    // Only videos that have been played can have a curve; everything else keeps its card unchanged.
    const ids = [...new Set(cards.filter(canHaveHeat).map((c) => c.publishedId))];
    // Keep the strips already shown while they reload; drop the ones that no longer apply.
    Object.keys(heat).forEach((k) => { if (!ids.includes(k)) delete heat[k]; });
    Object.keys(heatMiss).forEach((k) => delete heatMiss[k]);
    if (!ids.length) return;
    const stale = () => !alive || run !== heatRun;
    const got = (videoId, points) => {
      if (stale()) return;
      if (Array.isArray(points) && points.length) { heat[videoId] = points; delete heatMiss[videoId]; } else { heatMiss[videoId] = true; }
      paintHeat(videoId);
    };

    if (deps.getRetention) {
      // A host-supplied fetcher answers for one video at a time (a few in parallel).
      let next = 0;
      const worker = async () => {
        while (!stale() && next < ids.length) {
          const videoId = ids[next++];
          let points = null;
          try { points = await deps.getRetention(videoId); } catch { points = null; } // a failed request just leaves the strip out
          got(videoId, points);
        }
      };
      await Promise.all(Array.from({ length: Math.min(HEAT_CONCURRENCY, ids.length) }, worker));
      return;
    }

    // Default: one request for every video (falls back to one per video inside the loader).
    let curves = {};
    try {
      const client = await deps.getClient();
      curves = await loadRetentionCurves(client, ids, { period: '30d', concurrency: HEAT_CONCURRENCY, isCancelled: stale, onCurve: (id, points) => got(id, points) });
    } catch { curves = {}; }
    if (stale()) return;
    // Anything that came back without a curve is marked, so its card says so instead of loading forever.
    ids.filter((id) => !curves[id] && !heat[id]).forEach((id) => got(id, null));
  }

  /** What a card's heatmap area shows right now. */
  function heatInner(c) {
    // Cached bars are only shown while the card still qualifies (e.g. plays did not drop to zero).
    if (canHaveHeat(c) && heat[c.publishedId]) return heatStripHtml(heat[c.publishedId]);
    if (!c.published) return heatPlaceholderHtml('unpublished');
    if (!canHaveHeat(c)) return heatPlaceholderHtml('unwatched');
    return heatPlaceholderHtml(heatMiss[c.publishedId] ? 'unavailable' : 'loading');
  }

  function paintHeat(videoId) {
    const card = cards.find((x) => x.publishedId === videoId);
    if (!card) return;
    host.querySelectorAll('[data-heat]').forEach((slot) => {
      if (slot.dataset.heat === videoId) slot.innerHTML = heatInner(card);
    });
  }

  function summaryHtml() {
    const withStats = cards.filter((c) => c.hasStats);
    const sum = (k) => (withStats.length ? withStats.reduce((a, c) => a + (c[k] || 0), 0) : null);
    const compact = (v) => (v == null ? '—' : v >= 10000 ? `${(v / 1000).toFixed(1)}K`.replace('.0K', 'K') : v >= 1000 ? `${(v / 1000).toFixed(1)}K` : String(v));
    const p = portfolio;
    const num = (v) => (v == null ? null : Number(v));
    const plays = p ? num(p.plays) : sum('plays');
    const leads = p ? num(p.leads) : sum('leads');
    // Unique viewers are de-duplicated ACROSS videos by the database; per-video counts are never added together.
    const unique = p ? (num(p.plays) > 0 && !num(p.unique_viewers) ? null : num(p.unique_viewers)) : null;
    const top = p?.top_video ? `${p.top_video.title} (${compact(num(p.top_video.plays))})` : '—';
    const main = [['Published videos', p ? num(p.published_videos) : cards.filter((c) => c.published).length], ['Total plays · 30 days', plays], ['Leads · 30 days', leads]];
    const rest = [
      ['CTA clicks', p ? (num(p.cta_clicks) ?? 0) + (num(p.call_clicks) ?? 0) : sum('ctaClicks'), 'num'],
      ['Unique viewers', unique, 'num'],
      ['Active this week', p ? num(p.videos_with_recent_engagement) : null, 'num'],
      ['Unread alerts', unread, 'num'],
      ['Follow-ups', cards.filter((c) => c.needsFollowUp).length, 'num'],
    ];
    return `<div class="prj-stats-main">${main.map(([l, v]) => `<div class="prj-stat prj-stat-lg"><span>${l}</span><b>${compact(v)}</b></div>`).join('')}</div>
      <div class="prj-stats-rest">${rest.map(([l, v]) => `<div class="prj-stat"><b>${compact(v)}</b><span>${l}</span></div>`).join('')}${p ? `<div class="prj-stat" title="Highest-performing video in the last 30 days"><span>Top video</span><b style="font-weight:600">${esc(top)}</b></div>` : ''}</div>`;
  }

  /** The one obvious next step for a project. */
  function primaryAction(c) {
    if (!c.published) return ['publish', 'Publish'];
    if (c.needsFollowUp) return ['retarget', 'Retarget'];
    return ['analytics', 'Analytics'];
  }

  function cardHtml(c) {
    const active = deps.getCurrentProjectId?.() === c.id;
    const [act, label] = primaryAction(c);
    const thumb = c.thumbnailUrl
      ? `<img src="${esc(c.thumbnailUrl)}" alt="" loading="lazy" />`
      : '<div class="prj-thumb-empty" aria-hidden="true">🎬</div>';
    return `
      <article class="prj-card${active ? ' is-current' : ''}" data-id="${esc(c.id)}" tabindex="0" aria-label="${esc(c.name)}">
        <div class="prj-thumb">${thumb}${c.unreadNotifications ? `<span class="prj-badge" title="Unread notifications">${c.unreadNotifications}</span>` : ''}</div>
        <div class="prj-meta">
          <h4 class="prj-name">${esc(c.name)}</h4>
          <div class="prj-tags">
            <span class="prj-chip prj-status ${c.published ? 'is-published' : ''}">${c.published ? 'Published' : 'Draft'}</span>
            <span class="prj-chip">${RENDER_LABEL[c.renderStatus] || esc(c.renderStatus)}</span>
            ${c.needsFollowUp ? '<span class="prj-chip">Follow-up</span>' : ''}
            ${c.parentProjectId ? '<span class="prj-chip">Follow-up video</span>' : ''}
          </div>
          <div class="prj-line"><span>${c.plays == null ? '<span class="prj-na" title="Not collected yet">—</span>' : Number(c.plays).toLocaleString('en-US')} plays</span><span>${c.completionPct == null ? '<span class="prj-na" title="Not enough data">—</span>' : `${c.completionPct}%`} complete</span></div>
          ${wantsHeat(c) ? `<div class="prj-heat-slot"${c.publishedId ? ` data-heat="${esc(c.publishedId)}"` : ''}>${heatInner(c)}</div>` : ''}
          <div class="prj-sub">${fmtDuration(c.durationS)} · ${esc(c.aspectRatio || '—')} · Edited ${fmtDate(c.updatedAt)}</div>
        </div>
        <div class="prj-actions">
          <button type="button" class="prj-primary" data-act="${act}">${label}</button>
          <button type="button" class="mini-btn" data-act="open">Open in editor</button>
          <button type="button" class="mini-btn" data-act="details">Details</button>
          <button type="button" class="mini-btn" data-act="duplicate">Duplicate</button>
        </div>
      </article>`;
  }

  function draw() {
    $('[data-role="summary"]').innerHTML = loading || error ? '' : summaryHtml();
    body.className = `prj-body prj-${ui.view}`;
    if (loading) {
      body.innerHTML = '<div class="prj-skel" aria-busy="true"><i></i><i></i><i></i></div>';
      return;
    }
    if (error) {
      body.innerHTML = `<div class="prj-empty" role="alert"><p>${esc(error)}</p><button class="mini-btn" data-act="retry">Try again</button></div>`;
      return;
    }
    if (!cards.length) {
      body.innerHTML = '<div class="prj-empty"><p><b>No projects yet.</b><br>Save your timeline to see it here.</p><button class="primary-btn" data-act="create">Save current timeline as project</button></div>';
      return;
    }
    const shown = filterCards(cards, ui);
    if (!shown.length) {
      body.innerHTML = '<div class="prj-empty"><p>No projects match these filters.</p></div>';
      return;
    }
    body.innerHTML = shown.map(cardHtml).join('');
  }

  // -------------------------------------------------------------- detail
  function openDetail(id, tab = 'overview') {
    ui.selected = id; ui.tab = tab;
    drawDetail();
  }
  function closeDetail() { ui.selected = null; drawDetail(); }
  const openTab = (tab, opts = {}) => { ui.tab = tab; ui.tabOpts = opts; drawDetail(); };

  function drawDetail() {
    if (tabCleanup) { try { tabCleanup(); } catch { /* already unmounted */ } tabCleanup = null; }
    const c = cards.find((x) => x.id === ui.selected);
    const chrome = [...host.querySelectorAll('.prj-title, .prj-summary, .prj-head, .prj-filters')];
    if (!c) { detail.hidden = true; detail.innerHTML = ''; body.hidden = false; chrome.forEach((e) => { if (!e.matches('.prj-filters')) e.hidden = false; }); return; }
    // The list's title, stats and search are replaced by the project's own header while its detail is open.
    body.hidden = true; detail.hidden = false; chrome.forEach((e) => { e.hidden = true; });
    detail.innerHTML = `
      <div class="prj-detail-head">
        <button type="button" class="mini-btn" data-act="back">← Projects</button>
        <h3>${esc(c.name)}</h3>
      </div>
      <div class="prj-tabs" role="tablist">${DETAIL_TABS.map(([k, l]) =>
        `<button type="button" role="tab" class="mini-btn${k === ui.tab ? ' active' : ''}" aria-selected="${k === ui.tab}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div class="prj-tabpanel" data-role="tabpanel" role="tabpanel"></div>`;
    const panel = detail.querySelector('[data-role="tabpanel"]');
    const ctx = { project: rows[c.id], card: c, deps, refresh, openTab };
    if (ui.tab === 'overview') overviewTab(panel, c);
    else if (ui.tab === 'share' && !deps.tabs?.share) shareTab(panel, c);   // built-in fallback when no renderer is injected
    else if (deps.tabs?.[ui.tab]) { const r = deps.tabs[ui.tab](panel, ctx, ui.tabOpts || {}); ui.tabOpts = {}; if (typeof r === 'function') tabCleanup = r; }
    else panel.innerHTML = `<div class="prj-empty"><p>${c.published
      ? 'No data has been collected for this video yet.'
      : 'Publish this video to start collecting viewer data.'}</p></div>`;
  }

  function overviewTab(panel, c) {
    panel.innerHTML = `
      <div class="prj-ov">
        <div class="prj-thumb prj-thumb-lg">${c.thumbnailUrl ? `<img src="${esc(c.thumbnailUrl)}" alt="" />` : '<div class="prj-thumb-empty">🎬</div>'}</div>
        <dl class="prj-facts">
          <div><dt>Created</dt><dd>${fmtDate(c.createdAt)}</dd></div>
          <div><dt>Last modified</dt><dd>${fmtDate(c.updatedAt)}</dd></div>
          <div><dt>Duration</dt><dd>${fmtDuration(c.durationS)}</dd></div>
          <div><dt>Aspect ratio</dt><dd>${esc(c.aspectRatio || '—')}</dd></div>
          <div><dt>Render</dt><dd>${RENDER_LABEL[c.renderStatus] || esc(c.renderStatus)}</dd></div>
          <div><dt>Status</dt><dd>${c.published ? 'Published' : 'Not published'}</dd></div>
        </dl>
      </div>
      <div class="prj-actions prj-actions-wrap">
        <button type="button" class="primary-btn" data-act="open">Open in Timeline Editor</button>
        <button type="button" class="mini-btn" data-act="preview">Preview</button>
        <button type="button" class="mini-btn" data-act="export">Render / export</button>
        <button type="button" class="mini-btn" data-act="rename">Rename</button>
        <button type="button" class="mini-btn" data-act="duplicate">Duplicate</button>
        <button type="button" class="mini-btn prj-danger" data-act="delete">Delete</button>
      </div>`;
  }

  function shareTab(panel, c) {
    const link = c.publishedId ? `${globalThis.location?.origin || ''}/watch/${encodeURIComponent(c.publishedId)}` : null;
    panel.innerHTML = `
      <p>${c.published ? 'This video is live on its hosted player, which is where clicks, calls and forms are tracked. An exported MP4 cannot contain clickable overlays.' : 'Not published. Publishing creates a hosted interactive player; your editable project is kept.'}</p>
      ${link ? `<div class="prj-link"><input class="text-input" readonly value="${esc(link)}" aria-label="Share link" /><button type="button" class="mini-btn" data-act="copy" data-link="${esc(link)}">Copy link</button></div>` : ''}
      <div class="prj-actions prj-actions-wrap"><button type="button" class="primary-btn" data-act="share">${c.published ? 'Manage publishing' : 'Publish video'}</button></div>`;
  }

  // -------------------------------------------------------------- events
  async function act(name, id, el) {
    const row = rows[id];
    try {
      if (name === 'open') await deps.onOpen(row ? await loadProject(await deps.getClient(), id) : row);
      else if (name === 'details') openDetail(id);
      else if (name === 'analytics') openDetail(id, 'analytics');
      else if (name === 'retarget') openDetail(id, 'retarget');
      else if (name === 'publish') deps.onShare?.(row);
      else if (name === 'preview') deps.onPreview?.(row);
      else if (name === 'export') deps.onExport?.(row);
      else if (name === 'share') deps.onShare?.(row);
      else if (name === 'copy') {
        if (!navigator.clipboard?.writeText) { toast('Copy is unavailable here — select the link and copy it', 'error'); return; }
        await navigator.clipboard.writeText(el.dataset.link); toast('Link copied', 'success');
      }
      else if (name === 'rename') {
        const next = globalThis.prompt('Rename project', row?.name || '');
        if (next && next.trim()) { await renameProject(await deps.getClient(), id, next); toast('Renamed', 'success'); await refresh(); drawDetail(); }
      } else if (name === 'duplicate') {
        await duplicateProject(await deps.getClient(), id); toast('Project duplicated', 'success'); await refresh();
      } else if (name === 'delete') {
        const card = cards.find((x) => x.id === id);
        // The write below takes every linked video offline whatever the card says, so the warning must never depend on the card:
        // a stale card or a failed publication lookup would otherwise hide that a live public link is about to stop working.
        const note = card?.published
          ? ' Its published video will be unpublished, so the public link stops working.'
          : ' If it has a published video, that video will be unpublished too, so its public link stops working.';
        if (globalThis.confirm(`Delete "${row?.name}"?${note} You can ask support to restore it later; leads and notifications are kept.`)) {
          const client = await deps.getClient();
          // Delete first; only then take the public videos offline, so a failed delete never leaves a live project
          // with a dead public link. Every video linked to the project is unpublished (one per published timeline).
          await deleteProject(client, id);
          // Always, not only when the card says published: a stale card must never leave a live link to a deleted project.
          const { error } = await client.from('published_videos').update({ published: false }).eq('project_id', id);
          let e2 = null;
          if (card?.publishedId) ({ error: e2 } = await client.from('published_videos').update({ published: false }).eq('id', card.publishedId));
          const unpublishError = error || e2;
          if (unpublishError) toast('Project deleted, but its public video could not be unpublished — unpublish it from the Share panel', 'error');
          else toast(card?.published ? 'Project deleted and its video unpublished' : 'Project deleted', 'success');
          // Tell the overview a project is gone, so a video it left live shows up for unpublishing without a reload. Sent
          // before the redraw, so a redraw that throws cannot swallow it (that is when an orphan most needs to show).
          try { globalThis.window?.dispatchEvent(new CustomEvent('remix:projects-changed')); } catch { /* no window */ }
          ui.selected = null; await refresh(); drawDetail();
        }
      }
    } catch (e) { toast(e.message || 'Action failed', 'error'); }
  }

  host.addEventListener('click', (e) => {
    const t = e.target.closest('[data-act],[data-tab],[data-view]');
    if (!t || !host.contains(t)) return;
    if (t.dataset.view) {
      ui.view = t.dataset.view;
      host.querySelectorAll('[data-view]').forEach((b) => { const on = b === t; b.classList.toggle('active', on); b.setAttribute('aria-pressed', String(on)); });
      draw(); return;
    }
    if (t.dataset.tab) { ui.tab = t.dataset.tab; ui.tabOpts = {}; drawDetail(); return; }
    const a = t.dataset.act;
    if (a === 'retry') return refresh();
    if (a === 'create') return deps.onCreate?.().then?.(refresh);
    if (a === 'back') return closeDetail();
    const id = t.closest('.prj-card')?.dataset.id || ui.selected;
    if (id) act(a, id, t);
  });
  host.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.classList?.contains('prj-card')) openDetail(e.target.dataset.id);
  });
  $('.prj-new').addEventListener('click', async () => { try { await deps.onCreate?.(); await refresh(); } catch (e) { toast(e.message, 'error'); } });
  let t = null;
  $('.prj-search').addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { ui.search = e.target.value; draw(); }, 150); });
  host.querySelectorAll('[data-f]').forEach((el) => el.addEventListener('change', () => {
    ui[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; draw();
  }));

  refresh();
  return {
    refresh,
    openDetail,
    /** Header bell: jump to the Notifications tab of the project with the most unread alerts. */
    async openMostUnread() {
      for (let i = 0; i < 100 && loading && alive; i += 1) await new Promise((r) => setTimeout(r, 50)); // bounded wait (5 s)
      if (!alive) return null;
      const best = cards.filter((c) => c.unreadNotifications > 0).sort((a, b) => b.unreadNotifications - a.unreadNotifications)[0];
      if (best) openDetail(best.id, 'notifications');
      return best?.id || null;
    },
    /** A studio's Retarget button: jump to one project's tab (default Retarget) once the list has loaded. Resolves to whether it was found. */
    async openProject(id, tab = 'retarget') {
      for (let i = 0; i < 100 && loading && alive; i += 1) await new Promise((r) => setTimeout(r, 50)); // bounded wait (5 s)
      if (!alive || !cards.some((c) => c.id === id)) return false;
      openDetail(id, tab);
      return true;
    },
    destroy() { alive = false; if (tabCleanup) { try { tabCleanup(); } catch { /* noop */ } tabCleanup = null; } },
    _state: () => ({ ui, cards }),
  };
}
