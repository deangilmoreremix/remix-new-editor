// Month / week / day / queue views for the Smart Video Scheduler. Pure rendering: every user action is handed back to the page
// through `ctx` callbacks, and nothing here talks to the network. All text goes in with textContent (titles and errors come from
// users and platforms), and only https links are ever used as media sources.

import { STATUS_LABELS } from '../../lib/socialSchedule.js';
import { postLink, postTitle, safeHttpUrl } from '../../lib/scheduledPostsView.js';
import {
  allowedActions, bucketByDay, bucketByHour, dayKey, dayOf, describeProblem, dropTime, formatDayHeading, formatTime, isMovable,
  monthGrid, PLATFORM_META, sameDay, weekDays, zonedParts,
} from '../../lib/schedulerCalendar.js';

export const STATUS_STYLES = {
  draft: 'bg-white/10 text-white/70',
  scheduled: 'bg-sky-500/15 text-sky-300',
  retry_scheduled: 'bg-amber-500/15 text-amber-300',
  processing: 'bg-amber-500/15 text-amber-300',
  publishing: 'bg-amber-500/15 text-amber-300',
  submitted: 'bg-amber-500/15 text-amber-300',
  published: 'bg-emerald-500/15 text-emerald-300',
  failed: 'bg-red-500/15 text-red-300',
  cancelled: 'bg-white/10 text-white/50',
  authorization_required: 'bg-orange-500/15 text-orange-300',
  outcome_unknown: 'bg-orange-500/15 text-orange-300',
};

const DOT = {
  draft: 'bg-white/40', scheduled: 'bg-sky-400', retry_scheduled: 'bg-amber-400', processing: 'bg-amber-400', publishing: 'bg-amber-400',
  submitted: 'bg-amber-400', published: 'bg-emerald-400', failed: 'bg-red-400', cancelled: 'bg-white/30',
  authorization_required: 'bg-orange-400', outcome_unknown: 'bg-orange-400',
};

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

const platformLabel = (p) => PLATFORM_META[p]?.label || p;

export function statusBadge(post) {
  return el('span', `text-[11px] px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS_STYLES[post.status] || STATUS_STYLES.cancelled}`, STATUS_LABELS[post.status] || post.status);
}

export function platformBadge(platform) {
  const meta = PLATFORM_META[platform];
  const b = el('span', `shrink-0 inline-flex items-center justify-center w-6 h-5 rounded text-[10px] font-black ${meta?.color || 'bg-white/10 text-white/60'}`, meta?.short || '?');
  b.title = platformLabel(platform);
  return b;
}

// ------------------------------------------------------------------ thumbnails (the user's own images, or the video's first frame)

function previewSources(post, ctx) {
  const stored = ctx.previews?.[post.id] || {};
  const thumb = safeHttpUrl(stored.thumbnail_url) || safeHttpUrl(post.thumbnail_url);
  const media = safeHttpUrl(stored.media_url) || safeHttpUrl(post.media_url);
  return { thumb, media };
}

/** A small preview: the post's thumbnail if it has one, else the video's first frame, else the platform badge. */
export function thumbnailEl(post, ctx, sizeClass = 'w-10 h-10') {
  const { thumb, media } = previewSources(post, ctx);
  const box = el('div', `${sizeClass} shrink-0 rounded-md overflow-hidden bg-white/5 border border-white/10 flex items-center justify-center`);
  const fallback = () => { box.replaceChildren(platformBadge(post.platform)); };
  if (thumb) {
    const img = el('img', 'w-full h-full object-cover');
    img.src = thumb;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = fallback;
    box.appendChild(img);
  } else if (media && post.media_type === 'image') {
    const img = el('img', 'w-full h-full object-cover');
    img.src = media;
    img.alt = '';
    img.loading = 'lazy';
    img.referrerPolicy = 'no-referrer';
    img.onerror = fallback;
    box.appendChild(img);
  } else if (media) {
    const v = el('video', 'w-full h-full object-cover');
    v.muted = true;
    v.preload = 'metadata';
    v.playsInline = true;
    v.src = `${media}#t=0.5`;
    v.onerror = fallback;
    box.appendChild(v);
  } else {
    fallback();
  }
  return box;
}

// ------------------------------------------------------------------ drag and drop

/** Make `node` a drop target. `compute(post)` returns the new Date for a post dropped here. */
function dropZone(node, ctx, compute) {
  node.addEventListener('dragover', (e) => {
    if (!ctx.dragId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    node.classList.add('ring-1', 'ring-lime-400/60');
  });
  node.addEventListener('dragleave', () => node.classList.remove('ring-1', 'ring-lime-400/60'));
  node.addEventListener('drop', (e) => {
    node.classList.remove('ring-1', 'ring-lime-400/60');
    const id = ctx.dragId || e.dataTransfer?.getData('text/plain');
    const post = (ctx.allPosts || ctx.posts).find((p) => p.id === id);
    ctx.dragId = null;
    if (!post || !isMovable(post)) return;
    e.preventDefault();
    ctx.onMove(post, compute(post));
  });
}

function makeDraggable(node, post, ctx) {
  if (!isMovable(post)) return;
  node.draggable = true;
  node.addEventListener('dragstart', (e) => {
    ctx.dragId = post.id;
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', post.id);
    }
    node.classList.add('opacity-40');
  });
  node.addEventListener('dragend', () => {
    ctx.dragId = null;
    node.classList.remove('opacity-40');
  });
}

// ------------------------------------------------------------------ post chip (month / week / day)

export function postChip(post, ctx, { thumb = false } = {}) {
  const chip = el('button', `w-full text-left flex items-center gap-1.5 px-1.5 py-1 rounded-md border text-[11px] leading-tight transition-colors ${
    ctx.selectedId === post.id ? 'border-lime-400/70 bg-lime-400/10' : 'border-white/10 bg-white/5 hover:bg-white/10'
  }`);
  chip.type = 'button';
  chip.dataset.postId = post.id;
  chip.dataset.status = post.status;
  chip.title = `${postTitle(post)} · ${platformLabel(post.platform)} · ${STATUS_LABELS[post.status] || post.status}`;
  chip.appendChild(el('span', `shrink-0 w-1.5 h-1.5 rounded-full ${DOT[post.status] || DOT.cancelled}`));
  if (thumb) chip.appendChild(thumbnailEl(post, ctx, 'w-7 h-7'));
  chip.appendChild(platformBadge(post.platform));
  chip.appendChild(el('span', 'shrink-0 font-bold text-white/70', formatTime(new Date(post.run_at), ctx.tz, ctx.locale)));
  chip.appendChild(el('span', 'min-w-0 truncate text-white/90', postTitle(post)));
  chip.addEventListener('click', (e) => { e.stopPropagation(); ctx.onSelect(post); });
  makeDraggable(chip, post, ctx);
  return chip;
}

// ------------------------------------------------------------------ month

const MAX_CHIPS = 3;

export function renderMonth(ctx) {
  const wrap = el('div', 'flex flex-col gap-1');
  const names = weekDays({ year: 2026, month: 1, day: 4 }, ctx.weekStart).map((d) => formatDayHeading(d, ctx.tz, ctx.locale, { weekday: 'short' }));
  const header = el('div', 'grid grid-cols-7 gap-1');
  names.forEach((n) => header.appendChild(el('div', 'text-[11px] font-bold uppercase tracking-wider text-white/40 px-1', n)));
  wrap.appendChild(header);

  const buckets = bucketByDay(ctx.posts, ctx.tz);
  const today = dayOf(new Date(), ctx.tz);
  const grid = el('div', 'grid grid-cols-7 gap-1');
  grid.dataset.view = 'month';
  monthGrid(ctx.anchor.year, ctx.anchor.month, ctx.weekStart).flat().forEach((day) => {
    const cell = el('div', `min-h-[96px] rounded-lg border p-1 flex flex-col gap-1 ${
      day.inMonth ? 'border-white/10 bg-white/[0.03]' : 'border-white/5 bg-transparent opacity-50'
    } ${sameDay(day, today) ? 'ring-1 ring-lime-400/50' : ''}`);
    cell.dataset.day = day.key;
    const top = el('div', 'flex items-center justify-between');
    const num = el('button', `text-xs font-bold ${sameDay(day, today) ? 'text-lime-300' : 'text-white/60'} hover:text-white`, String(day.day));
    num.type = 'button';
    num.title = formatDayHeading(day, ctx.tz, ctx.locale);
    num.onclick = () => ctx.onOpenDay(day);
    top.appendChild(num);
    const dayPosts = buckets.get(day.key) || [];
    if (dayPosts.length > 0) top.appendChild(el('span', 'text-[10px] text-white/40', `${dayPosts.length}`));
    cell.appendChild(top);
    dayPosts.slice(0, MAX_CHIPS).forEach((p) => cell.appendChild(postChip(p, ctx)));
    if (dayPosts.length > MAX_CHIPS) {
      const more = el('button', 'text-[11px] text-sky-300 hover:underline text-left px-1', `+${dayPosts.length - MAX_CHIPS} more`);
      more.type = 'button';
      more.onclick = () => ctx.onOpenDay(day);
      cell.appendChild(more);
    }
    dropZone(cell, ctx, (post) => dropTime(post, day, ctx.tz));
    grid.appendChild(cell);
  });
  wrap.appendChild(grid);
  return wrap;
}

// ------------------------------------------------------------------ week and day (hour rows)

const hourLabel = (h, ctx) => formatTime(new Date(Date.UTC(2026, 0, 1, h)), 'UTC', ctx.locale);

function hourGrid(days, ctx, { thumbs }) {
  const buckets = bucketByDay(ctx.posts, ctx.tz);
  const today = dayOf(new Date(), ctx.tz);
  const cols = `grid-template-columns: 56px repeat(${days.length}, minmax(0, 1fr))`;
  const wrap = el('div', 'flex flex-col');

  const head = el('div', 'grid gap-1 pb-1 sticky top-0 z-10 bg-app-bg');
  head.style.cssText = cols;
  head.appendChild(el('div'));
  days.forEach((d) => {
    const b = el('button', `text-xs font-bold text-center py-1 rounded-md hover:bg-white/10 ${sameDay(d, today) ? 'text-lime-300' : 'text-white/70'}`,
      formatDayHeading(d, ctx.tz, ctx.locale, days.length > 1 ? { weekday: 'short', month: 'short', day: 'numeric' } : { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }));
    b.type = 'button';
    b.onclick = () => ctx.onOpenDay(d);
    head.appendChild(b);
  });
  wrap.appendChild(head);

  const body = el('div', 'grid gap-1');
  body.style.cssText = cols;
  body.dataset.view = days.length > 1 ? 'week' : 'day';
  const perDayHours = days.map((d) => bucketByHour(buckets.get(d.key) || [], ctx.tz));
  for (let h = 0; h < 24; h += 1) {
    body.appendChild(el('div', 'text-[10px] text-white/40 text-right pr-2 pt-1', hourLabel(h, ctx)));
    days.forEach((d, i) => {
      const cell = el('div', `min-h-[34px] rounded border border-white/5 p-0.5 flex flex-col gap-0.5 ${sameDay(d, today) ? 'bg-lime-400/[0.03]' : 'bg-white/[0.02]'}`);
      cell.dataset.day = d.key;
      cell.dataset.hour = String(h);
      (perDayHours[i].get(h) || []).forEach((p) => cell.appendChild(postChip(p, ctx, { thumb: thumbs })));
      dropZone(cell, ctx, (post) => dropTime(post, d, ctx.tz, h));
      body.appendChild(cell);
    });
  }
  wrap.appendChild(body);
  return wrap;
}

export function renderWeek(ctx) {
  return hourGrid(weekDays(ctx.anchor, ctx.weekStart), ctx, { thumbs: false });
}

export function renderDay(ctx) {
  return hourGrid([{ ...ctx.anchor, key: dayKey(ctx.anchor) }], ctx, { thumbs: true });
}

// ------------------------------------------------------------------ queue (list)

const ACTION_LABELS = {
  edit: 'Edit', reschedule: 'Reschedule', publish_now: 'Publish now', duplicate: 'Copy to draft', cancel: 'Cancel', delete: 'Delete',
  reconnect: 'Reconnect', retry: 'Retry', resolve: 'Check & resolve', view: 'View post',
};
const QUICK = ['reconnect', 'retry', 'resolve', 'publish_now', 'edit'];

export function renderQueue(ctx) {
  const wrap = el('div', 'flex flex-col gap-5');
  wrap.dataset.view = 'list';
  const buckets = bucketByDay(ctx.posts, ctx.tz);
  [...buckets.entries()].forEach(([key, list]) => {
    const [y, m, d] = key.split('-').map(Number);
    const section = el('section', 'flex flex-col gap-2');
    section.appendChild(el('h3', 'text-xs font-bold uppercase tracking-wider text-white/50', formatDayHeading({ year: y, month: m, day: d }, ctx.tz, ctx.locale)));
    list.forEach((post) => section.appendChild(queueRow(post, ctx)));
    wrap.appendChild(section);
  });
  return wrap;
}

function queueRow(post, ctx) {
  const row = el('div', `flex items-start gap-3 p-3 rounded-xl border transition-colors ${
    ctx.selectedId === post.id ? 'border-lime-400/60 bg-lime-400/5' : 'border-white/10 bg-white/5'
  }`);
  row.dataset.postId = post.id;
  row.dataset.status = post.status;
  row.appendChild(thumbnailEl(post, ctx, 'w-14 h-14'));

  const body = el('div', 'flex-1 min-w-0');
  const titleBtn = el('button', 'block max-w-full text-left text-sm font-semibold text-white truncate hover:underline', postTitle(post));
  titleBtn.type = 'button';
  titleBtn.onclick = () => ctx.onSelect(post);
  body.appendChild(titleBtn);
  const caption = String(post.payload?.caption || post.payload?.description || '').trim();
  if (caption && caption !== postTitle(post)) body.appendChild(el('div', 'text-xs text-white/50 truncate', caption.length > 120 ? `${caption.slice(0, 119)}…` : caption));

  const meta = el('div', 'flex items-center gap-2 mt-1 flex-wrap');
  meta.appendChild(platformBadge(post.platform));
  meta.appendChild(el('span', 'text-[11px] text-white/50', `${platformLabel(post.platform)} · account ${post.account_id}`));
  meta.appendChild(el('span', 'text-[11px] text-white/70 font-semibold', formatTime(new Date(post.run_at), ctx.tz, ctx.locale)));
  meta.appendChild(statusBadge(post));
  if (post.attempts > 0) meta.appendChild(el('span', 'text-[11px] text-white/40', `attempt ${post.attempts}/${post.max_attempts}`));
  body.appendChild(meta);

  const problem = describeProblem(post);
  if (problem) {
    const box = el('div', 'mt-1 text-xs text-orange-300');
    box.appendChild(el('span', '', problem.title));
    if (problem.hint) box.appendChild(el('span', 'text-white/50', ` ${problem.hint}`));
    body.appendChild(box);
  }
  const link = post.status === 'published' ? postLink(post) : null;
  if (link) {
    const a = el('a', 'text-xs text-sky-300 underline mt-1 inline-block', 'View post');
    a.href = link;
    a.target = '_blank';
    a.rel = 'noreferrer noopener';
    body.appendChild(a);
  }
  row.appendChild(body);

  const actions = allowedActions(post, ctx);
  const quick = actions.filter((a) => QUICK.includes(a)).slice(0, 2);
  const buttons = el('div', 'flex flex-col gap-1 items-stretch shrink-0');
  quick.forEach((a) => {
    const b = el('button', 'text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/80 hover:text-white hover:bg-white/10', ACTION_LABELS[a]);
    b.type = 'button';
    b.dataset.action = a;
    b.onclick = () => ctx.onSelect(post, a);
    buttons.appendChild(b);
  });
  const open = el('button', 'text-xs px-3 py-1.5 rounded-lg text-white/50 hover:text-white', 'Details');
  open.type = 'button';
  open.onclick = () => ctx.onSelect(post);
  buttons.appendChild(open);
  row.appendChild(buttons);
  return row;
}

export { ACTION_LABELS, zonedParts };
