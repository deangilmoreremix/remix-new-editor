import { mountStudioChrome } from '../lib/studioChrome.js';
import { createHeroSection } from '../lib/thumbnails.js';
import { openSocialPublish } from '../lib/socialPublishHelpers.js';
import { loadGenerationHistory } from '../lib/generationHistory.js';
import socialPublishing from '../lib/socialPublishing.js';
import {
  authorizeScheduling, browserTimeZone, cancelScheduledPost, duplicateScheduledPost, getPreviewUrls, getScheduleState, listScheduledPosts,
  publishScheduledPostNow, rescheduleScheduledPost, resolveUnknownPost, retryFailedPost, updateScheduledPost,
} from '../lib/socialSchedule.js';
import { summarizePosts } from '../lib/scheduledPostsView.js';
import {
  accountsIn, dayOf, filterPosts, formatDateTime, formatDayHeading, formatMonthTitle, isValidTimeZone, PLATFORM_META, shiftAnchor,
  STATUS_FILTERS, weekDays,
} from '../lib/schedulerCalendar.js';
import { el, renderDay, renderMonth, renderQueue, renderWeek } from './scheduler/calendarViews.js';
import { renderPostDetail } from './scheduler/postDetail.js';
import { openBulkSchedule } from './scheduler/bulkDialog.js';
import { renderHistory } from './scheduler/historyPanel.js';

const CALENDAR_TABS = ['Calendar', 'Schedule', 'History', 'Analytics'];
const REFRESH_MS = 30_000;
const PREVIEW_TTL_MS = 50 * 60 * 1000; // signed preview links last an hour
const PREFS_KEY = 'smartvideo.scheduler.prefs';

const TAB_ON = 'px-4 py-2 rounded-lg text-xs font-bold bg-white text-black shadow transition-all';
const TAB_OFF = 'px-4 py-2 rounded-lg text-xs font-bold text-gray-500 hover:text-white hover:bg-white/10 transition-all';
const SEG_ON = 'px-3 py-1.5 text-xs font-bold bg-white text-black';
const SEG_OFF = 'px-3 py-1.5 text-xs font-bold text-white/60 hover:text-white hover:bg-white/10';
const CTRL = 'rounded-lg bg-white/5 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-lime-400/60';

const VIEWS = [['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['list', 'Queue']];
const PLATFORMS = Object.keys(PLATFORM_META);

function readPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}
function writePrefs(prefs) {
  try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch { /* private mode / blocked storage */ }
}

function timeZoneChoices(current) {
  let all = [];
  try { all = Intl.supportedValuesOf('timeZone'); } catch { /* older browsers */ }
  return [...new Set([current, browserTimeZone(), 'UTC', ...all])].filter(isValidTimeZone);
}

export function SmartVideoScheduler() {
  const container = document.createElement('div');
  container.className = 'studio-short-scroll w-full h-full flex flex-col bg-app-bg overflow-hidden relative';
  mountStudioChrome(container, { currentRoute: 'smart-video-scheduler', title: 'Smart Video Scheduler' });

  const prefs = readPrefs();
  let activeTab = 'Calendar';
  let posts = [];
  let loading = true;
  let loadError = null;
  let notice = null; // { kind: 'ok' | 'error', text }
  let noticeTimer = null;
  let scheduleState = { authorized: true, paused: false };
  let selectedId = null;
  let detailSig = '';
  let previews = {};
  let previewsAt = 0;
  const previewAsked = new Set();
  let resultsSlot = null;
  let drawer = null;

  const startZone = isValidTimeZone(prefs.tz) ? prefs.tz : browserTimeZone();
  const filters = { platforms: new Set(), account: '', status: 'all', query: '' };
  const historyFilters = { from: '', to: '', platform: '', account: '', campaign: '', status: 'all', query: '' };
  const view = {
    mode: VIEWS.some(([id]) => id === prefs.view) ? prefs.view : 'month',
    tz: startZone,
    weekStart: prefs.weekStart === 1 ? 1 : 0,
    anchor: dayOf(new Date(), startZone),
  };

  // The one object the views read; refreshed in place before every render.
  const ctx = {
    tz: view.tz, locale: undefined, weekStart: view.weekStart, anchor: view.anchor, posts: [], allPosts: [], previews, selectedId: null,
    authorized: true, dragId: null,
    onSelect: (post, startMode) => showDetail(post, { startMode: ['edit', 'resolve', 'confirm-publish'].includes(startMode) ? startMode : 'view' }),
    onMove: (post, date) => moveTo(post, date),
    onOpenDay: (day) => { view.anchor = day; setView('day'); },
  };

  const wrapper = el('div', 'flex flex-col flex-1 overflow-hidden');
  const topBar = el('div', 'px-4 md:px-8 pt-6 pb-4 shrink-0');

  const hero = createHeroSection('smart-video-scheduler', 'h-28 md:h-40 mb-4');
  if (hero) {
    const heroText = el('div', 'absolute bottom-0 left-0 right-0 p-5 z-10 flex items-end justify-between');
    const heroCopy = el('div');
    heroCopy.appendChild(el('h1', 'text-2xl md:text-4xl font-black text-white tracking-tight mb-1', 'Smart Video Scheduler'));
    heroCopy.appendChild(el('p', 'text-white/60 text-sm max-w-md', 'Schedule posts to YouTube, TikTok, Instagram and Facebook'));
    heroText.appendChild(heroCopy);
    hero.appendChild(heroText);
    topBar.appendChild(hero);
  }
  wrapper.appendChild(topBar);

  const tabBar = el('div', 'px-4 md:px-8 pb-2 shrink-0 flex items-center gap-1');
  const tabButtons = {};
  CALENDAR_TABS.forEach((tab) => {
    const btn = el('button', tab === activeTab ? TAB_ON : TAB_OFF, tab);
    btn.type = 'button';
    btn.onclick = () => selectTab(tab);
    tabButtons[tab] = btn;
    tabBar.appendChild(btn);
  });
  wrapper.appendChild(tabBar);

  const contentArea = el('div', 'flex-1 overflow-y-auto px-4 md:px-8 pb-24');
  wrapper.appendChild(contentArea);
  container.appendChild(wrapper);

  function selectTab(tab) {
    activeTab = tab;
    Object.entries(tabButtons).forEach(([key, b]) => { b.className = key === activeTab ? TAB_ON : TAB_OFF; });
    renderTabContent();
  }

  function openScheduler() {
    openSocialPublish({
      mode: 'schedule',
      onScheduled: () => {
        selectTab('Calendar');
        load();
        loadState(); // the first scheduled post stores the key, so authorization may have just changed
      },
    });
  }

  function primaryButton(label) {
    const btn = el('button', 'px-5 py-2.5 rounded-xl text-sm font-bold bg-lime-400 text-black hover:bg-lime-300 transition-all', label);
    btn.type = 'button';
    btn.onclick = openScheduler;
    return btn;
  }

  function message(title, body, withButton) {
    const box = el('div', 'flex flex-col items-center justify-center py-20 text-center gap-3');
    box.appendChild(el('h3', 'text-lg font-bold text-white', title));
    if (body) box.appendChild(el('p', 'text-sm text-white/50 max-w-md', body));
    if (withButton) box.appendChild(primaryButton('Schedule a post'));
    return box;
  }

  function say(kind, text) {
    notice = { kind, text };
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { notice = null; if (container.isConnected) renderTabContent(); }, 7000);
    renderTabContent();
  }

  // ------------------------------------------------------------------ actions (every one is saved on the server, never only in the page)

  async function moveTo(post, date) {
    try {
      await rescheduleScheduledPost(post.id, date);
      await load();
      say('ok', `Moved to ${formatDateTime(date, view.tz)}.`);
    } catch (e) {
      await load();
      say('error', e.message || 'Could not move the post.');
    }
  }

  async function perform(name, post, args) {
    switch (name) {
      case 'reschedule':
        await rescheduleScheduledPost(post.id, args);
        return post.status === 'draft' ? `Scheduled for ${formatDateTime(args, view.tz)}.` : `Moved to ${formatDateTime(args, view.tz)}.`;
      case 'update':
        await updateScheduledPost(post.id, args);
        return 'Changes saved.';
      case 'publish_now':
        await publishScheduledPostNow(post.id);
        return scheduleState.paused
          ? 'Queued. Scheduled publishing is paused right now, so it goes out as soon as it resumes.'
          : 'Queued. It is sent on the next run, within about a minute.';
      case 'cancel':
        await cancelScheduledPost(post.id);
        return post.status === 'draft' ? 'Draft deleted.' : 'Post cancelled.';
      case 'duplicate': {
        const copy = await duplicateScheduledPost(post.id);
        if (copy?.target_id) selectedId = copy.target_id;
        return 'Copied to a draft. Set a time to schedule it.';
      }
      case 'retry':
        await retryFailedPost(post.id);
        return 'Queued again. It is sent on the next run, within about a minute.';
      case 'reconnect':
        await authorizeScheduling();
        await loadState(); // Publish now and Retry appear as soon as the key is stored
        return 'Reconnected. Waiting posts will go out at their time.';
      case 'resolve':
        await resolveUnknownPost(post.id, args.outcome, args.postUrl);
        return args.outcome === 'published' ? 'Marked as published.' : 'Copied back to a draft. Nothing is sent until you schedule it again.';
      default:
        throw new Error('That action is not available.');
    }
  }

  async function onAction(name, post, args) {
    let note;
    try {
      note = await perform(name, post, args);
    } catch (e) {
      await load();
      const fresh = posts.find((p) => p.id === post.id);
      if (fresh && selectedId === post.id) showDetail(fresh, { error: e.message });
      throw e;
    }
    await load();
    const fresh = posts.find((p) => p.id === selectedId);
    if (fresh) showDetail(fresh, { notice: note });
    else closeDetail();
    return note;
  }

  // ------------------------------------------------------------------ detail panel

  const signature = (p) => `${p.id}|${p.status}|${p.run_at}|${p.attempts}|${p.error_code || ''}|${JSON.stringify(p.payload || {})}`;

  function closeDetail() {
    selectedId = null;
    detailSig = '';
    drawer?.remove();
    drawer = null;
    if (container.isConnected) renderTabContent();
  }

  function showDetail(post, extra = {}) {
    selectedId = post.id;
    detailSig = signature(post);
    drawer?.remove();
    ctx.tz = view.tz;
    ctx.previews = previews;
    ctx.allPosts = posts;
    drawer = renderPostDetail(post, {
      ...ctx,
      ...extra,
      posts,
      onClose: closeDetail,
      onAction,
      authorized: scheduleState.authorized || post.status === 'authorization_required',
    });
    container.appendChild(drawer);
    renderTabContent();
    ensurePreviews();
  }

  // A refresh only rebuilds the panel when the post really changed and nobody is in the middle of editing it.
  function refreshDetail() {
    if (!selectedId || !drawer) return;
    const fresh = posts.find((p) => p.id === selectedId);
    if (!fresh) { closeDetail(); return; }
    if (signature(fresh) !== detailSig && drawer.dataset.mode === 'view') showDetail(fresh);
  }

  // ------------------------------------------------------------------ previews of uploaded files (they live in a private bucket)

  async function ensurePreviews() {
    if (previewsAt && Date.now() - previewsAt > PREVIEW_TTL_MS) { previewAsked.clear(); previews = {}; ctx.previews = previews; }
    const want = posts.filter((p) => p.has_stored_media && !previewAsked.has(p.id)).slice(0, 100).map((p) => p.id);
    if (want.length === 0) return;
    want.forEach((id) => previewAsked.add(id));
    try {
      const got = await getPreviewUrls(want);
      previews = { ...previews, ...got };
      ctx.previews = previews;
      previewsAt = Date.now();
      if (container.isConnected && !ctx.dragId) renderTabContent();
    } catch { /* previews are a nicety: the calendar works without them */ }
  }

  // ------------------------------------------------------------------ calendar tab

  function setView(mode) {
    view.mode = mode;
    writePrefs({ ...readPrefs(), view: mode });
    renderTabContent();
  }

  function heading() {
    if (view.mode === 'month') return formatMonthTitle(view.anchor, undefined);
    if (view.mode === 'week') {
      const d = weekDays(view.anchor, view.weekStart);
      return `${formatDayHeading(d[0], view.tz, undefined, { month: 'short', day: 'numeric' })} – ${formatDayHeading(d[6], view.tz, undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    if (view.mode === 'day') return formatDayHeading(view.anchor, view.tz, undefined);
    return 'Queue';
  }

  function navButton(label, nav, aria, onClick, wide) {
    const b = el('button', wide ? 'px-3 py-1.5 rounded-lg border border-white/15 text-xs font-bold text-white hover:bg-white/10' : 'w-8 h-8 rounded-lg border border-white/15 text-white hover:bg-white/10', label);
    b.type = 'button';
    b.dataset.nav = nav;
    b.setAttribute('aria-label', aria);
    b.onclick = onClick;
    return b;
  }

  function toolbar() {
    const bar = el('div', 'flex flex-col gap-3 pt-2 pb-3');
    const row1 = el('div', 'flex items-center gap-2 flex-wrap');

    if (view.mode !== 'list') {
      row1.append(
        navButton('Today', 'today', 'Go to today', () => { view.anchor = dayOf(new Date(), view.tz); renderTabContent(); }, true),
        navButton('‹', 'prev', 'Previous', () => { view.anchor = shiftAnchor(view.mode, view.anchor, -1); renderTabContent(); }),
        navButton('›', 'next', 'Next', () => { view.anchor = shiftAnchor(view.mode, view.anchor, 1); renderTabContent(); }),
      );
    }
    const title = el('h2', 'text-base font-bold text-white mr-auto', heading());
    title.dataset.role = 'calendar-title';
    row1.appendChild(title);

    const seg = el('div', 'inline-flex rounded-lg overflow-hidden border border-white/15');
    VIEWS.forEach(([id, label]) => {
      const b = el('button', id === view.mode ? SEG_ON : SEG_OFF, label);
      b.type = 'button';
      b.dataset.view = id;
      b.onclick = () => setView(id);
      seg.appendChild(b);
    });
    row1.appendChild(seg);
    const add = el('button', 'px-3 py-1.5 rounded-lg text-xs font-bold bg-lime-400 text-black hover:bg-lime-300', '+ New post');
    add.type = 'button';
    add.dataset.action = 'new-post';
    add.onclick = openScheduler;
    row1.appendChild(add);
    bar.appendChild(row1);

    const row2 = el('div', 'flex items-center gap-2 flex-wrap');
    PLATFORMS.forEach((p) => {
      const on = filters.platforms.has(p);
      const chip = el('button', `px-2.5 py-1.5 rounded-lg text-xs font-bold border ${on ? 'border-lime-400/60 bg-lime-400/10 text-white' : 'border-white/15 text-white/60 hover:text-white'}`, PLATFORM_META[p].label);
      chip.type = 'button';
      chip.dataset.platform = p;
      chip.setAttribute('aria-pressed', String(on));
      chip.onclick = () => { if (on) filters.platforms.delete(p); else filters.platforms.add(p); renderTabContent(); };
      row2.appendChild(chip);
    });

    const acct = el('select', CTRL);
    acct.dataset.filter = 'account';
    acct.setAttribute('aria-label', 'Filter by connected account');
    const all = el('option', '', 'All accounts');
    all.value = '';
    acct.appendChild(all);
    accountsIn(posts).forEach((a) => {
      const o = el('option', '', `${PLATFORM_META[a.platform]?.label || a.platform} · account ${a.id} (${a.count})`);
      o.value = a.id;
      acct.appendChild(o);
    });
    acct.value = filters.account;
    acct.onchange = () => { filters.account = acct.value; renderTabContent(); };
    row2.appendChild(acct);

    const status = el('select', CTRL);
    status.dataset.filter = 'status';
    status.setAttribute('aria-label', 'Filter by status');
    STATUS_FILTERS.forEach((f) => { const o = el('option', '', f.label); o.value = f.id; status.appendChild(o); });
    status.value = filters.status;
    status.onchange = () => { filters.status = status.value; renderTabContent(); };
    row2.appendChild(status);

    const search = el('input', `${CTRL} w-44`);
    search.type = 'search';
    search.placeholder = 'Search title, caption, video';
    search.value = filters.query;
    search.dataset.filter = 'query';
    search.setAttribute('aria-label', 'Search posts');
    // only the results are redrawn, so the box keeps focus while typing
    search.oninput = () => { filters.query = search.value; renderResults(); };
    row2.appendChild(search);

    const zone = el('select', `${CTRL} max-w-[190px]`);
    zone.dataset.filter = 'tz';
    zone.setAttribute('aria-label', 'Time zone');
    timeZoneChoices(view.tz).forEach((z) => { const o = el('option', '', z.replace(/_/g, ' ')); o.value = z; zone.appendChild(o); });
    zone.value = view.tz;
    zone.onchange = () => {
      if (!isValidTimeZone(zone.value)) return;
      writePrefs({ ...readPrefs(), tz: zone.value });
      view.tz = zone.value;
      view.anchor = dayOf(new Date(), zone.value);
      if (drawer && selectedId) { const p = posts.find((x) => x.id === selectedId); if (p) showDetail(p); } else renderTabContent();
    };
    row2.appendChild(zone);
    bar.appendChild(row2);
    return bar;
  }

  function banners() {
    const wrap = el('div', 'flex flex-col gap-2');
    if (scheduleState.paused) {
      const b = el('div', 'rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200', 'Scheduled publishing is paused for maintenance. Your posts are safe and go out when it resumes.');
      b.setAttribute('role', 'status');
      b.dataset.banner = 'paused';
      wrap.appendChild(b);
    }
    const needAuth = posts.filter((p) => p.status === 'authorization_required');
    if (needAuth.length > 0) {
      const b = el('div', 'rounded-lg border border-orange-400/30 bg-orange-500/10 px-3 py-2 text-sm text-orange-200 flex items-center gap-3 flex-wrap');
      b.dataset.banner = 'authorization';
      b.appendChild(el('span', 'flex-1', `${needAuth.length} post${needAuth.length === 1 ? ' needs' : 's need'} you to reconnect before ${needAuth.length === 1 ? 'it' : 'they'} can publish.`));
      const btn = el('button', 'text-xs px-3 py-1.5 rounded-lg bg-orange-400 text-black font-bold hover:bg-orange-300', 'Reconnect');
      btn.type = 'button';
      btn.onclick = async () => {
        try { await authorizeScheduling(); await Promise.all([load(), loadState()]); say('ok', 'Reconnected. Waiting posts will go out at their time.'); } catch (e) { say('error', e.message || 'Could not reconnect.'); }
      };
      b.appendChild(btn);
      wrap.appendChild(b);
    }
    if (notice) {
      const n = el('div', `rounded-lg border px-3 py-2 text-sm ${notice.kind === 'error' ? 'border-red-400/30 bg-red-500/10 text-red-300' : 'border-emerald-400/30 bg-emerald-500/10 text-emerald-300'}`, notice.text);
      n.setAttribute('role', notice.kind === 'error' ? 'alert' : 'status');
      n.dataset.banner = 'notice';
      wrap.appendChild(n);
    }
    if (loadError) wrap.appendChild(el('div', 'text-sm text-red-300', loadError));
    return wrap;
  }

  function renderResults() {
    if (!resultsSlot) return;
    const visible = filterPosts(posts, filters);
    ctx.allPosts = posts;
    ctx.posts = visible;
    ctx.tz = view.tz;
    ctx.anchor = view.anchor;
    ctx.weekStart = view.weekStart;
    ctx.selectedId = selectedId;
    ctx.previews = previews;
    ctx.authorized = scheduleState.authorized;
    resultsSlot.replaceChildren();
    if (view.mode === 'list' && visible.length === 0) {
      resultsSlot.appendChild(message(
        posts.length === 0 ? 'Nothing scheduled yet' : 'No posts match your filters',
        posts.length === 0 ? 'Posts you schedule appear here and on the calendar.' : 'Clear a filter or the search box to see more.',
        posts.length === 0,
      ));
      return;
    }
    const draw = { month: renderMonth, week: renderWeek, day: renderDay, list: renderQueue }[view.mode];
    resultsSlot.appendChild(draw(ctx));
    if (posts.length === 0) resultsSlot.appendChild(el('p', 'text-xs text-white/40 pt-3', 'Nothing scheduled yet. Use "New post" to schedule one.'));
    ensurePreviews();
  }

  function renderCalendar() {
    if (loading && posts.length === 0) return message('Loading your schedule…');
    if (loadError && posts.length === 0) return message('Could not load your schedule', loadError);
    const wrap = el('div', 'flex flex-col');
    wrap.appendChild(banners());
    wrap.appendChild(toolbar());
    resultsSlot = el('div', 'pb-6');
    wrap.appendChild(resultsSlot);
    renderResults();
    return wrap;
  }

  function openBulk() {
    openBulkSchedule({
      tz: view.tz,
      existing: posts,
      listAccounts: () => socialPublishing.listAccounts(socialPublishing.getExternalUserId()),
      loadLibrary: loadGenerationHistory,
      onDone: (results) => {
        const made = results.filter((r) => r.status === 'scheduled').length;
        load();
        loadState();
        if (made > 0) say('ok', `${made} post${made === 1 ? '' : 's'} scheduled. They are on your calendar.`);
      },
    });
  }

  function renderSchedule() {
    const box = el('div', 'flex flex-col items-center justify-center py-16 text-center gap-4');
    box.appendChild(el('h3', 'text-lg font-bold text-white', 'Schedule posts'));
    box.appendChild(el('p', 'text-sm text-white/50 max-w-md',
      'Schedule one post with the Publish window, or schedule many videos at once with a caption template, a start time, an interval and a daily limit. You review every post before anything is sent. Your Muapi key is stored encrypted only until the posts have published.'));
    const row = el('div', 'flex flex-wrap items-center justify-center gap-3');
    row.appendChild(primaryButton('Schedule a post'));
    const bulk = el('button', 'px-5 py-2.5 rounded-xl text-sm font-bold border border-white/20 text-white hover:bg-white/10 transition-all', 'Bulk schedule');
    bulk.type = 'button';
    bulk.dataset.action = 'bulk-schedule';
    bulk.onclick = openBulk;
    row.appendChild(bulk);
    box.appendChild(row);
    return box;
  }

  function renderHistoryTab() {
    if (loading && posts.length === 0) return message('Loading…');
    return renderHistory({ posts, tz: view.tz, filters: historyFilters, onChange: () => renderTabContent() });
  }

  function renderAnalytics() {
    if (loading && posts.length === 0) return message('Loading…');
    const s = summarizePosts(posts);
    if (s.total === 0) return message('No posts yet', 'Counts for scheduled, published and failed posts appear here once you schedule something.');
    const wrap = el('div', 'pt-4 flex flex-col gap-4');
    const grid = el('div', 'grid grid-cols-2 md:grid-cols-4 gap-3');
    [['Scheduled', s.scheduled + s.inFlight], ['Published', s.published], ['Failed', s.failed], ['Total', s.total - s.cancelled]].forEach(([label, value]) => {
      const card = el('div', 'p-4 rounded-xl bg-white/5 border border-white/10');
      card.appendChild(el('div', 'text-2xl font-black text-white', String(value)));
      card.appendChild(el('div', 'text-xs text-white/50 mt-1', label));
      grid.appendChild(card);
    });
    wrap.appendChild(grid);
    const platforms = Object.entries(s.byPlatform);
    if (platforms.length) {
      wrap.appendChild(el('div', 'text-sm text-white/60', platforms.map(([p, n]) => `${PLATFORM_META[p]?.label || p}: ${n}`).join('  ·  ')));
    }
    wrap.appendChild(el('p', 'text-xs text-white/40', 'These are your own scheduling counts. Views and engagement from the platforms are not available yet.'));
    return wrap;
  }

  function renderTabContent() {
    contentArea.replaceChildren();
    const node = activeTab === 'Calendar' ? renderCalendar()
      : activeTab === 'Schedule' ? renderSchedule()
        : activeTab === 'History' ? renderHistoryTab() : renderAnalytics();
    contentArea.appendChild(node);
  }

  async function load() {
    try {
      posts = await listScheduledPosts();
      loadError = null;
    } catch (e) {
      loadError = e.message || 'Could not load your schedule.';
    }
    loading = false;
    if (ctx.dragId) return; // never rebuild the page under a drag in progress
    renderTabContent();
    refreshDetail();
  }

  async function loadState() {
    try { scheduleState = await getScheduleState(); } catch { /* unknown: the server still enforces every rule */ }
    if (container.isConnected && !ctx.dragId) renderTabContent();
  }

  // Keep statuses fresh while the page is open; stops once it leaves the DOM.
  const timer = setInterval(() => {
    if (!container.isConnected) { clearInterval(timer); return; }
    if (document.hidden) return;
    load();
  }, REFRESH_MS);

  renderTabContent();
  load();
  loadState();
  return container;
}
