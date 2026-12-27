// Script step. Assets, Storyboard, Video and Voice are React views (aidViews/views.jsx).
import { el, button, CONTROL_BTN, PANEL, FIELD, tip } from './ui.js';
import { newId } from './project.js';
import { field, paidBar, redoButton, removeButton } from './widgets.js';

const addButton = (store, what, onAdd) => {
  const b = button(`Add ${what}`, `${CONTROL_BTN} text-xs font-bold text-white self-start`, `Add ${what}`, `Adds an empty ${what}. Save to keep it.`, () => { onAdd(); });
  b.disabled = store.busy();
  return b;
};

export function scriptStep({ store, registry, rerender }) {
  const p = store.draft;
  const nodes = [paidBar(store, registry, {
    label: p.scenes.length ? 'Write script again' : 'Write script', action: 'script',
    hint: p.scenes.length ? 'Writes a new story and scenes, replacing these.' : 'Writes the story and scenes.',
    warning: p.scenes.length ? `This replaces your scenes${p.shots.length ? ' and clears all shots, with their frames, clips and voices' : ''}.` : '',
  })];
  nodes.push(field(store, p, 'story', 'Story', 'The story behind the drama. Edit it freely.', { rows: 5 }));
  for (const scene of p.scenes) {
    const card = el('div', PANEL);
    const ask = el('input', FIELD);
    ask.placeholder = 'Ask AI to change this scene, e.g. make it tenser';
    ask.setAttribute('aria-label', 'Rewrite instruction');
    ask.disabled = store.busy();
    tip(ask, 'Rewrite instruction', 'What the AI should change in this scene.');
    card.append(
      field(store, scene, 'title', 'Scene title', 'A short name for the scene.'),
      field(store, scene, 'script', 'Scene script', 'What happens and what is said.', { rows: 6 }),
      ask,
      redoButton(store, registry, { label: 'Rewrite with AI', hint: 'Rewrites this scene following your instruction.', action: 'rewrite', id: scene.id, instruction: () => ask.value.trim() }),
      removeButton(store, p.scenes, scene, 'scene', rerender),
    );
    nodes.push(card);
  }
  nodes.push(addButton(store, 'scene', () => { p.scenes.push({ id: newId(), title: '', script: '' }); store.edit(); rerender(); }));
  return nodes;
}
