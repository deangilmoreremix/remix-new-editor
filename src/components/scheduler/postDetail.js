// The detail panel of the Smart Video Scheduler: preview, status, per-destination results and every action the post allows.
// It never changes anything itself: each action goes to `ctx.onAction(name, post, args)` (the page calls the server) and the panel
// shows the answer. The server and database re-check every action, so a button that is shown for a post the worker has just
// picked up simply gets a clear "already started publishing" answer.

import { postLink, postTitle, safeHttpUrl } from '../../lib/scheduledPostsView.js';
import {
  allowedActions, describeProblem, formatDateTime, fromLocalInputValue, PLATFORM_META, toLocalInputValue,
} from '../../lib/schedulerCalendar.js';
import { ACTION_LABELS, el, platformBadge, statusBadge, thumbnailEl } from './calendarViews.js';

const INPUT = 'w-full rounded-lg bg-white/5 border border-white/15 px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-lime-400/60';
const BTN = 'text-xs px-3 py-2 rounded-lg border border-white/15 text-white/80 hover:text-white hover:bg-white/10 disabled:opacity-50';
const BTN_PRIMARY = 'text-xs px-3 py-2 rounded-lg font-bold bg-lime-400 text-black hover:bg-lime-300 disabled:opacity-50';
const BTN_DANGER = 'text-xs px-3 py-2 rounded-lg border border-red-400/40 text-red-300 hover:bg-red-500/10 disabled:opacity-50';

function field(label, input) {
  const wrap = el('label', 'flex flex-col gap-1');
  wrap.appendChild(el('span', 'text-[11px] font-bold uppercase tracking-wider text-white/40', label));
  wrap.appendChild(input);
  return wrap;
}

function textInput(value, { multiline = false, max } = {}) {
  const input = multiline ? el('textarea', `${INPUT} min-h-[96px]`) : el('input', INPUT);
  if (!multiline) input.type = 'text';
  input.value = value ?? '';
  if (max) input.maxLength = max;
  return input;
}

function checkbox(label, checked) {
  const wrap = el('label', 'flex items-center gap-2 text-sm text-white/80');
  const box = el('input');
  box.type = 'checkbox';
  box.checked = !!checked;
  wrap.appendChild(box);
  wrap.appendChild(el('span', '', label));
  return { wrap, box };
}

function select(options, value) {
  const s = el('select', INPUT);
  options.forEach(([v, label]) => {
    const o = el('option', '', label);
    o.value = v;
    s.appendChild(o);
  });
  s.value = value;
  return s;
}

/** The editable fields for a platform, mirroring what the Publish window sends. Returns { nodes, collect() }. */
function editFields(post) {
  const p = post.payload || {};
  const nodes = [];
  const readers = [];
  // The value each control shows when it opens is the baseline (a select shows its default when the post stored nothing), so
  // an untouched control is never reported as a change.
  const add = (key, node, read) => { nodes.push(node); readers.push([key, read, read()]); };

  if (post.platform === 'youtube' || post.platform === 'tiktok') {
    const title = textInput(p.title, { max: 200 });
    add('title', field('Title', title), () => title.value);
  }
  if (post.platform === 'youtube') {
    const desc = textInput(p.description, { multiline: true, max: 5000 });
    add('description', field('Description', desc), () => desc.value);
    const privacy = select([['public', 'Public'], ['unlisted', 'Unlisted'], ['private', 'Private']], p.privacy || 'public');
    add('privacy', field('Visibility', privacy), () => privacy.value);
  }
  if (post.platform === 'tiktok') {
    const privacy = select([
      ['PUBLIC_TO_EVERYONE', 'Public'], ['MUTUAL_FOLLOW_FRIENDS', 'Mutual followers'], ['FOLLOWER_OF_CREATOR', 'Followers'], ['SELF_ONLY', 'Only me'],
    ], p.privacy_level || 'PUBLIC_TO_EVERYONE');
    add('privacy_level', field('Who can watch', privacy), () => privacy.value);
    [['disable_comment', 'Turn off comments'], ['disable_duet', 'Turn off duets'], ['disable_stitch', 'Turn off stitches']].forEach(([key, label]) => {
      const c = checkbox(label, p[key]);
      add(key, c.wrap, () => c.box.checked);
    });
  }
  if (post.platform === 'instagram' || post.platform === 'facebook') {
    const caption = textInput(p.caption, { multiline: true, max: 5000 });
    add('caption', field('Caption', caption), () => caption.value);
  }
  return {
    nodes,
    /** Only the fields that changed. */
    collect() {
      const out = {};
      readers.forEach(([key, read, before]) => {
        const next = read();
        if (typeof next === 'boolean' ? next !== before : String(next) !== String(before ?? '')) out[key] = next;
      });
      return out;
    },
  };
}

/**
 * ctx: { tz, locale, authorized, previews, posts (all loaded posts), onClose(), onAction(name, post, args) -> Promise,
 *        startMode? }
 */
export function renderPostDetail(post, ctx) {
  const drawer = el('aside', 'absolute inset-y-0 right-0 z-30 w-full md:w-[420px] bg-[#0f1115] border-l border-white/10 shadow-2xl flex flex-col');
  drawer.dataset.panel = 'post-detail';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-label', 'Post details');

  let mode = ctx.startMode || 'view';
  let busy = false;
  // { kind: 'error' | 'ok', text }
  let message = ctx.error ? { kind: 'error', text: ctx.error } : ctx.notice ? { kind: 'ok', text: ctx.notice } : null;

  const head = el('div', 'flex items-start gap-3 p-4 border-b border-white/10');
  const headText = el('div', 'flex-1 min-w-0');
  headText.appendChild(el('h2', 'text-base font-bold text-white break-words', postTitle(post)));
  const sub = el('div', 'flex items-center gap-2 mt-1 flex-wrap');
  sub.appendChild(platformBadge(post.platform));
  sub.appendChild(el('span', 'text-xs text-white/50', `${PLATFORM_META[post.platform]?.label || post.platform} · account ${post.account_id}`));
  sub.appendChild(statusBadge(post));
  headText.appendChild(sub);
  head.appendChild(headText);
  const close = el('button', 'text-white/50 hover:text-white text-lg leading-none px-2', '×');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close details');
  close.onclick = () => ctx.onClose();
  head.appendChild(close);
  drawer.appendChild(head);

  const body = el('div', 'flex-1 overflow-y-auto p-4 flex flex-col gap-4');
  drawer.appendChild(body);

  async function run(name, args) {
    busy = true;
    message = null;
    render();
    try {
      const note = await ctx.onAction(name, post, args);
      message = note ? { kind: 'ok', text: note } : null;
      mode = 'view';
    } catch (e) {
      message = { kind: 'error', text: e?.message || 'Something went wrong. Try again.' };
    }
    busy = false;
    if (drawer.isConnected) render();
  }

  function button(label, className, onClick, action) {
    const b = el('button', className, label);
    b.type = 'button';
    b.disabled = busy;
    if (action) b.dataset.action = action;
    b.onclick = onClick;
    return b;
  }

  function previewBlock() {
    const stored = ctx.previews?.[post.id] || {};
    const media = safeHttpUrl(stored.media_url) || safeHttpUrl(post.media_url);
    if (media && post.media_type !== 'image') {
      const v = el('video', 'w-full max-h-64 rounded-lg bg-black');
      v.controls = true;
      v.preload = 'metadata';
      v.playsInline = true;
      v.src = media;
      const poster = safeHttpUrl(stored.thumbnail_url) || safeHttpUrl(post.thumbnail_url);
      if (poster) v.poster = poster;
      return v;
    }
    const box = el('div', 'flex justify-center');
    box.appendChild(thumbnailEl(post, ctx, 'w-full h-48'));
    return box;
  }

  function infoBlock() {
    const block = el('div', 'flex flex-col gap-1 text-sm');
    const when = new Date(post.run_at);
    const row = (k, v) => {
      const r = el('div', 'flex gap-2');
      r.appendChild(el('span', 'w-24 shrink-0 text-white/40 text-xs pt-0.5', k));
      r.appendChild(el('span', 'text-white/90 break-words min-w-0', v));
      block.appendChild(r);
    };
    row(post.status === 'published' ? 'Published' : 'Scheduled for', formatDateTime(post.status === 'published' && post.published_at ? new Date(post.published_at) : when, ctx.tz, ctx.locale));
    row('UTC', when.toISOString().replace('T', ' ').replace(/\.\d+Z$/, ' UTC'));
    if (post.attempts > 0) row('Attempts', `${post.attempts} of ${post.max_attempts}`);
    const caption = String(post.payload?.caption || '').trim();
    if (caption) row('Caption', caption);
    const description = String(post.payload?.description || '').trim();
    if (description) row('Description', description);
    return block;
  }

  function problemBlock() {
    const problem = describeProblem(post);
    const thumbNote = post.result?.thumbnail;
    // A video can be published and still miss its custom thumbnail: that warning stands on its own, not under a problem.
    const thumbFailed = post.status === 'published' && typeof thumbNote === 'string' && thumbNote.startsWith('failed');
    if (!problem && !thumbFailed) return null;
    const box = el('div', 'rounded-lg border border-orange-400/30 bg-orange-500/10 p-3 text-sm');
    if (problem) {
      box.appendChild(el('div', 'font-semibold text-orange-200', problem.title));
      if (problem.hint) box.appendChild(el('div', 'text-white/60 mt-1', problem.hint));
    }
    if (thumbFailed) {
      box.appendChild(el('div', `text-amber-300${problem ? ' mt-1' : ''}`, 'Published, but the thumbnail was not applied. Set it in YouTube Studio.'));
    }
    return box;
  }

  function destinationsBlock() {
    const siblings = (ctx.posts || []).filter((p) => p.post_id && p.post_id === post.post_id);
    if (siblings.length <= 1) return null;
    const box = el('div', 'flex flex-col gap-2');
    box.appendChild(el('h3', 'text-[11px] font-bold uppercase tracking-wider text-white/40', 'Destinations of this post'));
    siblings.forEach((s) => {
      const r = el('div', `flex items-center gap-2 p-2 rounded-lg border ${s.id === post.id ? 'border-lime-400/40' : 'border-white/10'} bg-white/5`);
      r.dataset.destination = s.id;
      r.appendChild(platformBadge(s.platform));
      r.appendChild(el('span', 'text-xs text-white/70 flex-1 truncate', `${PLATFORM_META[s.platform]?.label || s.platform} · account ${s.account_id}`));
      r.appendChild(statusBadge(s));
      const link = s.status === 'published' ? postLink(s) : null;
      if (link) {
        const a = el('a', 'text-xs text-sky-300 underline', 'View');
        a.href = link;
        a.target = '_blank';
        a.rel = 'noreferrer noopener';
        r.appendChild(a);
      }
      box.appendChild(r);
    });
    return box;
  }

  function actionsBlock() {
    const actions = allowedActions(post, ctx);
    const wrap = el('div', 'flex flex-col gap-3');

    if (mode === 'edit') {
      const form = editFields(post);
      form.nodes.forEach((n) => wrap.appendChild(n));
      const row = el('div', 'flex gap-2');
      row.appendChild(button('Save changes', BTN_PRIMARY, () => {
        const changes = form.collect();
        if (Object.keys(changes).length === 0) { message = { kind: 'error', text: 'There is nothing to change.' }; render(); return; }
        run('update', changes);
      }, 'save-edit'));
      row.appendChild(button('Back', BTN, () => { mode = 'view'; message = null; render(); }));
      wrap.appendChild(row);
      return wrap;
    }

    if (mode === 'reschedule') {
      const input = el('input', INPUT);
      input.type = 'datetime-local';
      input.value = toLocalInputValue(new Date(post.run_at), ctx.tz);
      wrap.appendChild(field(`New time (${ctx.tz})`, input));
      wrap.appendChild(el('p', 'text-[11px] text-white/40', 'At least a minute from now and within 90 days. Times are in the zone shown above the calendar.'));
      const row = el('div', 'flex gap-2');
      row.appendChild(button(post.status === 'draft' ? 'Schedule' : 'Move post', BTN_PRIMARY, () => {
        const when = fromLocalInputValue(input.value, ctx.tz);
        if (!when) { message = { kind: 'error', text: 'Pick a date and time.' }; render(); return; }
        run('reschedule', when);
      }, 'save-reschedule'));
      row.appendChild(button('Back', BTN, () => { mode = 'view'; message = null; render(); }));
      wrap.appendChild(row);
      return wrap;
    }

    if (mode === 'confirm-cancel' || mode === 'confirm-publish') {
      const cancelling = mode === 'confirm-cancel';
      wrap.appendChild(el('p', 'text-sm text-white/80', cancelling
        ? (post.status === 'draft' ? 'Delete this draft? This cannot be undone.' : 'Cancel this scheduled post? It will not be published.')
        : 'Publish this post now? SmartVideo sends it on its next run (about a minute) using your MuAPI account, and it is charged to you.'));
      const row = el('div', 'flex gap-2');
      row.appendChild(cancelling
        ? button(post.status === 'draft' ? 'Yes, delete' : 'Yes, cancel post', BTN_DANGER, () => run('cancel'), 'confirm-cancel')
        : button('Yes, publish now', BTN_PRIMARY, () => run('publish_now'), 'confirm-publish'));
      row.appendChild(button('Keep it', BTN, () => { mode = 'view'; render(); }));
      wrap.appendChild(row);
      return wrap;
    }

    if (mode === 'resolve') {
      wrap.appendChild(el('p', 'text-sm text-white/80', 'We could not confirm whether this post went out, so it is never re-sent automatically. Open the platform and look for it, then tell us what you found.'));
      const link = textInput('', { max: 2048 });
      link.placeholder = 'Link to the post (optional)';
      wrap.appendChild(field('If it is there', link));
      const row = el('div', 'flex flex-col gap-2');
      row.appendChild(button('I checked: it IS published', BTN_PRIMARY, () => run('resolve', { outcome: 'published', postUrl: link.value.trim() }), 'resolve-published'));
      row.appendChild(button('I checked: it is NOT published', BTN, () => run('resolve', { outcome: 'not_published' }), 'resolve-not-published'));
      wrap.appendChild(row);
      wrap.appendChild(el('p', 'text-[11px] text-white/40', '"Not published" turns it into a draft. Nothing is sent until you schedule it again.'));
      wrap.appendChild(button('Back', BTN, () => { mode = 'view'; render(); }));
      return wrap;
    }

    // view
    const row = el('div', 'flex flex-wrap gap-2');
    const add = (name, label, className, onClick) => row.appendChild(button(label || ACTION_LABELS[name], className, onClick, name));
    if (actions.includes('reconnect')) add('reconnect', 'Reconnect', BTN_PRIMARY, () => run('reconnect'));
    if (actions.includes('retry')) add('retry', 'Retry', BTN_PRIMARY, () => run('retry'));
    if (actions.includes('resolve')) add('resolve', 'Check & resolve', BTN_PRIMARY, () => { mode = 'resolve'; message = null; render(); });
    if (actions.includes('edit')) add('edit', 'Edit', BTN, () => { mode = 'edit'; message = null; render(); });
    if (actions.includes('reschedule')) add('reschedule', post.status === 'draft' ? 'Schedule' : 'Reschedule', BTN, () => { mode = 'reschedule'; message = null; render(); });
    if (actions.includes('publish_now')) add('publish_now', 'Publish now', BTN, () => { mode = 'confirm-publish'; message = null; render(); });
    if (actions.includes('duplicate')) add('duplicate', 'Copy to draft', BTN, () => run('duplicate'));
    if (actions.includes('cancel')) add('cancel', 'Cancel post', BTN_DANGER, () => { mode = 'confirm-cancel'; message = null; render(); });
    if (actions.includes('delete')) add('delete', 'Delete draft', BTN_DANGER, () => { mode = 'confirm-cancel'; message = null; render(); });
    wrap.appendChild(row);
    const link = post.status === 'published' ? postLink(post) : null;
    if (link) {
      const a = el('a', 'text-sm text-sky-300 underline', 'View the published post');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noreferrer noopener';
      wrap.appendChild(a);
    }
    if (row.childElementCount === 0 && !link) {
      wrap.appendChild(el('p', 'text-xs text-white/40', post.status === 'processing' || post.status === 'submitted' || post.status === 'publishing'
        ? 'This post is being published, so it cannot be changed right now.'
        : 'Nothing more can be done with this post.'));
    }
    return wrap;
  }

  function render() {
    drawer.dataset.mode = mode;
    body.replaceChildren();
    if (message) {
      const m = el('div', `rounded-lg px-3 py-2 text-sm ${message.kind === 'error' ? 'bg-red-500/10 text-red-300 border border-red-400/30' : 'bg-emerald-500/10 text-emerald-300 border border-emerald-400/30'}`, message.text);
      m.setAttribute('role', message.kind === 'error' ? 'alert' : 'status');
      body.appendChild(m);
    }
    if (mode === 'view') body.appendChild(previewBlock());
    if (mode === 'view') body.appendChild(infoBlock());
    const problem = mode === 'view' ? problemBlock() : null;
    if (problem) body.appendChild(problem);
    body.appendChild(actionsBlock());
    const dest = mode === 'view' ? destinationsBlock() : null;
    if (dest) body.appendChild(dest);
    if (busy) body.appendChild(el('p', 'text-xs text-white/40', 'Working…'));
  }

  render();
  return drawer;
}
