// SmartVid AI Micro Drama: idea or script -> short drama. The pipeline is the unmodified
// https://github.com/Anil-matcha/Open-AI-Micro-Drama-Generator, run by the shared gateway (see
// netlify/functions/microdrama.js). Built like the other studios: hero banner, prompt bar with pills, card grid.
import { mountStudioChrome } from '../../../lib/studioChrome.js';
import { createStudioHeader } from '../../../lib/thumbnails.js';
import { showToast } from '../../../lib/loading.js';
import { positionModelSelectorDropdown } from '../../../lib/modelSelectorUI.js';
import { call, loadJobs, saveJobs } from '../../../lib/microdrama/api.js';
import { DRAMA_DEFAULT_MODEL, DRAMA_RATIOS, dramaPickerEntries, dramaSpecs, fitLength, fitRatio } from '../../../lib/microdrama/models.js';
import { i2vModels } from '../../../lib/models.js';
import { videoModelPickerEntries, videoModelPickerEntryByVariantId } from '../../../lib/modelFamilies.js';
import { mountUpstreamModelPicker } from '../../upstream-picker/mountUpstreamModelPicker.jsx';

// Upstream's own choices (client/components/IdeaForm.js).
const STYLES = [['Cinematic', 'Epic film quality'], ['Realistic', 'True-to-life'], ['Anime', 'Japanese animation'], ['Fantasy', 'Magical & fantastical'], ['Documentary', 'Journalistic style']]
  .map(([id, hint]) => ({ id, label: id, hint }));
const MODES = [{ id: 'idea2video', label: 'Idea to Video', hint: 'Writes the story and scenes for you' }, { id: 'script2video', label: 'Script to Video', hint: 'Starts from your own scene script' }];
const SPECS = dramaSpecs(i2vModels);
const MODEL_ENTRIES = dramaPickerEntries(i2vModels, videoModelPickerEntries, videoModelPickerEntryByVariantId);
const modelName = (id) => i2vModels.find((m) => m.id === id).name;
const ratioOptions = (model) => DRAMA_RATIOS.filter((r) => SPECS[model].aspects.includes(r)).map((id) => ({ id, label: id }));
const lengthOptions = (model) => (SPECS[model].durations.length
  ? SPECS[model].durations.map((s) => ({ id: s, label: `${s}s clips` }))
  : [{ id: 5, label: 'Model length', hint: 'This model has one fixed clip length' }]);
const IDEAS = ['A lone astronaut discovers an alien structure on Mars', 'A night-shift nurse finds a letter dated ten years from now', 'Two rival bakers share one oven'];
// Upstream's own steps and progress ranges (client/components/PipelineProgress.js).
const STAGES = [['Story', 5, 25], ['Characters', 20, 35], ['Storyboard', 30, 45], ['Portraits', 40, 55], ['Frames', 50, 75], ['Video', 65, 88], ['Done', 88, 100]];
// Hover help for each control.
const TIPS = {
  mode: ['Mode', 'Idea to Video writes the story for you. Script to Video starts from your own scene script.'],
  style: ['Visual style', 'The look used for the characters, frames and clips.'],
  ratio: ['Video shape', '16:9 for widescreen, 9:16 for phones, 1:1 for square.'],
  length: ['Clip length', 'How long each shot lasts. Longer clips are likely to cost more credits.'],
  model: ['Video model', 'Which model animates the frames. Only image-to-video models are listed; there is no fallback to another model.'],
  ideas: ['Ideas', 'Fills the prompt with an example story idea.'],
  advanced: ['Advanced', 'Shows clip length and extra requirements.'],
  prompt: ['Your story', 'Describe the story, or paste your scene script in Script to Video mode.'],
  title: ['Brief title', 'A short title or concept for your script. Optional.'],
  notes: ['Extra requirements', 'Mood, pacing, colours or character details. Optional.'],
  idea: ['Example idea', 'Puts this idea in the prompt. Nothing is generated until you press Generate.'],
};
const tip = (node, key) => { [node.dataset.helpName, node.dataset.helpText] = TIPS[key]; return node; };
const POLL_MS = 3000;

const el = (tag, cls = '', text = '') => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
};
const CARD = 'relative group rounded-lg overflow-hidden border border-white/10 bg-[#0a0a0a] shadow-xl hover:border-primary/50 transition-all duration-300 flex flex-col';
const SECTION_LABEL = 'text-[10px] font-bold text-secondary uppercase tracking-widest';
const CONTROL_BTN = 'flex items-center gap-1.5 md:gap-2.5 px-3 md:px-4 py-2 md:py-2.5 bg-white/5 hover:bg-white/10 rounded-xl md:rounded-2xl transition-all border border-white/5 group whitespace-nowrap';
const GENERATE_BTN = 'btn-primary-modern px-[14px] py-2 min-h-[40px] text-[13px] font-bold rounded-2xl inline-flex items-center justify-center gap-1.5 hover:scale-105 active:scale-95 transition-all w-full sm:w-auto shadow-lg disabled:opacity-50';
const FIELD = 'w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-sm text-white placeholder:text-muted focus:outline-none focus:border-primary/45';
const CHEVRON = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" class="opacity-20 group-hover:opacity-100 transition-opacity"><path d="M6 9l6 6 6-6"/></svg>';
const CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#d9ff00" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>';

export function MicroDramaStudio() {
  const container = el('div', 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative p-4 md:p-6 overflow-y-auto custom-scrollbar overflow-x-hidden');
  mountStudioChrome(container, { currentRoute: 'microdrama' });

  let jobs = loadJobs();
  let timer = null;
  let starting = false;
  let disposed = false;
  const running = () => jobs.find((j) => j.status === 'running');
  const brokenUrls = new Set(); // links the player could not load; a fresh link is a new entry

  const hero = el('div', 'flex flex-col items-center mb-2 md:mb-4 animate-fade-in-up w-full');
  hero.appendChild(createStudioHeader('microdrama', 'AI Micro Drama', 'Turn one story idea into a short drama of up to 6 shots'));

  const promptWrapper = el('div', 'w-full relative z-40 animate-fade-in-up');
  const bar = el('div', 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-3 md:p-5 flex flex-col gap-3 md:gap-5 shadow-3xl');
  const topRow = el('div', 'flex items-start gap-5 px-2');
  const textarea = el('textarea', 'flex-1 bg-transparent border-none text-white text-base md:text-xl placeholder:text-muted focus:outline-none resize-none pt-2.5 leading-relaxed min-h-[40px] max-h-[150px] md:max-h-[250px] overflow-y-auto custom-scrollbar');
  textarea.id = 'md-prompt-textarea';
  textarea.rows = 1;
  textarea.setAttribute('data-studio-prompt', '');
  topRow.appendChild(tip(textarea, 'prompt'));

  const settings = { mode: MODES[0].id, style: STYLES[0].id, ratio: '16:9', seconds: 5, model: DRAMA_DEFAULT_MODEL };
  const title = el('input', `${FIELD} hidden`);
  title.placeholder = 'Brief title or concept (optional)';
  title.maxLength = 200;
  title.setAttribute('aria-label', 'Brief title');
  tip(title, 'title');
  const notes = el('input', FIELD);
  notes.placeholder = 'Extra requirements (optional)';
  notes.maxLength = 2000;
  notes.setAttribute('aria-label', 'Extra requirements');
  tip(notes, 'notes');

  // One shared dropdown, as in Zack D Studio.
  const dropdown = el('div', 'fixed left-2 z-[200] transition-opacity opacity-0 pointer-events-none scale-95 glass rounded-3xl p-3 w-[calc(100vw-3rem)] max-w-xs shadow-4xl border border-white/10 flex flex-col');
  dropdown.inert = true;
  let dropdownOpen = null;
  let outsideClick = null;
  const closeDropdown = () => {
    dropdown.inert = true;
    dropdown.classList.add('opacity-0', 'pointer-events-none');
    dropdown.classList.remove('opacity-100', 'pointer-events-auto');
    dropdownOpen = null;
    if (outsideClick) { window.removeEventListener('click', outsideClick); outsideClick = null; }
  };
  const openDropdown = (key, anchor, heading, items, onPick) => {
    if (dropdownOpen === key) { closeDropdown(); return; }
    closeDropdown();
    dropdownOpen = key;
    const list = el('div', 'flex flex-col gap-1 max-h-[50vh] overflow-y-auto custom-scrollbar');
    for (const it of items) {
      const row = el('button', 'w-full text-left flex items-center justify-between p-3.5 hover:bg-white/5 rounded-2xl cursor-pointer transition-all group');
      row.type = 'button';
      row.setAttribute('aria-pressed', String(it.id === settings[key]));
      const text = el('div', 'flex flex-col');
      text.appendChild(el('span', 'text-xs font-bold text-white opacity-80 group-hover:opacity-100', it.label));
      if (it.hint) text.appendChild(el('span', 'text-[10px] text-white/40 mt-0.5', it.hint));
      row.appendChild(text);
      if (it.id === settings[key]) row.insertAdjacentHTML('beforeend', CHECK);
      row.onclick = (e) => { e.stopPropagation(); closeDropdown(); onPick(it); };
      list.appendChild(row);
    }
    dropdown.replaceChildren(el('div', `${SECTION_LABEL} px-3 py-2 border-b border-white/5 mb-2`, heading), list);
    dropdown.inert = false;
    dropdown.classList.remove('opacity-0', 'pointer-events-none');
    dropdown.classList.add('opacity-100', 'pointer-events-auto');
    positionModelSelectorDropdown(dropdown, anchor, 8, container);
    if (window.innerWidth < 768) { dropdown.style.left = '50%'; dropdown.style.transform = 'translateX(-50%)'; }
    outsideClick = () => closeDropdown();
    setTimeout(() => window.addEventListener('click', outsideClick), 0);
  };
  const pill = (id, label) => {
    const btn = el('button', CONTROL_BTN);
    btn.type = 'button';
    btn.id = id;
    btn.appendChild(el('span', 'text-xs font-bold text-white group-hover:text-primary transition-colors', label));
    btn.insertAdjacentHTML('beforeend', CHEVRON);
    return btn;
  };
  const picker = (key, id, heading, options) => {
    const list = () => (typeof options === 'function' ? options(settings.model) : options);
    const current = () => list().find((o) => o.id === settings[key]) || list()[0];
    const btn = tip(pill(id, current().label), key === 'seconds' ? 'length' : key);
    btn.sync = () => { btn.querySelector('span').textContent = current().label; };
    btn.onclick = (e) => {
      e.stopPropagation();
      modelPicker?.close();
      openDropdown(key, btn, heading, list(), (it) => { settings[key] = it.id; btn.sync(); updateMode(); });
    };
    return btn;
  };

  // The same model picker the other studios use, limited to models that can animate a frame.
  let modelPicker = null;
  const modelBtn = tip(pill('md-model-btn', modelName(settings.model)), 'model');
  const chooseModel = (entry) => {
    settings.model = entry.variantsByMode.i2v.model.id;
    const { aspects, durations } = SPECS[settings.model];
    settings.ratio = fitRatio(aspects, settings.ratio);
    settings.seconds = fitLength(durations, settings.seconds);
    modelBtn.querySelector('span').textContent = modelName(settings.model);
    ratioBtn.sync();
    lengthBtn.sync();
  };
  modelBtn.onclick = (e) => {
    e.stopPropagation();
    closeDropdown();
    if (modelPicker) { modelPicker.close(); return; }
    modelPicker = mountUpstreamModelPicker({
      kind: 'video', anchor: modelBtn, selectedModelId: settings.model, entries: MODEL_ENTRIES,
      onSelect: chooseModel, onClose: () => { modelPicker = null; },
    });
    modelPicker.open();
  };

  const advanced = el('div', 'hidden flex-col gap-3 px-2 pt-3 border-t border-white/5');
  advanced.id = 'md-advanced-panel';
  const advancedPills = el('div', 'flex items-center gap-2 flex-wrap');
  const lengthBtn = picker('seconds', 'md-length-btn', 'Clip length', lengthOptions);
  advancedPills.append(lengthBtn);
  advanced.append(el('div', SECTION_LABEL, 'Clips and extra requirements'), advancedPills, notes);

  const ideasBtn = tip(pill('md-ideas-btn', 'Ideas'), 'ideas');
  const useIdea = (text) => { textarea.value = text; updateAction(); textarea.focus(); };
  ideasBtn.onclick = (e) => { e.stopPropagation(); openDropdown('ideas', ideasBtn, 'Ideas', IDEAS.map((t) => ({ id: t, label: t })), (it) => useIdea(it.label)); };
  const advancedBtn = tip(pill('md-advanced-btn', 'Advanced'), 'advanced');
  advancedBtn.onclick = (e) => {
    e.stopPropagation();
    const hidden = advanced.classList.toggle('hidden');
    advanced.classList.toggle('flex', !hidden);
  };

  const generate = el('button', GENERATE_BTN);
  generate.type = 'button';
  generate.dataset.helpText = 'Starts the whole drama, up to 6 shots. It uses credits from your MuAPI key; no cost estimate is shown.';
  const controls = el('div', 'flex items-center gap-1.5 md:gap-2.5 relative overflow-x-auto no-scrollbar pb-1 md:pb-0');
  const ratioBtn = picker('ratio', 'md-ratio-btn', 'Video shape', ratioOptions);
  controls.append(picker('mode', 'md-mode-btn', 'Mode', MODES), picker('style', 'md-style-btn', 'Visual style', STYLES), modelBtn, ratioBtn, ideasBtn, advancedBtn);
  const bottom = el('div', 'flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 px-2 pt-4 border-t border-white/5');
  bottom.append(controls, generate);
  bar.append(topRow, title, advanced, bottom);
  promptWrapper.appendChild(bar);

  const stage = el('div', 'w-full mt-8 flex flex-col gap-3 pb-24');
  const stageLabel = el('h2', SECTION_LABEL, 'Your dramas');
  const grid = el('div', 'w-full grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6');
  const ideas = el('div', 'flex flex-wrap gap-2 justify-center');
  for (const text of IDEAS) {
    const chip = el('button', CONTROL_BTN);
    chip.type = 'button';
    chip.appendChild(el('span', 'text-xs font-bold text-white group-hover:text-primary', text));
    tip(chip, 'idea');
    chip.onclick = () => useIdea(text);
    ideas.appendChild(chip);
  }
  stage.append(ideas, stageLabel, grid);
  container.append(hero, promptWrapper, stage, dropdown);

  function updateMode() {
    const script = settings.mode === 'script2video';
    title.classList.toggle('hidden', !script);
    textarea.maxLength = script ? 20000 : 4000;
    textarea.placeholder = script ? 'Paste your scene script…' : 'e.g. A lone astronaut discovers an alien structure on Mars…';
    textarea.setAttribute('aria-label', script ? 'Scene script' : 'Story idea');
  }
  const grow = () => { textarea.style.height = 'auto'; textarea.style.height = `${Math.min(textarea.scrollHeight, window.innerWidth < 768 ? 150 : 250)}px`; };
  function updateAction() {
    const busy = starting || !!running();
    generate.textContent = busy ? 'Working' : 'Generate';
    generate.disabled = busy || !textarea.value.trim();
  }

  // Cards are updated in place so a finished video keeps playing while another job reports progress.
  const cards = new Map();
  const render = () => {
    ideas.classList.toggle('hidden', !!jobs.length);
    stageLabel.classList.toggle('hidden', !jobs.length);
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
      const script = settings.mode === 'script2video';
      const { mode, style, ratio, model } = settings;
      const { job_id: id } = await call({ body: { mode, style, user_requirement: notes.value.trim(), aspect_ratio: ratio, clip_seconds: SPECS[model].durations.length ? settings.seconds : null, video_model: model, idea: script ? title.value.trim() : value, script: script ? value : '' } });
      jobs = [{ id, prompt: value, style, ratio, status: 'running', progress: 0 }, ...jobs].slice(0, 12);
      saveJobs(jobs);
    } catch (e) {
      showToast(e.message, 'error');
    } finally {
      starting = false; render(); poll();
    }
  };
  textarea.oninput = () => { grow(); updateAction(); };
  container.cleanup = () => { disposed = true; clearTimeout(timer); closeDropdown(); modelPicker?.close(); };

  // Saved video links expire after 6 hours: ask for fresh ones when the user comes back.
  const refresh = () => jobs.filter((j) => j.status === 'completed').forEach(async ({ id }) => {
    try {
      const data = await call({ job: id });
      if (!disposed) patch(id, data);
    } catch (e) {
      if (!disposed && e.status === 404) patch(id, { status: 'failed', error: 'This video is no longer on the server', video_url: null, log: [] });
    }
  });

  updateMode();
  render();
  refresh();
  poll();
  return container;
}
