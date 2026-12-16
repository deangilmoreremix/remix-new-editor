// SmartVidDownloader (OpenGrab): paste a link, analyze it, download the video, audio or a clip, follow real progress,
// and add the result to the Content Library. Rendered inside MediaHubPage when the backend has the downloader enabled.
// Everything shown from a remote site (titles, channels) is set with textContent, never as HTML.
import {
  describeError, formatBytes, formatDuration, isActive, mediaDownload, parseTimestamp, watchJob,
} from '../../lib/mediaDownloadClient.js';
import { showToast } from '../../lib/loading.js';

const NOTICE_KEY = 'smartviddownloader.permission';
const QUALITY_HEIGHT = { '1080p': 1080, '720p': 720, '480p': 480 };
const STAGE_LABEL = {
  queued: 'Queued', starting: 'Starting', downloading: 'Downloading', processing: 'Processing',
  finalizing: 'Checking the file', fetching: 'Fetching the file', validating: 'Validating media',
  converting: 'Converting for editing', uploading: 'Saving', done: 'Completed', failed: 'Failed', cancelled: 'Cancelled',
};
const INPUT = 'w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-[#d9ff00]';
const CARD = 'rounded-2xl border border-white/10 bg-white/5 p-4';
const BTN = 'px-4 py-2 rounded-xl text-sm font-bold disabled:opacity-40 disabled:cursor-not-allowed';
const PRIMARY = `${BTN} bg-[#d9ff00] text-black`;
const GHOST = `${BTN} border border-white/15 text-white hover:bg-white/10`;

const el = (tag, props = {}, ...kids) => {
  const node = document.createElement(tag);
  const { class: cls, text, on, ...attrs } = props;
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  Object.entries(attrs).forEach(([k, v]) => { if (v !== undefined && v !== false) node.setAttribute(k, v === true ? '' : v); });
  Object.entries(on || {}).forEach(([evt, fn]) => node.addEventListener(evt, fn));
  kids.flat().filter(Boolean).forEach((k) => node.append(k));
  return node;
};
const safeImage = (url) => (typeof url === 'string' && /^https:\/\//i.test(url) ? url : '');
const safeName = (s) => String(s || 'download').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 80) || 'download';
const extFor = (type) => ({ 'video/mp4': '.mp4', 'audio/mpeg': '.mp3', 'audio/mp4': '.m4a', 'video/webm': '.webm' }[type] || '');

export function MediaDownloader({ api = mediaDownload, importFile, storage = globalThis.localStorage } = {}) {
  const root = el('div', { class: 'flex-1 min-h-0 overflow-y-auto p-4 md:p-6 text-white' });
  const state = { tab: 'quick', info: null, url: '', analyzing: false, busy: false, error: '', jobs: [], watchers: new Map(), permission: false };
  try { state.permission = storage?.getItem(NOTICE_KEY) === '1'; } catch { /* storage can be blocked */ }
  const abort = new AbortController();
  root.cleanup = () => { abort.abort(); state.watchers.forEach((c) => c.abort()); };

  const upsertJob = (job) => {
    const i = state.jobs.findIndex((j) => j.id === job.id);
    if (i >= 0) state.jobs[i] = job; else state.jobs.unshift(job);
  };
  const follow = (id) => {
    if (state.watchers.has(id)) return;
    const ctl = new AbortController();
    state.watchers.set(id, ctl);
    watchJob(id, (job) => { upsertJob(job); refreshJobs(); }, { signal: ctl.signal, client: api })
      .catch((e) => { if (e?.name !== 'AbortError') { state.error = describeError(e.code); render(); } })
      .finally(() => state.watchers.delete(id));
  };

  // ---- actions -----------------------------------------------------------------------------------------------
  const analyze = async () => {
    const url = state.url.trim();
    if (!url) { state.error = describeError('url_required'); render(); return; }
    state.analyzing = true; state.error = ''; state.info = null; render();
    try { state.info = await api.analyze(url, { signal: abort.signal }); } catch (e) { if (e?.name !== 'AbortError') state.error = describeError(e.code); }
    state.analyzing = false; render();
  };
  const start = async (job) => {
    state.busy = true; state.error = ''; render();
    try { const created = await api.createJob(job); upsertJob(created); follow(created.id); state.tab = 'history'; } catch (e) { state.error = describeError(e.code); }
    state.busy = false; render();
  };
  const pasteLink = async () => {
    try { state.url = (await navigator.clipboard.readText()).trim(); render(); } catch { showToast('Paste with Ctrl+V or Cmd+V', 'info'); }
  };
  const addToLibrary = async (job) => {
    try {
      const { url } = await api.downloadUrl(job.id);
      const res = await fetch(url);
      if (!res.ok) throw new Error('fetch');
      const blob = await res.blob();
      const file = new File([blob], `${safeName(job.title)}${extFor(blob.type)}`, { type: blob.type });
      await importFile(file);
      showToast('Added to your Library', 'success');
    } catch (e) { showToast(e?.code ? describeError(e.code) : 'Could not add it to the Library. Try again.', 'error'); }
  };
  const saveToDevice = async (job) => {
    try { const { url } = await api.downloadUrl(job.id); window.open(url, '_blank', 'noopener'); } catch (e) { showToast(describeError(e.code), 'error'); }
  };
  const remove = async (job) => {
    try { await api.remove(job.id); state.jobs = state.jobs.filter((j) => j.id !== job.id); render(); } catch (e) { showToast(describeError(e.code), 'error'); }
  };
  const cancel = async (job) => { try { upsertJob(await api.cancel(job.id)); render(); } catch (e) { showToast(describeError(e.code), 'error'); } };
  const retry = (job) => start({ url: job.source_url, quality: job.options?.quality || 'best', clip_start: job.options?.clip_start ?? undefined, clip_end: job.options?.clip_end ?? undefined });

  // ---- pieces ------------------------------------------------------------------------------------------------
  const field = (label, control, hint) => el('label', { class: 'block text-xs text-zinc-400 space-y-1' }, el('span', { text: label }), control, hint ? el('span', { class: 'block text-[11px] text-zinc-500', text: hint }) : null);

  const urlRow = () => {
    const input = el('input', { class: INPUT, type: 'url', placeholder: 'Paste a video or audio link', 'aria-label': 'Media link', value: state.url, autocomplete: 'off', on: { input: (e) => { state.url = e.target.value; }, keydown: (e) => { if (e.key === 'Enter') analyze(); } } });
    return el('div', { class: 'flex flex-col sm:flex-row gap-2' }, input,
      el('button', { type: 'button', class: GHOST, text: 'Paste', title: 'Paste the link from your clipboard', on: { click: pasteLink } }),
      el('button', { type: 'button', class: PRIMARY, text: state.analyzing ? 'Analyzing…' : 'Analyze', disabled: state.analyzing, on: { click: analyze } }));
  };

  const infoCard = () => {
    const i = state.info;
    if (!i) return state.analyzing ? el('div', { class: `${CARD} animate-pulse h-24`, 'aria-busy': 'true' }) : null;
    const thumb = safeImage(i.thumbnail);
    const meta = [i.platform, i.channel, formatDuration(i.duration), i.heights?.length ? `up to ${i.heights[0]}p` : '', formatBytes(i.filesize_approx)].filter(Boolean).join(' · ');
    return el('div', { class: `${CARD} flex gap-4` },
      thumb ? el('img', { src: thumb, alt: '', class: 'w-32 h-20 object-cover rounded-xl bg-black/40 shrink-0', referrerpolicy: 'no-referrer', loading: 'lazy' }) : null,
      el('div', { class: 'min-w-0 space-y-1' },
        el('div', { class: 'font-bold truncate', text: i.title || 'Untitled' }),
        el('div', { class: 'text-xs text-zinc-400', text: meta }),
        i.is_playlist ? el('div', { class: 'text-xs text-amber-400', text: describeError('playlist_requires_selection') }) : null,
        i.is_live ? el('div', { class: 'text-xs text-amber-400', text: describeError('live_not_supported') }) : null,
        !i.is_live && i.exceeds_limits ? el('div', { class: 'text-xs text-amber-400', text: `${describeError('duration_limit')} Use the Clip tab.` }) : null));
  };

  const permissionBox = () => el('label', { class: 'flex items-start gap-2 text-xs text-zinc-400' },
    el('input', { type: 'checkbox', name: 'permission', checked: state.permission, class: 'mt-0.5', on: { change: (e) => {
      state.permission = e.target.checked;
      try { storage?.setItem(NOTICE_KEY, state.permission ? '1' : '0'); } catch { /* ignore */ }
      // update the buttons in place: re-rendering here would wipe the times the user has typed
      root.querySelectorAll('[data-needs-permission]').forEach((b) => { b.disabled = b.dataset.invalid === '1' || !canStart(b.dataset.kind === 'clip'); });
    } } }),
    el('span', { text: 'I have permission to download and reuse this content. Downloads from private, paid or protected sources will not work.' }));

  const qualitySelect = (id) => {
    const tallest = state.info?.heights?.[0] || Infinity;
    const sel = el('select', { id, class: INPUT, 'aria-label': 'Quality' });
    [['best', 'Best available'], ['1080p', '1080p'], ['720p', '720p'], ['480p', '480p']].forEach(([v, t]) => {
      const tooHigh = QUALITY_HEIGHT[v] && QUALITY_HEIGHT[v] > tallest + 1;
      sel.append(el('option', { value: v, text: tooHigh ? `${t} (not offered)` : t, disabled: tooHigh }));
    });
    return sel;
  };
  // A source longer than the limit cannot be downloaded whole, but a short clip of it can; live streams and playlists never.
  const canStart = (clip = false) => {
    const i = state.info;
    if (!i || i.is_playlist || i.is_live || !state.permission || state.busy) return false;
    return clip ? true : !i.exceeds_limits;
  };
  const maxClip = () => state.info?.limits?.max_duration_s || Infinity;

  const quickTab = () => {
    const kind = el('select', { class: INPUT, 'aria-label': 'Download type' }, el('option', { value: 'video', text: 'Video (MP4)' }), el('option', { value: 'audio', text: 'Audio only (MP3)' }));
    const quality = qualitySelect('md-quality');
    kind.addEventListener('change', () => { quality.disabled = kind.value === 'audio'; });
    return el('div', { class: 'space-y-3' }, urlRow(), infoCard(),
      state.info ? el('div', { class: `${CARD} space-y-3` },
        el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-3' }, field('Type', kind), field('Quality', quality)),
        permissionBox(),
        el('button', { type: 'button', class: PRIMARY, text: state.busy ? 'Starting…' : 'Download', disabled: !canStart(), 'data-needs-permission': '1', 'data-kind': 'full', on: { click: () => start({ url: state.url.trim(), quality: kind.value === 'audio' ? 'audio' : quality.value }) } })) : null);
  };

  const clipTab = () => {
    const dur = Math.floor(state.info?.duration || 0);
    if (!state.info) return el('div', { class: 'space-y-3' }, urlRow(), el('p', { class: 'text-sm text-zinc-400', text: 'Analyze a link first, then choose the part you want.' }));
    const startIn = el('input', { class: INPUT, value: '0:00', 'aria-label': 'Clip start', inputmode: 'numeric' });
    const endIn = el('input', { class: INPUT, value: formatDuration(Math.min(dur, 60)), 'aria-label': 'Clip end', inputmode: 'numeric' });
    const lo = el('input', { type: 'range', min: 0, max: dur, value: 0, class: 'w-full accent-[#d9ff00]', 'aria-label': 'Clip start slider' });
    const hi = el('input', { type: 'range', min: 0, max: dur, value: Math.min(dur, 60), class: 'w-full accent-[#d9ff00]', 'aria-label': 'Clip end slider' });
    const len = el('div', { class: 'text-xs text-zinc-400', 'aria-live': 'polite' });
    const quality = qualitySelect('md-clip-quality');
    const audioOnly = el('input', { type: 'checkbox' });
    const go = el('button', { type: 'button', class: PRIMARY, text: 'Download clip', 'data-needs-permission': '1', 'data-kind': 'clip' });
    const range = () => ({ a: parseTimestamp(startIn.value), b: parseTimestamp(endIn.value) });
    const refresh = () => {
      const { a, b } = range();
      const valid = a !== null && b !== null && b - a >= 1 && b <= dur + 1;
      const tooLong = valid && b - a > maxClip();
      const ok = valid && !tooLong;
      len.textContent = tooLong ? `A clip can be at most ${formatDuration(maxClip())} long.`
        : valid ? `Clip length ${formatDuration(b - a)}` : 'Enter a start and an end at least 1 second apart, within the video.';
      go.dataset.invalid = ok ? '' : '1';
      go.disabled = !ok || !canStart(true);
    };
    lo.addEventListener('input', () => { startIn.value = formatDuration(+lo.value); refresh(); });
    hi.addEventListener('input', () => { endIn.value = formatDuration(+hi.value); refresh(); });
    [startIn, endIn].forEach((n) => n.addEventListener('input', () => { const { a, b } = range(); if (a !== null) lo.value = a; if (b !== null) hi.value = b; refresh(); }));
    go.addEventListener('click', () => { const { a, b } = range(); start({ url: state.url.trim(), quality: audioOnly.checked ? 'audio' : quality.value, clip_start: a, clip_end: b }); });
    refresh(); // set the initial enabled state before the first paint
    return el('div', { class: 'space-y-3' }, urlRow(), infoCard(),
      el('div', { class: `${CARD} space-y-3` },
        el('div', { class: 'grid grid-cols-2 gap-3' }, field('Start', startIn, 'm:ss or h:mm:ss'), field('End', endIn)),
        lo, hi, len,
        el('div', { class: 'grid grid-cols-1 sm:grid-cols-2 gap-3 items-end' }, field('Quality', quality),
          el('label', { class: 'flex items-center gap-2 text-sm' }, audioOnly, el('span', { text: 'Audio only (MP3)' }))),
        el('p', { class: 'text-[11px] text-zinc-500', text: 'Audio clips can run a few seconds longer than the range, because audio is cut at segment boundaries.' }),
        permissionBox(), go));
  };

  const jobRow = (job) => {
    const active = isActive(job.status);
    const label = job.status === 'failed' ? describeError(job.error) : STAGE_LABEL[job.stage] || STAGE_LABEL[job.status] || job.status;
    const pct = Math.max(0, Math.min(100, Math.round(job.percent || 0)));
    const clip = job.options?.clip_start != null ? ` · clip ${formatDuration(job.options.clip_start)}–${formatDuration(job.options.clip_end)}` : '';
    const detail = [job.status === 'done' ? formatBytes(job.size_bytes) : '', job.speed, job.eta ? `${job.eta} left` : ''].filter(Boolean).join(' · ');
    return el('li', { class: `${CARD} space-y-2` },
      el('div', { class: 'flex items-start justify-between gap-3' },
        el('div', { class: 'min-w-0' },
          el('div', { class: 'font-bold truncate', text: job.title || job.source_url }),
          el('div', { class: 'text-xs text-zinc-400', text: `${job.source_platform || ''} · ${job.kind}${clip}` })),
        el('span', { class: `text-xs font-bold ${job.status === 'failed' ? 'text-red-400' : job.status === 'done' ? 'text-[#d9ff00]' : 'text-zinc-300'}`, text: label, role: 'status' })),
      active ? el('div', { class: 'h-2 rounded-full bg-white/10 overflow-hidden', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': pct, 'aria-label': 'Download progress' },
        el('div', { class: 'h-full bg-[#d9ff00] transition-all', style: `width:${pct}%` })) : null,
      detail ? el('div', { class: 'text-xs text-zinc-500', text: detail }) : null,
      el('div', { class: 'flex flex-wrap gap-2' },
        active ? el('button', { type: 'button', class: GHOST, text: 'Cancel', on: { click: () => cancel(job) } }) : null,
        job.status === 'done' ? el('button', { type: 'button', class: PRIMARY, text: 'Add to Library', on: { click: () => addToLibrary(job) } }) : null,
        job.status === 'done' ? el('button', { type: 'button', class: GHOST, text: 'Save to device', on: { click: () => saveToDevice(job) } }) : null,
        job.status === 'failed' || job.status === 'cancelled' ? el('button', { type: 'button', class: GHOST, text: 'Retry', on: { click: () => retry(job) } }) : null,
        !active ? el('button', { type: 'button', class: GHOST, text: 'Delete', on: { click: () => remove(job) } }) : null));
  };

  // The job list is the only part redrawn while downloads progress; forms keep what the user typed.
  const jobsView = () => {
    if (state.tab === 'history') {
      return state.jobs.length
        ? el('ul', { class: 'space-y-3' }, state.jobs.map(jobRow))
        : el('p', { class: 'text-sm text-zinc-400', text: 'Your downloads will appear here.' });
    }
    const running = state.jobs.filter((j) => isActive(j.status));
    return running.length ? el('ul', { class: 'space-y-3' }, running.map(jobRow)) : null;
  };
  const historyLabel = () => `History${state.jobs.some((j) => isActive(j.status)) ? ' •' : ''}`;
  function refreshJobs() {
    if (!state.jobsHost) return;
    state.jobsHost.replaceChildren(...[jobsView()].filter(Boolean));
    if (state.historyBtn) state.historyBtn.textContent = historyLabel();
  }

  function render() {
    const keep = root.scrollTop;
    const tabs = [['quick', 'Quick Download'], ['clip', 'Clip'], ['history', historyLabel()]];
    state.jobsHost = el('div');
    const tabButtons = tabs.map(([id, text]) =>
      el('button', { type: 'button', role: 'tab', 'aria-selected': state.tab === id ? 'true' : 'false', text, class: `${BTN} ${state.tab === id ? 'bg-white/15 text-white' : 'text-zinc-400 hover:text-white'}`, on: { click: () => { state.tab = id; render(); } } }));
    state.historyBtn = tabButtons[2];
    const body = state.tab === 'quick' ? quickTab() : state.tab === 'clip' ? clipTab() : null;
    root.replaceChildren(
      el('div', { class: 'max-w-3xl mx-auto space-y-4' },
        el('div', { role: 'tablist', 'aria-label': 'Downloader sections', class: 'flex gap-2 flex-wrap' }, tabButtons),
        state.error ? el('div', { class: 'rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-sm px-3 py-2', role: 'alert', text: state.error }) : null,
        // downloads in progress stay visible on every tab, so closing and reopening the page never hides one
        state.jobsHost,
        body));
    refreshJobs();
    root.scrollTop = keep;
  }

  // Recover downloads that are still running (or finished) after a refresh or reopening the page.
  api.listJobs({ signal: abort.signal }).then((jobs) => {
    state.jobs = jobs;
    jobs.filter((j) => isActive(j.status)).forEach((j) => follow(j.id));
    if (jobs.some((j) => isActive(j.status))) state.tab = 'history';
    render();
  }).catch((e) => { if (e?.name !== 'AbortError') { state.error = describeError(e.code); render(); } });

  render();
  return root;
}
