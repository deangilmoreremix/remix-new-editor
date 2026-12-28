// "Your dramas": the one-click jobs and their history.
import { showToast } from '../../../lib/loading.js';
import { call, loadJobs, saveJobs } from '../../../lib/microdrama/api.js';
import { el, tip, CARD, GRID, SECTION_LABEL } from './ui.js';

// Upstream's own steps and progress ranges (client/components/PipelineProgress.js).
const STAGES = [['Story', 5, 25], ['Characters', 20, 35], ['Storyboard', 30, 45], ['Portraits', 40, 55], ['Frames', 50, 75], ['Video', 65, 88], ['Done', 88, 100]];
const POLL_MS = 3000;

export function createJobs({ onChange }) {
  let jobs = loadJobs();
  let timer = null;
  let starting = false;
  let disposed = false;
  const running = () => jobs.find((j) => j.status === 'running');
  const brokenUrls = new Set(); // links the player could not load; a fresh link is a new entry

  const node = el('div', 'w-full flex flex-col gap-3');
  const label = el('h2', SECTION_LABEL, 'Your dramas');
  const grid = el('div', GRID);
  node.append(label, grid);

  // Cards are updated in place so a finished video keeps playing while another job reports progress.
  const cards = new Map();
  const render = () => {
    label.classList.toggle('hidden', !jobs.length);
    for (const [id, card] of cards) if (!jobs.some((j) => j.id === id)) { card.node.remove(); cards.delete(id); }
    jobs.forEach((job, i) => {
      const signature = JSON.stringify([job.status, job.progress, job.message, job.video_url, job.error, job.log?.length, i === 0, brokenUrls.has(job.video_url)]);
      let card = cards.get(job.id);
      if (!card) {
        card = { node: el('div', CARD) };
        card.node.dataset.resultCard = job.id;
        cards.set(job.id, card);
      }
      if (grid.children[i] !== card.node) grid.insertBefore(card.node, grid.children[i] || null);
      if (card.signature === signature) return;
      card.signature = signature;
      let body;
      const playable = job.status === 'completed' && job.video_url && !brokenUrls.has(job.video_url);
      if (playable) {
        body = el('video', `w-full ${job.ratio === '9:16' ? 'aspect-[9/16] max-h-80 object-contain' : job.ratio === '1:1' ? 'aspect-square max-h-80 object-contain' : 'aspect-video'} bg-black`);
        body.src = job.video_url; body.controls = true; body.loop = true; body.muted = true; body.autoplay = i === 0; body.playsInline = true; body.preload = 'metadata';
        const url = job.video_url;
        body.onerror = () => { brokenUrls.add(url); render(); };
      } else {
        body = el('div', 'w-full aspect-video bg-white/[0.03] flex flex-col items-center justify-center gap-3 px-6 text-center');
        body.setAttribute('role', 'status');
        if (job.status === 'completed') body.appendChild(el('p', 'text-xs text-red-300', 'This video could not be loaded. Reload the page to try again.'));
        else if (job.status === 'failed') body.appendChild(el('p', 'text-xs text-red-300 break-words', job.error || 'Generation failed'));
        else {
          const track = el('div', 'w-full h-1.5 rounded-full bg-white/10 overflow-hidden');
          const fill = el('div', 'h-full bg-primary transition-all');
          fill.style.width = `${job.progress || 2}%`;
          track.appendChild(fill);
          const steps = el('ol', 'flex flex-wrap justify-center gap-x-2 gap-y-1');
          for (const [name, from, to] of STAGES) {
            const p = job.progress || 0;
            const state = p >= to ? 'done' : p >= from ? 'active' : 'pending';
            const step = el('li', `text-[10px] ${state === 'done' ? 'text-primary' : state === 'active' ? 'text-white font-bold' : 'text-white/30'}`, `${state === 'done' ? '✓ ' : ''}${name}`);
            step.dataset.state = state;
            steps.appendChild(step);
          }
          body.append(steps, el('p', 'text-xs text-white/60', `${job.message || 'Starting…'} ${job.progress || 0}%`), track);
        }
      }
      const footer = el('div', 'p-3 bg-black/80 border-t border-white/5 flex items-start justify-between gap-3');
      const about = el('div', 'min-w-0');
      about.append(el('p', 'text-white/70 text-xs line-clamp-3', job.prompt), el('p', 'text-white/30 text-[10px] mt-1 truncate', [job.style, job.ratio, `Job ${job.id.slice(0, 8)}`].filter(Boolean).join(' · ')));
      footer.appendChild(about);
      if (playable) {
        const links = el('div', 'flex gap-3 shrink-0 text-xs text-primary');
        const view = el('a', '', 'Open');
        view.href = job.video_url; view.target = '_blank'; view.rel = 'noopener noreferrer';
        const save = el('a', '', 'Download');
        save.href = job.video_url; save.download = `microdrama-${job.id}.mp4`;
        links.append(tip(view, 'Open', 'Opens the video in a new tab.'), tip(save, 'Download', 'Saves the video to your device.'));
        footer.appendChild(links);
      }
      let log = null;
      if (job.log?.length) {
        log = el('details', 'px-3 py-2 border-t border-white/5 text-[11px] text-white/50');
        log.open = job.status === 'running';
        const list = el('ul', 'max-h-24 overflow-y-auto custom-scrollbar mt-1');
        for (const line of job.log) list.appendChild(el('li', '', line));
        log.append(el('summary', 'cursor-pointer', 'Pipeline log'), list);
      }
      card.node.replaceChildren(...[body, log, footer].filter(Boolean));
    });
    onChange();
  };

  const patch = (id, data) => { jobs = jobs.map((j) => (j.id === id ? { ...j, ...data } : j)); saveJobs(jobs); render(); };
  const poll = async () => {
    clearTimeout(timer);
    const job = running();
    if (!job || disposed) return;
    try {
      const data = await call({ job: job.id });
      if (!disposed) patch(job.id, data);
    } catch (e) {
      // 404: the server no longer has the job. Anything else is retried on the next tick.
      if (!disposed && e.status === 404) patch(job.id, { status: 'failed', error: 'The server no longer has this job' });
    }
    if (!disposed) timer = setTimeout(poll, POLL_MS);
  };

  // Saved video links expire after 6 hours: ask for fresh ones when the user comes back.
  const refresh = () => jobs.filter((j) => j.status === 'completed').forEach(async ({ id }) => {
    try {
      const data = await call({ job: id });
      if (!disposed) patch(id, data);
    } catch (e) {
      if (!disposed && e.status === 404) patch(id, { status: 'failed', error: 'This video is no longer on the server', video_url: null, log: [] });
    }
  });

  return {
    node,
    busy: () => starting || !!running(),
    empty: () => !jobs.length,
    init() { render(); refresh(); poll(); },
    async start(body, prompt) {
      starting = true; onChange();
      try {
        const { job_id: id } = await call({ body });
        jobs = [{ id, prompt, style: body.style, ratio: body.aspect_ratio, status: 'running', progress: 0 }, ...jobs].slice(0, 12);
        saveJobs(jobs);
      } catch (e) {
        showToast(e.message, 'error');
      } finally {
        starting = false; render(); poll();
      }
    },
    dispose() { disposed = true; clearTimeout(timer); },
  };
}
