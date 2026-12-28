// Bulk scheduling dialog for the Smart Video Scheduler: choose videos (your library or pasted links), accounts, captions and timing,
// review and approve every post, then confirm. All planning rules live in src/lib/bulkSchedule.js (unit-tested); this file only
// draws the steps and sends the posts one at a time through the same create call the Publish window uses.
//
// Nothing is sent until the customer has reviewed the plan and ticked the confirmation. Videos already scheduled or published for the
// same accounts are skipped, and pressing Schedule twice returns the posts that already exist.

import {
  assignRequestIds, MAX_BULK_ITEMS, MAX_DAILY_LIMIT, MIN_INTERVAL_MINUTES, planBulkSchedule, planDays, renderCaptionTemplate, reviewPlan,
  runBulkSchedule, summarizeResults, templateVariables, validatePlanOptions,
} from '../../lib/bulkSchedule.js';
import { campaignTag } from '../../lib/publishingHistory.js';
import { formatDateTime, fromLocalInputValue, isValidTimeZone, PLATFORM_META, toLocalInputValue } from '../../lib/schedulerCalendar.js';
import { browserTimeZone, createScheduledPost, getScheduleState } from '../../lib/socialSchedule.js';
import { prepareScheduledMedia } from '../../lib/scheduledMedia.js';
import { el } from './calendarViews.js';

const INPUT = 'w-full rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-lime-400/60';
const BTN = 'text-xs px-3 py-2 rounded-lg border border-white/15 text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-50';
const BTN_PRIMARY = 'text-xs px-4 py-2 rounded-lg font-bold bg-lime-400 text-black hover:bg-lime-300 disabled:opacity-50';
const PLATFORM_IDS = ['youtube', 'tiktok', 'instagram', 'facebook'];
const STEPS = ['Videos', 'Accounts & captions', 'Timing', 'Review'];

function field(label, node, hint) {
  const wrap = el('label', 'flex flex-col gap-1');
  wrap.appendChild(el('span', 'text-[11px] font-bold uppercase tracking-wider text-white/40', label));
  wrap.appendChild(node);
  if (hint) wrap.appendChild(el('span', 'text-xs text-white/40', hint));
  return wrap;
}

/** "https://link, Name, https://thumbnail" per line -> items. Only https links are kept. */
export function parsePastedVideos(text) {
  const items = [];
  const seen = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const [url, name, thumb] = line.split(',').map((s) => s.trim());
    if (!url || !/^https:\/\//i.test(url) || seen.has(url)) continue;
    seen.add(url);
    items.push({
      id: url, mediaUrl: url, title: name || 'Video', thumbnail: /^https:\/\//i.test(thumb || '') ? thumb : null,
      vars: { name: name || '', title: name || '' },
    });
  }
  return items;
}

/** Library entries (generation history) that are videos, as bulk items. Their thumbnail is only used when it is a separate image. */
export function libraryItems(history) {
  return (Array.isArray(history) ? history : [])
    .filter((h) => h && h.url && /^https:\/\//i.test(h.url) && (h.type === 'video' || /\.(mp4|mov|webm)(\?|$)/i.test(h.url)))
    .map((h) => {
      const label = String(h.prompt || h.parameters?.title || 'Video').trim().slice(0, 80) || 'Video';
      const thumb = h.thumbnail_url && h.thumbnail_url !== h.url && !/\.(mp4|mov|webm)(\?|$)/i.test(h.thumbnail_url) ? h.thumbnail_url : null;
      return { id: String(h.id || h.url), mediaUrl: h.url, title: label, thumbnail: thumb, vars: { name: '', title: label } };
    });
}

/** The publish fields one platform needs, built from the caption, with the same defaults the Publish window starts with. */
export function payloadFor(platform, { title, caption, hashtags }) {
  const text = [caption, ...(hashtags || []).map((h) => `#${String(h).replace(/^#/, '')}`)].filter(Boolean).join(' ').trim();
  if (platform === 'youtube') {
    return { title: (title || caption || 'Video').slice(0, 100), description: text, tags: hashtags || [], privacy: 'public', category_id: '22', made_for_kids: false };
  }
  if (platform === 'tiktok') {
    return { title: (text || title || 'Video').slice(0, 150), privacy_level: 'PUBLIC_TO_EVERYONE', disable_comment: false, disable_duet: false, disable_stitch: false };
  }
  if (platform === 'instagram') return { caption: text, media_type: 'VIDEO', placement: 'reels', share_to_feed: true };
  return { caption: text, placement: 'timeline' };
}

/**
 * Open the dialog.
 *   deps.listAccounts()      -> connected accounts [{ id, platform_name, account_name }]
 *   deps.loadLibrary()       -> generation history entries
 *   deps.existing            -> the owner's current rows (for duplicate prevention and the pending limit)
 *   deps.onDone(results)     -> called after a run, so the page can reload
 */
export function openBulkSchedule(deps) {
  const tz0 = isValidTimeZone(deps.tz) ? deps.tz : browserTimeZone();
  const state = {
    step: 0, library: [], pasted: '', selected: new Set(), accounts: [], destinations: new Set(), accountsError: null, libraryLoading: true,
    captionTemplate: 'Hi {{name}}, I made this video for you.', titleTemplate: '{{title}}', hashtags: '', campaign: '',
    start: new Date(Date.now() + 60 * 60 * 1000), tz: tz0, interval: 60, dailyLimit: 3, windowStart: '09:00', windowEnd: '20:00',
    plan: [], captions: {}, approved: new Set(), consent: false, reviewed: false, running: false, progress: null, results: null, error: null, stop: false,
  };

  const overlay = el('div', 'fixed inset-0 z-[300] flex items-center justify-center bg-black/70 p-4');
  overlay.dataset.dialog = 'bulk-schedule';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-label', 'Bulk schedule');
  const panel = el('div', 'w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-2xl bg-[#0f0f12] border border-white/10 shadow-2xl p-5 flex flex-col gap-4');
  overlay.appendChild(panel);

  const close = () => { state.stop = true; overlay.remove(); document.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape' && !state.running) close(); };
  document.addEventListener('keydown', onKey);

  const destinations = () => state.accounts
    .filter((a) => state.destinations.has(String(a.id)))
    .map((a) => ({ platform: a.platform_name, accountId: Number(a.id) }));
  const chosenItems = () => [...state.library, ...parsePastedVideos(state.pasted)].filter((i) => state.selected.has(i.id));
  const hashtags = () => state.hashtags.split(/[\s,]+/).map((h) => h.replace(/^#/, '').trim()).filter(Boolean).slice(0, 30);

  function buildPlan() {
    const raw = planBulkSchedule({
      items: chosenItems(), start: state.start, intervalMinutes: state.interval, dailyLimit: state.dailyLimit,
      windowStart: state.windowStart, windowEnd: state.windowEnd, tz: state.tz,
    });
    state.plan = assignRequestIds(raw, destinations(), deps.existing || []);
    state.captions = {};
    state.approved = new Set(state.plan.filter((p) => p.runAt && !p.skip).map((p) => p.item.id));
    state.reviewed = false;
  }

  const captionFor = (entry) => state.captions[entry.item.id] ?? renderCaptionTemplate(state.captionTemplate, entry.item.vars);
  const titleFor = (entry) => renderCaptionTemplate(state.titleTemplate, entry.item.vars) || entry.item.title;

  async function createOne(entry) {
    const dests = destinations();
    const caption = captionFor(entry);
    const title = titleFor(entry);
    const saved = await prepareScheduledMedia({ mediaUrl: entry.item.mediaUrl, mediaType: 'video', thumbnailSource: entry.item.thumbnail || null });
    return createScheduledPost({
      targets: dests.map((d) => ({ platform: d.platform, account_id: d.accountId, payload: payloadFor(d.platform, { title, caption, hashtags: hashtags() }) })),
      mediaUrl: saved.mediaUrl, mediaPath: saved.mediaPath, mediaType: 'video', thumbnailUrl: saved.thumbnailUrl, thumbnailPath: saved.thumbnailPath,
      runAt: entry.runAt, title, caption, hashtags: hashtags(), timeZone: state.tz, studio: campaignTag(state.campaign) || 'bulk',
      authorizeUnattended: state.consent, clientRequestId: entry.requestId,
    });
  }

  async function run(onlyFailed = false) {
    const failedIds = new Set((state.results || []).filter((r) => r.status === 'failed' || r.status === 'not_attempted').map((r) => r.id));
    const toSend = state.plan
      .filter((p) => p.runAt && !p.skip && state.approved.has(p.item.id))
      .filter((p) => !onlyFailed || failedIds.has(p.item.id));
    state.running = true;
    state.stop = false;
    state.error = null;
    state.progress = { done: 0, total: toSend.length };
    draw();
    const first = await runBulkSchedule(toSend, async (entry) => {
      const post = await createOne(entry);
      // the server answers a repeated request id with the post that already exists
      return { duplicate: !!post.duplicate };
    }, {
      onProgress: (p) => { state.progress = { done: p.done, total: p.total }; drawProgress(); },
      shouldStop: () => state.stop,
    });
    const kept = onlyFailed ? (state.results || []).filter((r) => !failedIds.has(r.id)) : [];
    state.results = [...kept, ...first];
    state.running = false;
    deps.onDone?.(state.results);
    draw();
  }

  // ------------------------------------------------------------------ steps

  function stepVideos() {
    const wrap = el('div', 'flex flex-col gap-3');
    wrap.appendChild(el('p', 'text-sm text-white/60', `Choose up to ${MAX_BULK_ITEMS} videos. Each one becomes one post, sent to every account you pick.`));
    const list = el('div', 'max-h-64 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5');
    if (state.libraryLoading) list.appendChild(el('div', 'p-3 text-sm text-white/50', 'Loading your library…'));
    else if (state.library.length === 0) list.appendChild(el('div', 'p-3 text-sm text-white/50', 'No videos in your library yet. Paste links below instead.'));
    state.library.forEach((item) => list.appendChild(videoRow(item)));
    wrap.appendChild(list);

    const paste = el('textarea', `${INPUT} min-h-[84px] font-mono text-xs`);
    paste.placeholder = 'One per line:  https://link-to-video.mp4, Name, https://link-to-thumbnail.jpg  (name and thumbnail are optional)';
    paste.value = state.pasted;
    paste.dataset.field = 'pasted';
    paste.oninput = () => {
      state.pasted = paste.value;
      parsePastedVideos(state.pasted).forEach((i) => state.selected.add(i.id));
      count.textContent = counter();
    };
    wrap.appendChild(field('Or paste video links (for example your personalized videos)', paste));
    const count = el('div', 'text-xs text-white/50', '');
    const counter = () => `${chosenItems().length} selected`;
    count.textContent = counter();
    wrap.appendChild(count);
    return wrap;
  }

  function videoRow(item) {
    const row = el('label', 'flex items-center gap-3 p-2.5 hover:bg-white/5 cursor-pointer');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = state.selected.has(item.id);
    box.dataset.video = item.id;
    box.onchange = () => { if (box.checked) state.selected.add(item.id); else state.selected.delete(item.id); draw(); };
    row.appendChild(box);
    row.appendChild(el('span', 'text-sm text-white truncate', item.title));
    return row;
  }

  function stepAccounts() {
    const wrap = el('div', 'flex flex-col gap-3');
    wrap.appendChild(el('p', 'text-sm text-white/60', 'Choose the connected accounts to publish to.'));
    if (state.accountsError) wrap.appendChild(el('div', 'text-sm text-red-300', state.accountsError));
    const accounts = state.accounts;
    if (accounts.length === 0 && !state.accountsError) wrap.appendChild(el('div', 'text-sm text-white/50', 'No connected accounts found. Connect one from Publish to Social first.'));
    accounts.forEach((a) => {
      const row = el('label', 'flex items-center gap-3 p-2.5 rounded-lg border border-white/10 hover:bg-white/5 cursor-pointer');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = state.destinations.has(String(a.id));
      box.dataset.account = String(a.id);
      box.onchange = () => { if (box.checked) state.destinations.add(String(a.id)); else state.destinations.delete(String(a.id)); };
      row.appendChild(box);
      row.appendChild(el('span', 'text-sm text-white', `${PLATFORM_META[a.platform_name]?.label || a.platform_name} · ${a.account_name || a.name || `account ${a.id}`}`));
      wrap.appendChild(row);
    });

    const caption = el('textarea', `${INPUT} min-h-[84px]`);
    caption.value = state.captionTemplate;
    caption.dataset.field = 'caption-template';
    caption.oninput = () => { state.captionTemplate = caption.value; };
    wrap.appendChild(field('Caption template', caption, 'Use {{name}}, {{title}} or any variable your videos carry. You can edit each caption on the review step.'));
    const title = el('input', INPUT);
    title.value = state.titleTemplate;
    title.dataset.field = 'title-template';
    title.oninput = () => { state.titleTemplate = title.value; };
    wrap.appendChild(field('Title template (YouTube and TikTok)', title));
    const tags = el('input', INPUT);
    tags.placeholder = 'summer, offer, local';
    tags.value = state.hashtags;
    tags.oninput = () => { state.hashtags = tags.value; };
    wrap.appendChild(field('Hashtags (comma or space separated)', tags));
    const campaign = el('input', INPUT);
    campaign.placeholder = 'For example: Spring outreach';
    campaign.value = state.campaign;
    campaign.maxLength = 60;
    campaign.oninput = () => { state.campaign = campaign.value; };
    wrap.appendChild(field('Campaign name (optional, shown in Publishing history)', campaign));
    return wrap;
  }

  function stepTiming() {
    const wrap = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3');
    const start = el('input', INPUT);
    start.type = 'datetime-local';
    start.value = toLocalInputValue(state.start, state.tz);
    start.dataset.field = 'start';
    start.onchange = () => { const d = fromLocalInputValue(start.value, state.tz); if (d) state.start = d; };
    wrap.appendChild(field('Start', start));

    const zone = el('select', INPUT);
    let zones = [];
    try { zones = Intl.supportedValuesOf('timeZone'); } catch { /* older browsers */ }
    [...new Set([state.tz, browserTimeZone(), 'UTC', ...zones])].filter(isValidTimeZone).forEach((z) => { const o = el('option', '', z.replace(/_/g, ' ')); o.value = z; zone.appendChild(o); });
    zone.value = state.tz;
    zone.dataset.field = 'tz';
    zone.onchange = () => { if (!isValidTimeZone(zone.value)) return; const wall = toLocalInputValue(state.start, state.tz); state.tz = zone.value; const d = fromLocalInputValue(wall, state.tz); if (d) state.start = d; draw(); };
    wrap.appendChild(field('Time zone', zone));

    const interval = el('input', INPUT);
    interval.type = 'number';
    interval.min = String(MIN_INTERVAL_MINUTES);
    interval.value = String(state.interval);
    interval.dataset.field = 'interval';
    interval.oninput = () => { state.interval = Number(interval.value); };
    wrap.appendChild(field('Minutes between posts', interval, `At least ${MIN_INTERVAL_MINUTES}, to stay gentle on the platforms.`));

    const daily = el('input', INPUT);
    daily.type = 'number';
    daily.min = '1';
    daily.max = String(MAX_DAILY_LIMIT);
    daily.value = String(state.dailyLimit);
    daily.dataset.field = 'daily-limit';
    daily.oninput = () => { state.dailyLimit = Number(daily.value); };
    wrap.appendChild(field('Posts per day, at most', daily));

    const w0 = el('input', INPUT);
    w0.type = 'time';
    w0.value = state.windowStart;
    w0.dataset.field = 'window-start';
    w0.onchange = () => { state.windowStart = w0.value; };
    wrap.appendChild(field('Post no earlier than', w0));
    const w1 = el('input', INPUT);
    w1.type = 'time';
    w1.value = state.windowEnd;
    w1.dataset.field = 'window-end';
    w1.onchange = () => { state.windowEnd = w1.value; };
    wrap.appendChild(field('Post no later than', w1));
    return wrap;
  }

  function stepReview() {
    const wrap = el('div', 'flex flex-col gap-3');
    const dests = destinations();
    const pending = (deps.existing || []).filter((p) => ['draft', 'scheduled', 'retry_scheduled', 'authorization_required', 'processing', 'submitted', 'publishing'].includes(p.status)).length;
    // posts the customer unticked are simply left out of the review (they are neither sent nor reported as skipped)
    const review = reviewPlan(state.plan.filter((p) => p.skip || !p.runAt || state.approved.has(p.item.id)), dests, { pending });

    if (state.results) return stepResults(wrap);

    wrap.appendChild(el('p', 'text-sm text-white/60', `${dests.length} account${dests.length === 1 ? '' : 's'} · ${state.plan.length} video${state.plan.length === 1 ? '' : 's'}. Untick a post to leave it out, or edit its caption.`));
    const days = planDays(state.plan, state.tz);
    if (days.length) wrap.appendChild(el('p', 'text-xs text-white/40', `${days.length} day${days.length === 1 ? '' : 's'}: ${days.slice(0, 6).map((d) => `${d.key} (${d.count})`).join(', ')}${days.length > 6 ? ', …' : ''}`));

    const missing = new Set();
    templateVariables(state.captionTemplate).forEach((v) => { if (state.plan.some((p) => !(v in (p.item.vars || {})))) missing.add(v); });
    if (missing.size) wrap.appendChild(el('div', 'text-xs text-amber-300', `Some videos have no value for ${[...missing].map((m) => `{{${m}}}`).join(', ')}; it is left blank.`));

    const table = el('div', 'max-h-72 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5');
    state.plan.forEach((entry) => {
      const row = el('div', 'p-2.5 flex flex-col gap-1.5');
      const top = el('label', 'flex items-center gap-3');
      const box = el('input');
      box.type = 'checkbox';
      box.dataset.approve = entry.item.id;
      box.checked = state.approved.has(entry.item.id) && !entry.skip && !!entry.runAt;
      box.disabled = !!entry.skip || !entry.runAt;
      box.onchange = () => { if (box.checked) state.approved.add(entry.item.id); else state.approved.delete(entry.item.id); state.reviewed = false; draw(); };
      top.appendChild(box);
      top.appendChild(el('span', 'text-sm text-white truncate flex-1', entry.item.title));
      const when = entry.skip ? 'Already scheduled or published' : entry.runAt ? formatDateTime(entry.runAt, state.tz) : 'No time left within 90 days';
      top.appendChild(el('span', `text-xs ${entry.skip || !entry.runAt ? 'text-amber-300' : 'text-white/60'}`, when));
      row.appendChild(top);
      if (!entry.skip && entry.runAt) {
        const cap = el('input', INPUT);
        cap.value = captionFor(entry);
        cap.dataset.caption = entry.item.id;
        cap.maxLength = 5000;
        cap.oninput = () => { state.captions[entry.item.id] = cap.value; };
        row.appendChild(cap);
      }
      table.appendChild(row);
    });
    wrap.appendChild(table);

    review.errors.forEach((m) => wrap.appendChild(el('div', 'text-sm text-red-300', m)));
    review.warnings.forEach((m) => wrap.appendChild(el('div', 'text-sm text-amber-300', m)));

    const consent = el('label', 'flex items-start gap-2 text-sm text-white/80');
    const cBox = el('input');
    cBox.type = 'checkbox';
    cBox.checked = state.consent;
    cBox.dataset.field = 'consent';
    cBox.onchange = () => { state.consent = cBox.checked; draw(); };
    consent.append(cBox, el('span', '', 'Allow SmartVideo to publish these posts with my MuAPI key while I am away. Publishing is charged to my own MuAPI account.'));
    wrap.appendChild(consent);
    const ok = el('label', 'flex items-start gap-2 text-sm text-white/80');
    const rBox = el('input');
    rBox.type = 'checkbox';
    rBox.checked = state.reviewed;
    rBox.dataset.field = 'reviewed';
    rBox.onchange = () => { state.reviewed = rBox.checked; draw(); };
    ok.append(rBox, el('span', '', `I reviewed these ${review.sendable} post${review.sendable === 1 ? '' : 's'} and want to schedule them.`));
    wrap.appendChild(ok);
    wrap.dataset.canSend = String(review.ok && state.consent && state.reviewed && review.sendable > 0);
    wrap.dataset.sendCount = String(review.sendable);
    return wrap;
  }

  function stepResults(wrap) {
    const s = summarizeResults(state.results);
    const box = el('div', 'rounded-lg border border-white/10 bg-white/5 p-3 text-sm text-white');
    box.dataset.role = 'bulk-summary';
    box.textContent = `${s.scheduled} scheduled${s.duplicate ? `, ${s.duplicate} already existed` : ''}${s.skipped ? `, ${s.skipped} skipped` : ''}${s.failed ? `, ${s.failed} failed` : ''}${s.notAttempted ? `, ${s.notAttempted} not attempted` : ''}.`;
    wrap.appendChild(box);
    const list = el('div', 'max-h-64 overflow-y-auto rounded-lg border border-white/10 divide-y divide-white/5');
    const titles = new Map(state.plan.map((p) => [p.item.id, p.item.title]));
    state.results.forEach((r) => {
      const row = el('div', 'p-2.5 flex items-center gap-3 text-sm');
      row.appendChild(el('span', 'text-white truncate flex-1', titles.get(r.id) || r.id));
      const bad = r.status === 'failed' || r.status === 'not_attempted';
      row.appendChild(el('span', bad ? 'text-red-300' : 'text-emerald-300', r.error ? `${r.status.replace('_', ' ')}: ${r.error}` : r.status));
      list.appendChild(row);
    });
    wrap.appendChild(list);
    return wrap;
  }

  // ------------------------------------------------------------------ frame

  let progressEl = null;
  function drawProgress() {
    if (!progressEl || !state.progress) return;
    progressEl.textContent = `Scheduling ${state.progress.done} of ${state.progress.total}…`;
  }

  function validateStep() {
    if (state.step === 0 && chosenItems().length === 0) return 'Choose at least one video.';
    if (state.step === 0 && chosenItems().length > MAX_BULK_ITEMS) return `Choose at most ${MAX_BULK_ITEMS} videos.`;
    if (state.step === 1 && destinations().length === 0) return 'Choose at least one connected account.';
    if (state.step === 2) {
      const problem = validatePlanOptions({ intervalMinutes: state.interval, dailyLimit: state.dailyLimit, windowStart: state.windowStart, windowEnd: state.windowEnd, tz: state.tz, start: state.start });
      if (problem) return problem;
    }
    return null;
  }

  function draw() {
    panel.replaceChildren();
    const head = el('div', 'flex items-center gap-3');
    head.appendChild(el('h2', 'text-lg font-black text-white flex-1', 'Bulk schedule'));
    const x = el('button', BTN, 'Close');
    x.type = 'button';
    x.dataset.action = 'close';
    x.disabled = state.running;
    x.onclick = close;
    head.appendChild(x);
    panel.appendChild(head);

    const steps = el('div', 'flex gap-1 flex-wrap');
    STEPS.forEach((name, i) => steps.appendChild(el('span', `px-2.5 py-1 rounded-full text-xs font-bold ${i === state.step ? 'bg-white text-black' : 'bg-white/5 text-white/50'}`, `${i + 1}. ${name}`)));
    panel.appendChild(steps);

    const body = [stepVideos, stepAccounts, stepTiming, stepReview][state.step]();
    panel.appendChild(body);
    if (state.error) panel.appendChild(el('div', 'text-sm text-red-300', state.error));

    const foot = el('div', 'flex items-center gap-2 pt-1');
    progressEl = el('span', 'text-xs text-white/60 flex-1', '');
    foot.appendChild(progressEl);
    if (state.running) {
      drawProgress();
      const stop = el('button', BTN, 'Stop after this post');
      stop.type = 'button';
      stop.onclick = () => { state.stop = true; stop.disabled = true; };
      foot.appendChild(stop);
    } else if (state.results) {
      const bad = state.results.some((r) => r.status === 'failed' || r.status === 'not_attempted');
      if (bad) {
        const retry = el('button', BTN, 'Try the failed ones again');
        retry.type = 'button';
        retry.dataset.action = 'retry-failed';
        retry.onclick = () => run(true);
        foot.appendChild(retry);
      }
      const done = el('button', BTN_PRIMARY, 'Done');
      done.type = 'button';
      done.onclick = close;
      foot.appendChild(done);
    } else {
      if (state.step > 0) {
        const back = el('button', BTN, 'Back');
        back.type = 'button';
        back.dataset.action = 'back';
        back.onclick = () => { state.step -= 1; state.error = null; draw(); };
        foot.appendChild(back);
      }
      if (state.step < 3) {
        const next = el('button', BTN_PRIMARY, state.step === 2 ? 'Review plan' : 'Next');
        next.type = 'button';
        next.dataset.action = 'next';
        next.onclick = () => {
          const problem = validateStep();
          if (problem) { state.error = problem; draw(); return; }
          state.error = null;
          if (state.step === 2) {
            try { buildPlan(); } catch (e) { state.error = e.message; draw(); return; }
          }
          state.step += 1;
          draw();
        };
        foot.appendChild(next);
      } else {
        const go = el('button', BTN_PRIMARY, `Schedule ${body.dataset.sendCount || 0} post${body.dataset.sendCount === '1' ? '' : 's'}`);
        go.type = 'button';
        go.dataset.action = 'schedule';
        go.disabled = body.dataset.canSend !== 'true';
        go.onclick = () => run(false);
        foot.appendChild(go);
      }
    }
    panel.appendChild(foot);
  }

  document.body.appendChild(overlay);
  draw();

  // The library, the accounts and the sign-in state load in the background; the dialog is usable straight away.
  Promise.resolve().then(async () => {
    try { state.library = libraryItems(await deps.loadLibrary()); } catch { state.library = []; }
    state.libraryLoading = false;
    try {
      const list = await deps.listAccounts();
      state.accounts = (Array.isArray(list) ? list : []).filter((a) => PLATFORM_IDS.includes(a.platform_name));
    } catch (e) {
      state.accountsError = e?.message || 'Could not load connected accounts.';
    }
    try { await getScheduleState(); } catch { /* the server checks again on every post */ }
    if (overlay.isConnected && !state.running) draw();
  });

  return { overlay, close, state };
}
