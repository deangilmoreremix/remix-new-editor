// The Settings step: the prompt bar with its pills. Used for a new drama and for editing a project's settings.
import { el, tip, button, CONTROL_BTN, PRIMARY_BTN, FIELD, SECTION_LABEL } from './ui.js';

// Upstream's own choices (client/components/IdeaForm.js).
const STYLES = [['Cinematic', 'Epic film quality'], ['Realistic', 'True-to-life'], ['Anime', 'Japanese animation'], ['Fantasy', 'Magical & fantastical'], ['Documentary', 'Journalistic style']]
  .map(([id, hint]) => ({ id, label: id, hint }));
const MODES = [{ id: 'idea2video', label: 'Idea to Video', hint: 'Writes the story and scenes for you' }, { id: 'script2video', label: 'Script to Video', hint: 'Starts from your own scene script' }];
const RATIOS = ['16:9', '9:16', '1:1'].map((id) => ({ id, label: id }));
const LENGTHS = [{ id: '5', label: '5s clips' }, { id: '10', label: '10s clips' }];
const VIDEO_MODELS = [{ id: 'seedance', label: 'Seedance 2', hint: 'Falls back to Kling 2.1 Master if it fails' }, { id: 'kling', label: 'Kling 2.1 Master', hint: 'Kling only' }];
const IDEAS = ['A lone astronaut discovers an alien structure on Mars', 'A night-shift nurse finds a letter dated ten years from now', 'Two rival bakers share one oven'];
const CHEVRON = '<svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4" class="opacity-20 group-hover:opacity-100 transition-opacity"><path d="M6 9l6 6 6-6"/></svg>';
const DEFAULTS = { mode: 'idea2video', style: 'Cinematic', ratio: '16:9', seconds: '5', model: 'seedance' };

export function createComposer(dropdown, { onMake, onSteps, onSave, onNew, onEdit }) {
  const settings = { ...DEFAULTS };
  let state = { busy: false, saving: false, editing: false, locked: false };
  const node = el('div', 'w-full relative z-40 animate-fade-in-up');
  const bar = el('div', 'w-full bg-card-bg/90 backdrop-blur-xl border border-white/10 rounded-[1.5rem] md:rounded-[2.5rem] p-3 md:p-5 flex flex-col gap-3 md:gap-5 shadow-3xl');
  const topRow = el('div', 'flex items-start gap-5 px-2');
  const textarea = el('textarea', 'flex-1 bg-transparent border-none text-white text-base md:text-xl placeholder:text-muted focus:outline-none resize-none pt-2.5 leading-relaxed min-h-[40px] max-h-[150px] md:max-h-[250px] overflow-y-auto custom-scrollbar');
  textarea.id = 'md-prompt-textarea';
  textarea.rows = 1;
  textarea.setAttribute('data-studio-prompt', '');
  topRow.appendChild(tip(textarea, 'Your story', 'Describe the story, or paste your scene script in Script to Video mode.'));

  const title = el('input', `${FIELD} hidden`);
  title.placeholder = 'Brief title or concept (optional)';
  title.maxLength = 200;
  title.setAttribute('aria-label', 'Brief title');
  tip(title, 'Brief title', 'A short title or concept for your script. Optional.');
  const notes = el('input', FIELD);
  notes.placeholder = 'Extra requirements (optional)';
  notes.maxLength = 2000;
  notes.setAttribute('aria-label', 'Extra requirements');
  tip(notes, 'Extra requirements', 'Mood, pacing, colours or character details. Optional.');

  const pill = (id, label, name, help) => {
    const btn = button('', CONTROL_BTN, name, help);
    btn.id = id;
    btn.appendChild(el('span', 'text-xs font-bold text-white group-hover:text-primary transition-colors', label));
    btn.insertAdjacentHTML('beforeend', CHEVRON);
    return btn;
  };
  const pickers = [];
  const picker = (key, id, heading, options, help) => {
    const btn = pill(id, options.find((o) => o.id === settings[key]).label, heading, help);
    const show = () => { btn.querySelector('span').textContent = options.find((o) => o.id === settings[key])?.label || settings[key]; };
    pickers.push(show);
    btn.onclick = (e) => {
      e.stopPropagation();
      dropdown.open(key, btn, heading, options, settings[key], (it) => { settings[key] = it.id; show(); updateMode(); onEdit(); });
    };
    return btn;
  };

  const advanced = el('div', 'hidden flex-col gap-3 px-2 pt-3 border-t border-white/5');
  advanced.id = 'md-advanced-panel';
  const advancedPills = el('div', 'flex items-center gap-2 flex-wrap');
  advancedPills.append(
    picker('seconds', 'md-length-btn', 'Clip length', LENGTHS, 'How long each shot lasts. Longer clips are likely to cost more credits.'),
    picker('model', 'md-model-btn', 'Video model', VIDEO_MODELS, 'Which model animates the frames. Seedance 2 falls back to Kling 2.1 Master if it fails.'),
  );
  advanced.append(el('div', SECTION_LABEL, 'Clips and extra requirements'), advancedPills, notes);

  const ideasBtn = pill('md-ideas-btn', 'Ideas', 'Ideas', 'Fills the prompt with an example story idea.');
  const useIdea = (text) => { textarea.value = text; refresh(); textarea.focus(); onEdit(); };
  ideasBtn.onclick = (e) => { e.stopPropagation(); dropdown.open('ideas', ideasBtn, 'Ideas', IDEAS.map((t) => ({ id: t, label: t })), null, (it) => useIdea(it.label)); };
  const advancedBtn = pill('md-advanced-btn', 'Advanced', 'Advanced', 'Shows clip length, video model and extra requirements.');
  advancedBtn.onclick = (e) => {
    e.stopPropagation();
    const hidden = advanced.classList.toggle('hidden');
    advanced.classList.toggle('flex', !hidden);
  };

  const make = button('Make my drama', PRIMARY_BTN, 'Make my drama', 'Makes the whole drama in one go. It uses credits from your MuAPI key; no cost estimate is shown.', () => onMake());
  const steps = button('Step by step', CONTROL_BTN, 'Step by step', 'Creates a project you build and edit one step at a time. Nothing is generated or charged yet.', () => onSteps());
  steps.classList.add('justify-center', 'text-xs', 'font-bold', 'text-white', 'hidden'); // until the gateway has projects
  const save = button('Save settings', PRIMARY_BTN, 'Save settings', 'Saves these settings to the open project. Generates nothing.', () => onSave());
  const fresh = button('New drama', CONTROL_BTN, 'New drama', 'Closes the open project and starts a blank one. The project is kept.', () => onNew());
  fresh.classList.add('justify-center', 'text-xs', 'font-bold', 'text-white');

  const controls = el('div', 'flex items-center gap-1.5 md:gap-2.5 relative overflow-x-auto no-scrollbar pb-1 md:pb-0');
  controls.append(
    picker('mode', 'md-mode-btn', 'Mode', MODES, 'Idea to Video writes the story for you. Script to Video starts from your own scene script.'),
    picker('style', 'md-style-btn', 'Visual style', STYLES, 'The look used for the characters, frames and clips.'),
    picker('ratio', 'md-ratio-btn', 'Video shape', RATIOS, '16:9 for widescreen, 9:16 for phones, 1:1 for square.'),
    ideasBtn, advancedBtn,
  );
  const actions = el('div', 'flex flex-col sm:flex-row gap-2');
  const bottom = el('div', 'flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 px-2 pt-4 border-t border-white/5');
  bottom.append(controls, actions);
  bar.append(topRow, title, advanced, bottom);
  node.appendChild(bar);

  const isScript = () => settings.mode === 'script2video';
  function updateMode() {
    title.classList.toggle('hidden', !isScript());
    textarea.maxLength = isScript() ? 20000 : 4000;
    textarea.placeholder = isScript() ? 'Paste your scene script…' : 'e.g. A lone astronaut discovers an alien structure on Mars…';
    textarea.setAttribute('aria-label', isScript() ? 'Scene script' : 'Story idea');
  }
  const grow = () => { textarea.style.height = 'auto'; textarea.style.height = `${Math.min(textarea.scrollHeight, window.innerWidth < 768 ? 150 : 250)}px`; };
  function refresh(next) {
    state = { ...state, ...next };
    const { busy, saving, editing, locked } = state;
    const wanted = editing ? [fresh, save] : [steps, make];
    if (actions.firstChild !== wanted[0]) actions.replaceChildren(...wanted); // moving a focused button would blur it
    const empty = !textarea.value.trim();
    make.textContent = busy ? 'Working' : 'Make my drama';
    make.disabled = busy || saving || empty;
    steps.disabled = saving || empty;
    save.disabled = saving || locked || empty;
  }
  textarea.oninput = () => { grow(); refresh(); onEdit(); };
  title.oninput = notes.oninput = () => onEdit();

  updateMode();
  refresh();
  return {
    node,
    ideas: IDEAS,
    useIdea,
    refresh,
    allowSteps: () => steps.classList.remove('hidden'),
    /** The one-click job body (POST /api/microdrama). */
    jobBody() {
      const value = textarea.value.trim();
      const { mode, style, ratio, model, seconds } = settings;
      return { mode, style, user_requirement: notes.value.trim(), aspect_ratio: ratio, clip_seconds: Number(seconds), video_model: model, idea: isScript() ? title.value.trim() : value, script: isScript() ? value : '' };
    },
    /** A project's settings object. */
    projectSettings() {
      const value = textarea.value.trim();
      const { mode, style, ratio, model, seconds } = settings;
      return { mode, idea: isScript() ? '' : value, script: isScript() ? value : '', title: isScript() ? title.value.trim() : value.slice(0, 80), style, notes: notes.value.trim(), aspect_ratio: ratio, clip_seconds: Number(seconds), video_model: model };
    },
    fill(s) {
      Object.assign(settings, DEFAULTS, s && { mode: s.mode, style: s.style, ratio: s.aspect_ratio, seconds: String(s.clip_seconds), model: s.video_model });
      textarea.value = (s && (s.mode === 'script2video' ? s.script : s.idea)) || '';
      title.value = s?.title || '';
      notes.value = s?.notes || '';
      for (const show of pickers) show();
      updateMode();
      refresh();
    },
  };
}
