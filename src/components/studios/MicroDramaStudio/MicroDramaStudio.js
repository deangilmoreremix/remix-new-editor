// SmartVid SmartDrama: idea or script -> short drama, in one click or step by step. The pipeline is the
// unmodified https://github.com/Anil-matcha/Open-AI-Micro-Drama-Generator, run by the shared gateway (see
// netlify/functions/microdrama.js). Built like the other studios: hero banner, prompt bar with pills, card grid.
import { mountStudioChrome } from '../../../lib/studioChrome.js';
import { createStudioHeader } from '../../../lib/thumbnails.js';
import { projects } from '../../../lib/microdrama/api.js';
import { el, button, CONTROL_BTN, PRIMARY_BTN, SECTION_LABEL } from './ui.js';
import { createDropdown } from './dropdown.js';
import { createComposer } from './composer.js';
import { createJobs } from './jobs.js';
import { createProjectStore } from './project.js';
import { scriptStep } from './stepsStory.js';
import { exportStep } from './stepsMedia.js';
import { createIsland } from './island.js';
import { createStudioAdapter } from './studioAdapter.js';

const STEPS = ['Settings', 'Script', 'Assets', 'Storyboard', 'Video', 'Voice', 'Export'];
// Steps drawn here; the others are aid-studio's views (aid/), loaded lazily.
const RENDERERS = { script: scriptStep, export: exportStep };
/** Which steps have all their output. */
function doneSteps(p) {
  if (!p) return {};
  const all = (list, test) => list.length > 0 && list.every(test);
  const clips = all(p.shots, (s) => s.video_url);
  return {
    Settings: true,
    Script: all(p.scenes, (s) => s.script?.trim()),
    Assets: all(p.assets, (a) => a.image_url),
    Storyboard: all(p.shots, (s) => s.frame_url),
    Video: clips,
    Voice: clips && p.shots.every((s) => !s.dialogue?.trim() || s.voice_url),
    Export: !!p.export?.video_url,
  };
}

export function MicroDramaStudio() {
  const container = el('div', 'w-full h-full flex flex-col items-center justify-start bg-app-bg relative p-4 md:p-6 overflow-y-auto custom-scrollbar overflow-x-hidden');
  mountStudioChrome(container, { currentRoute: 'microdrama' });
  let step = 'settings';
  let filled = null; // the project whose settings are in the prompt bar
  let registry = []; // enable/disable functions of the current step's paid buttons

  const hero = el('div', 'flex flex-col items-center mb-2 md:mb-4 animate-fade-in-up w-full');
  hero.appendChild(createStudioHeader('microdrama', 'SmartDrama', 'Turn one story idea into a short drama'));

  const nav = el('div', 'w-full pb-3 flex flex-col gap-2');
  const stepBar = createIsland(el('div', 'w-full'));
  const view = createIsland(el('div', 'w-full'));
  const next = button('Next step', `${CONTROL_BTN} text-xs font-bold text-white self-end`, 'Next step', 'Opens the following step. Nothing is run or charged.',
    () => go(STEPS[STEPS.findIndex((name) => name.toLowerCase() === step) + 1].toLowerCase()));
  nav.append(next, stepBar.host);
  const status = el('div', 'w-full text-xs text-white/70');
  status.setAttribute('role', 'status');
  const saveBar = el('div', 'hidden w-full flex-wrap items-center gap-2 py-2');
  const saveBtn = button('Save changes', PRIMARY_BTN, 'Save changes', 'Saves your edits. Generated media that no longer matches an edit is cleared.', () => store.save());
  const discardBtn = button('Discard', CONTROL_BTN, 'Discard', 'Throws away your unsaved edits.', () => { filled = null; store.discard(); });
  discardBtn.classList.add('text-xs', 'text-white');
  saveBar.append(saveBtn, discardBtn, el('span', 'text-xs text-yellow-200', 'Unsaved changes. Save before generating.'));
  const body = el('div', 'w-full flex flex-col gap-4 mt-3');

  const store = createProjectStore({ onRender: () => render(), onDirty: () => syncDirty() });
  const studio = createStudioAdapter(store);
  const dropdown = createDropdown(container);
  const jobs = createJobs({ onChange: () => syncComposer() });
  const composer = createComposer(dropdown, {
    onMake: () => jobs.start(composer.jobBody(), composer.jobBody().script || composer.jobBody().idea),
    onSteps: async () => {
      if (!(await store.create(composer.projectSettings()))) return;
      step = 'script';
      render();
      loadProjects();
    },
    onSave: () => store.save({ settings: composer.projectSettings() }),
    // Unsaved settings count as edits, so nothing is generated with the old ones by surprise.
    onEdit: () => {
      if (!store.draft || store.busy()) return;
      store.draft.settings = composer.projectSettings();
      store.edit();
    },
    onNew: () => { step = 'settings'; store.close(); composer.fill(null); },
  });

  const ideas = el('div', 'flex flex-wrap gap-2 justify-center');
  for (const text of composer.ideas) {
    const chip = button('', CONTROL_BTN, 'Example idea', 'Puts this idea in the prompt. Nothing is generated until you click a generate button.', () => composer.useIdea(text));
    chip.appendChild(el('span', 'text-xs font-bold text-white group-hover:text-primary', text));
    ideas.appendChild(chip);
  }
  const mine = el('div', 'w-full flex flex-col gap-2');
  const list = el('div', 'flex flex-wrap gap-2');
  mine.append(el('h2', SECTION_LABEL, 'Your step-by-step projects'), list);
  mine.classList.add('hidden');
  const settingsView = el('div', 'w-full flex flex-col gap-8');
  settingsView.append(composer.node, ideas, mine, jobs.node);

  const stage = el('div', 'w-full mt-4 flex flex-col pb-24');
  stage.append(nav, status, saveBar, settingsView, body);
  container.append(hero, stage, dropdown.node);

  async function loadProjects() {
    try {
      const { projects: items = [] } = await projects.list();
      composer.allowSteps();
      list.replaceChildren(...items.map((item) => button(item.title || `Project ${item.id.slice(0, 8)}`, `${CONTROL_BTN} text-xs font-bold text-white`, 'Open project', 'Opens this project where you can carry on.', async () => {
        await store.open(item.id);
        if (store.draft) { step = 'script'; render(); }
      })));
      mine.classList.toggle('hidden', !items.length);
    } catch { /* not signed in, not set up, or a gateway without /projects: one-click only */ }
  }

  function syncComposer() {
    ideas.classList.toggle('hidden', !jobs.empty() || !!store.draft);
    composer.refresh({ busy: jobs.busy(), saving: store.sending, editing: !!store.draft, locked: store.busy() });
  }
  function syncDirty() {
    saveBar.classList.toggle('hidden', !store.dirty);
    saveBar.classList.toggle('flex', store.dirty);
    saveBtn.disabled = discardBtn.disabled = store.busy();
    for (const sync of registry) sync();
  }

  function go(id) { step = id; render(); }

  function render() {
    const project = store.draft;
    if (!project) step = 'settings';
    stepBar.render('StepBar', {
      steps: STEPS,
      step: STEPS.find((name) => name.toLowerCase() === step),
      done: doneSteps(project),
      action: project?.task?.running ? project.task.action : null,
      locked: !project,
      onStep: (name) => go(name.toLowerCase()),
    });
    next.classList.toggle('hidden', !project || step === 'export');
    if (project && filled !== project.id) composer.fill(project.settings);
    filled = project?.id || null;

    const task = project?.task;
    status.replaceChildren();
    if (task?.running) status.append(el('p', '', `${task.message || 'Working'}${task.total ? ` (${task.done} of ${task.total})` : ''}…`));
    else if (task?.error) status.append(el('p', 'text-red-300 break-words', `Last action failed: ${task.error}`));

    registry = [];
    settingsView.classList.toggle('hidden', step !== 'settings');
    settingsView.classList.toggle('flex', step === 'settings');
    const renderer = RENDERERS[step];
    if (renderer || step === 'settings') {
      view.unmount();
      body.replaceChildren(...(renderer ? renderer({ store, registry, rerender: render }) : []));
    } else {
      // The view stays mounted across renders, so the chosen view and the open editor survive; the key resets it per step.
      if (body.firstChild !== view.host) body.replaceChildren(view.host);
      view.render(step, { key: `${project.id}-${step}`, studio: studio(), goStep: (name) => go(name.toLowerCase()) });
    }
    syncComposer();
    syncDirty();
  }

  container.cleanup = () => { jobs.dispose(); store.dispose(); dropdown.close(); stepBar.unmount(); view.unmount(); };

  render();
  jobs.init();
  loadProjects();
  return container;
}
