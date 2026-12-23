// SmartVid MicroDrama Studio: idea or script -> short drama. The pipeline is the unmodified
// https://github.com/Anil-matcha/Open-AI-Micro-Drama-Generator, run by the shared gateway (see
// netlify/functions/microdrama.js). Built like the other studios: hero banner, prompt bar with pills, card grid.
import { mountStudioChrome } from '../../../lib/studioChrome.js';
import { createStudioHeader } from '../../../lib/thumbnails.js';
import { showToast } from '../../../lib/loading.js';
import { call, loadJobs, saveJobs } from '../../../lib/microdrama/api.js';

// Upstream's own choices (client/components/IdeaForm.js).
const STYLES = [['Cinematic', 'Epic film quality'], ['Realistic', 'True-to-life'], ['Anime', 'Japanese animation'], ['Fantasy', 'Magical & fantastical'], ['Documentary', 'Journalistic style']]
  .map(([id, hint]) => ({ id, label: `${id}: ${hint}` }));
const RATIOS = ['16:9', '9:16', '1:1'].map((id) => ({ id, label: id }));
const LENGTHS = [{ id: '5', label: '5s clips' }, { id: '10', label: '10s clips' }];
const VIDEO_MODELS = [{ id: 'seedance', label: 'Seedance 2 (Kling backup)' }, { id: 'kling', label: 'Kling 2.1 Master' }];
// Upstream's own steps and progress ranges (client/components/PipelineProgress.js).
const STAGES = [['Story', 5, 25], ['Characters', 20, 35], ['Storyboard', 30, 45], ['Portraits', 40, 55], ['Frames', 50, 75], ['Video', 65, 88], ['Done', 88, 100]];
const MODES = [{ id: 'idea2video', label: 'Idea to Video' }, { id: 'script2video', label: 'Script to Video' }];
const POLL_MS = 3000;

const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const CONTROL = 'bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl border border-white/5 px-3 md:px-4 py-2 md:py-2.5 text-xs font-bold text-white focus:outline-none focus:border-primary/45';

export function MicroDramaStudio() {
  const container = el('div', 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative p-4 md:p-6 overflow-y-auto custom-scrollbar overflow-x-hidden');
  mountStudioChrome(container, { currentRoute: 'microdrama' });

  let jobs = loadJobs();
  let timer = null;
  let starting = false;
  let disposed = false;
  const running = () => jobs.find((j) => j.status === 'running');

  const hero = el('div', 'flex flex-col items-center mb-2 md:mb-4 animate-fade-in-up w-full');
  hero.appendChild(createStudioHeader('microdrama', 'MicroDrama Studio', 'Turn one story idea into a short drama'));

  const bar = el('div', 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-3 md:p-5 flex flex-col gap-3 md:gap-5 shadow-3xl');
  const textarea = el('textarea', 'w-full bg-transparent border-none text-white text-base md:text-xl placeholder:text-muted focus:outline-none resize-y leading-relaxed min-h-[64px] px-2');
  textarea.id = 'md-prompt-textarea';
  textarea.setAttribute('data-studio-prompt', '');
  const notes = el('input', `${CONTROL} w-full font-normal`);
  notes.placeholder = 'Extra requirements (optional)';
  notes.maxLength = 2000;
  notes.setAttribute('aria-label', 'Extra requirements');

  const select = (label, options) => {
    const s = el('select', CONTROL);
    s.setAttribute('aria-label', label);
    for (const o of options) {
      const option = el('option', 'bg-app-bg', o.label);
      option.value = o.id;
      s.appendChild(option);
    }
    return s;
  };
  const mode = select('Mode', MODES);
  const style = select('Visual style', STYLES);
  const ratio = select('Video shape', RATIOS);
  const seconds = select('Clip length', LENGTHS);
  const model = select('Video model', VIDEO_MODELS);
  const title = el('input', `${CONTROL} w-full font-normal hidden`);
  title.placeholder = 'Brief title or concept (optional)';
  title.maxLength = 200;
  title.setAttribute('aria-label', 'Brief title');
  const generate = el('button', 'btn-primary-modern px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center w-full sm:w-auto shadow-lg disabled:opacity-50');
  generate.type = 'button';
  generate.dataset.helpText = 'Starts the whole drama. It uses credits from your MuAPI key; no cost estimate is shown.';

  const controls = el('div', 'flex items-center gap-1.5 md:gap-2.5 flex-wrap');
  controls.append(mode, style, ratio, seconds, model);
  const bottom = el('div', 'flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 px-2 pt-4 border-t border-white/5');
  bottom.append(controls, generate);
  bar.append(textarea, title, notes, bottom);
  const wrapper = el('div', 'w-full max-w-4xl relative z-40');
  wrapper.appendChild(bar);
  const grid = el('div', 'w-full max-w-7xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-6');
  container.append(hero, wrapper, grid);

  const updateMode = () => {
    const script = mode.value === 'script2video';
    title.classList.toggle('hidden', !script);
    textarea.maxLength = script ? 20000 : 4000;
    textarea.placeholder = script ? 'Paste your scene script…' : 'e.g. A lone astronaut discovers an alien structure on Mars…';
    textarea.setAttribute('aria-label', script ? 'Scene script' : 'Story idea');
  };
  const updateAction = () => {
    const busy = starting || !!running();
    generate.textContent = busy ? 'Working' : 'Generate';
    generate.disabled = busy || !textarea.value.trim();
  };

  // Cards are updated in place so a finished video keeps playing while another job reports progress.
  const cards = new Map();
  const render = () => {
    for (const [id, card] of cards) if (!jobs.some((j) => j.id === id)) { card.node.remove(); cards.delete(id); }
    jobs.forEach((job, i) => {
      const signature = JSON.stringify([job.status, job.progress, job.message, job.video_url, job.error, job.log?.length, i === 0]);
      let card = cards.get(job.id);
      if (!card) {
        card = { node: el('div', 'rounded-lg overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-xl flex flex-col') };
        card.node.dataset.resultCard = job.id;
        cards.set(job.id, card);
      }
      if (grid.children[i] !== card.node) grid.insertBefore(card.node, grid.children[i] || null);
      if (card.signature === signature) return;
      card.signature = signature;
      let body;
      if (job.status === 'completed' && job.video_url) {
        body = el('video', 'w-full aspect-video bg-black');
        body.src = job.video_url; body.controls = true; body.loop = true; body.muted = true; body.autoplay = i === 0; body.playsInline = true; body.preload = 'metadata';
      } else {
        body = el('div', 'w-full aspect-video bg-white/[0.03] flex flex-col items-center justify-center gap-3 px-6 text-center');
        body.setAttribute('role', 'status');
        if (job.status === 'failed') body.appendChild(el('p', 'text-xs text-red-300 break-words', job.error || 'Generation failed'));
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
      about.append(el('p', 'text-white/70 text-xs line-clamp-3', job.prompt), el('p', 'text-white/30 text-[10px] mt-1 truncate', [job.style, job.ratio, `Job ${job.id}`].filter(Boolean).join(' · ')));
      footer.appendChild(about);
      if (job.status === 'completed' && job.video_url) {
        const links = el('div', 'flex gap-3 shrink-0 text-xs text-primary');
        const view = el('a', '', 'Open');
        view.href = job.video_url; view.target = '_blank'; view.rel = 'noopener noreferrer';
        const save = el('a', '', 'Download');
        save.href = job.video_url; save.download = `microdrama-${job.id}.mp4`;
        links.append(view, save);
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
    updateAction();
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

  generate.onclick = async () => {
    const value = textarea.value.trim();
    starting = true; updateAction();
    try {
      const script = mode.value === 'script2video';
      const { job_id: id } = await call({ body: { mode: mode.value, style: style.value, user_requirement: notes.value.trim(), aspect_ratio: ratio.value, clip_seconds: Number(seconds.value), video_model: model.value, idea: script ? title.value.trim() : value, script: script ? value : '' } });
      jobs = [{ id, prompt: value, style: style.value, ratio: ratio.value, status: 'running', progress: 0 }, ...jobs].slice(0, 12);
      saveJobs(jobs);
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      starting = false; render(); poll();
    }
  };
  textarea.oninput = updateAction;
  mode.onchange = updateMode;
  container.cleanup = () => { disposed = true; clearTimeout(timer); };

  updateMode();
  render();
  poll();
  return container;
}
