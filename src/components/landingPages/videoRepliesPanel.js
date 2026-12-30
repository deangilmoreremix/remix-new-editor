// "Video replies" card in the Leads tab: the recordings visitors sent through a page's Video response request.
// Owner only: the list comes from landing_page_video_responses (row level security), and a video is opened or
// downloaded through a signed link made at the moment of the click (it expires after 2 minutes). Delete removes the file too.

import { listVideoReplies, setReplyStatus, signReplyUrl, deleteReply, setReplyReview, VR_STATUSES } from '../../lib/landingPages/videoResponse.js';

const BTN = 'inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 px-3 py-1.5 text-xs font-bold text-white hover:border-primary/60 hover:text-primary';
const INPUT = 'rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-sm text-white focus:outline-none focus:border-primary/50';
const STATUS_LABEL = { new: 'New', seen: 'Seen', archived: 'Archived' };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export const fmtDuration = (s) => { const n = Math.round(Number(s) || 0); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export const fmtSize = (b) => { const n = Number(b) || 0; return n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`; };

/** Rows to show for a status filter ('open' = new + seen, i.e. everything not archived). Never mutates. */
export function filterReplies(replies, filter) {
  if (filter === 'all') return replies.slice();
  if (filter === 'open') return replies.filter((r) => r.status !== 'archived');
  return replies.filter((r) => r.status === filter);
}

/**
 * @param {{ page: {id: string}, client: object, toast?: Function, contactName?: (id: string|null) => string, onLoaded?: (replies: object[]) => void, confirmFn?: (msg: string) => boolean }} args
 */
export function videoRepliesCard({ page, client, toast, contactName = () => '', onLoaded, confirmFn = (m) => globalThis.confirm?.(m) ?? false }) {
  const card = el('section', 'rounded-2xl border border-white/10 bg-panel-bg p-4 flex flex-col gap-3');
  card.dataset.videoReplies = '1';
  const head = el('div', 'flex flex-wrap items-center gap-2');
  const title = el('h3', 'text-sm font-extrabold uppercase tracking-wide flex-1', 'Video replies');
  const filter = el('select', INPUT); filter.setAttribute('aria-label', 'Show video replies');
  [['open', 'New and seen'], ['new', 'New only'], ['archived', 'Archived'], ['all', 'All']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; filter.appendChild(o); });
  head.append(title, filter);
  const note = el('p', 'text-xs text-secondary', 'Videos visitors sent from a Video response request on this page. Only you can open them. A link to watch or download a video works for 2 minutes. Deleting a reply also deletes its video file.');
  const list = el('div', 'flex flex-col gap-2');
  const status = el('p', 'text-xs text-secondary'); status.setAttribute('role', 'status');
  card.append(head, note, list, status);
  let replies = [];
  const players = new Map(); // an open video survives the list being redrawn (e.g. when it is marked seen)
  const say = (m) => { status.textContent = m; };

  const draw = () => {
    const shown = filterReplies(replies, filter.value);
    if (!shown.length) { list.replaceChildren(el('p', 'text-sm text-secondary', replies.length ? 'Nothing to show for this filter.' : 'No video replies yet. They appear here when a visitor sends one.')); return; }
    list.replaceChildren(...shown.map(row));
  };

  const row = (r) => {
    const item = el('div', 'rounded-xl border border-white/10 p-3 flex flex-col gap-2'); item.dataset.reply = r.id;
    const top = el('div', 'flex flex-wrap items-center gap-2 text-sm');
    const who = [r.name, r.email, contactName(r.contact_id)].filter(Boolean).join(' · ') || 'Anonymous visitor';
    top.append(el('span', 'font-bold flex-1', who), el('span', 'text-xs text-secondary', `${fmtDuration(r.duration_s)} · ${fmtSize(r.size_bytes)} · ${r.created_at ? new Date(r.created_at).toLocaleString() : ''}`));
    const badge = el('span', `text-[11px] uppercase tracking-wide rounded-full border px-2 py-0.5 ${r.status === 'new' ? 'border-primary/60 text-primary' : 'border-white/15 text-secondary'}`, STATUS_LABEL[r.status] || r.status); badge.dataset.status = r.status;
    top.appendChild(badge);
    if (r.review) { const rv = el('span', 'text-[11px] uppercase tracking-wide rounded-full border border-white/15 px-2 py-0.5', r.review === 'approved' ? 'Approved' : 'Rejected'); rv.dataset.review = r.review; top.appendChild(rv); }
    if (r.attribution && typeof r.attribution === 'object') { const a = [r.attribution.utm_campaign, r.attribution.utm_source].filter(Boolean).join(' / '); if (a) top.appendChild(el('span', 'text-xs text-secondary', a)); }
    const actions = el('div', 'flex flex-wrap gap-2');
    const player = el('div'); player.dataset.player = '1';
    if (players.has(r.id)) player.appendChild(players.get(r.id));
    const btn = (label, fn) => { const b = el('button', BTN, label); b.type = 'button'; b.addEventListener('click', async () => { b.disabled = true; try { await fn(); } catch (err) { say(err?.message || 'That did not work.'); } finally { b.disabled = false; } }); return b; };
    const play = btn('Play', async () => {
      const url = await signReplyUrl(client, r.id);
      const v = el('video', 'w-full max-w-md rounded-lg bg-black'); v.controls = true; v.preload = 'metadata'; v.src = url; v.setAttribute('playsinline', '');
      players.set(r.id, v); player.replaceChildren(v);
      if (r.status === 'new') await mark(r, 'seen');
    });
    const download = btn('Download', async () => {
      const url = await signReplyUrl(client, r.id);
      const a = document.createElement('a'); a.href = url; a.download = `video-reply-${r.id.slice(0, 8)}.${r.mime === 'video/mp4' ? 'mp4' : 'webm'}`; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove();
    });
    const seen = btn(r.status === 'new' ? 'Mark seen' : 'Mark new', () => mark(r, r.status === 'new' ? 'seen' : 'new'));
    const arch = btn(r.status === 'archived' ? 'Unarchive' : 'Archive', () => mark(r, r.status === 'archived' ? 'seen' : 'archived'));
    const del = btn('Delete', async () => {
      if (!confirmFn('Delete this video reply and its video file? This cannot be undone.')) return;
      await deleteReply(client, r.id);
      players.delete(r.id); replies = replies.filter((x) => x.id !== r.id); onLoaded?.(replies); say('Deleted.'); toast?.('Video reply deleted'); draw();
    });
    const approve = btn(r.review === 'approved' ? 'Clear approval' : 'Approve', async () => { const next = r.review === 'approved' ? 'pending' : 'approved'; await setReplyReview(client, r.id, next); r.review = next === 'pending' ? null : next; draw(); });
    const reject = btn(r.review === 'rejected' ? 'Clear rejection' : 'Reject', async () => { const next = r.review === 'rejected' ? 'pending' : 'rejected'; await setReplyReview(client, r.id, next); r.review = next === 'pending' ? null : next; draw(); });
    actions.append(play, download, seen, arch, approve, reject, del);
    item.append(top, actions, player);
    return item;
  };

  const mark = async (r, next) => {
    if (!VR_STATUSES.includes(next)) return;
    await setReplyStatus(client, r.id, next);
    r.status = next; say(''); draw();
  };

  filter.addEventListener('change', draw);
  const ready = listVideoReplies(client, page.id)
    .then((rows) => { replies = rows; onLoaded?.(replies); draw(); })
    .catch((err) => { list.replaceChildren(el('p', 'text-sm text-secondary', 'Video replies are not available yet.')); say(err?.message || ''); });
  card.ready = ready;
  return card;
}
