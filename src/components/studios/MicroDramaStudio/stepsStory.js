// Script and Assets steps, and the data behind the Storyboard step.
import { el, button, CONTROL_BTN, PANEL, GRID, FIELD, tip } from './ui.js';
import { newId } from './project.js';
import { field, media, failure, paidBar, redoButton, removeButton } from './widgets.js';

// Voices offered by the screens (STUDIO_API.md).
export const VOICES = ['English_expressive_narrator', 'English_radiant_girl', 'English_magnetic_voiced_man', 'English_compelling_lady1', 'English_Trustworth_Man', 'English_CalmWoman',
  'English_Gentle-voiced_man', 'English_Graceful_Lady', 'English_Diligent_Man', 'English_PlayfulGirl'];
export const voiceOptions = [['', 'No voice chosen'], ...VOICES.map((v) => [v, v.replace('English_', '').replace(/[_-]/g, ' ')])];
const KINDS = [['character', 'Character'], ['scene', 'Scene'], ['prop', 'Prop']];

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

export function assetsStep({ store, registry, rerender }) {
  const p = store.draft;
  const missing = p.assets.filter((a) => !a.image_url);
  const nodes = [
    paidBar(store, registry, { label: p.assets.length ? 'List assets again' : 'List assets', hint: 'Lists the characters, locations and props once for the whole drama.', action: 'assets', empty: p.scenes.length ? null : 'Write the script first.' }),
    paidBar(store, registry, { label: 'Make missing images', hint: 'Makes one reference image for each asset without one.', action: 'images', empty: missing.length ? null : 'No images are missing.' }),
  ];
  const grid = el('div', GRID);
  for (const asset of p.assets) {
    const card = el('div', PANEL);
    if (asset.image_url) card.appendChild(media('img', asset.image_url, asset.name));
    card.append(...[failure(asset),
      field(store, asset, 'kind', 'Kind', 'Character, scene (location) or prop.', { options: KINDS }),
      field(store, asset, 'name', 'Name', 'Used to match the asset in shots.'),
      field(store, asset, 'description', 'Description', 'How it looks. Changing this clears its image.', { rows: 3 }),
      asset.kind === 'character' ? field(store, asset, 'outfit', 'Outfit', 'What the character wears. Changing this clears the image.') : null,
      asset.kind === 'character' ? field(store, asset, 'voice_id', 'Voice', 'The voice used for this character\'s dialogue.', { options: voiceOptions }) : null,
      redoButton(store, registry, { label: asset.image_url ? 'Redo image' : 'Make image', hint: 'Makes this reference image.', action: 'images', id: asset.id }),
      removeButton(store, p.assets, asset, 'asset', rerender),
    ].filter(Boolean));
    grid.appendChild(card);
  }
  nodes.push(grid, addButton(store, 'asset', () => { p.assets.push({ id: newId(), kind: 'character', name: '', description: '', outfit: '', voice_id: '' }); store.edit(); rerender(); }));
  return nodes;
}

/** Data, actions and paid buttons for the Storyboard step's React view (aid/StoryboardStep.jsx). */
export function storyboardProps({ store, registry, rerender, go }) {
  const p = store.draft;
  const changed = () => { store.edit(); rerender(); };
  const tools = {
    batch: [
      paidBar(store, registry, { label: p.shots.length ? 'Fill missing shots' : 'Make storyboard', hint: 'Plans the shots for each scene that has none.', action: 'storyboard', empty: p.scenes.length ? null : 'Write the script first.' }),
      paidBar(store, registry, { label: 'Make missing frames', hint: 'Makes the first frame of each shot from its assets\' images.', action: 'frames', empty: p.shots.some((s) => !s.frame_url) ? null : 'No frames are missing.' }),
    ],
    scene: new Map(p.scenes.map((scene) => [scene.id, redoButton(store, registry, { label: 'Redo scene shots', hint: 'Plans this scene\'s shots again, replacing them.', action: 'storyboard', id: scene.id })])),
    frame: new Map(p.shots.map((shot) => [shot.id, redoButton(store, registry, { label: shot.frame_url ? 'Redo frame' : 'Make frame', hint: 'Makes this shot\'s first frame.', action: 'frames', id: shot.id })])),
  };
  const blank = (sceneId) => ({ id: newId(), scene_id: sceneId, visual: '', motion: '', audio: '', speaker: '', dialogue: '', asset_ids: [] });
  const ops = {
    go,
    edit: () => store.edit(),
    /** Before the shot `beforeId`, or after the scene's last shot. */
    insert(sceneId, beforeId) {
      let at = p.shots.findIndex((s) => s.id === beforeId);
      if (at < 0) at = p.shots.findLastIndex((s) => s.scene_id === sceneId) + 1 || p.shots.length;
      p.shots.splice(at, 0, blank(sceneId));
      changed();
    },
    copy(shot) {
      const { scene_id: sceneId, visual, motion, audio, speaker, dialogue, asset_ids: ids } = shot;
      p.shots.splice(p.shots.indexOf(shot) + 1, 0, { ...blank(sceneId), visual, motion, audio, speaker, dialogue, asset_ids: [...(ids || [])] });
      changed();
    },
    remove(shot) { p.shots.splice(p.shots.indexOf(shot), 1); changed(); },
    /** Reorders within one scene; the gateway orders shots by scene. */
    move(fromId, toId) {
      const from = p.shots.findIndex((s) => s.id === fromId);
      const to = p.shots.findIndex((s) => s.id === toId);
      if (from < 0 || to < 0 || from === to || p.shots[from].scene_id !== p.shots[to].scene_id) return;
      p.shots.splice(to, 0, ...p.shots.splice(from, 1));
      changed();
    },
  };
  return { project: p, busy: store.busy(), tools, ops };
}
