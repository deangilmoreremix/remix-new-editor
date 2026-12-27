// Script, Assets and Storyboard steps.
import { el, button, CONTROL_BTN, PANEL, GRID, FIELD, SECTION_LABEL, tip } from './ui.js';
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

export function storyboardStep({ store, registry, rerender }) {
  const p = store.draft;
  const nodes = [
    paidBar(store, registry, { label: p.shots.length ? 'Fill missing shots' : 'Make storyboard', hint: 'Plans the shots for each scene that has none.', action: 'storyboard', empty: p.scenes.length ? null : 'Write the script first.' }),
    paidBar(store, registry, { label: 'Make missing frames', hint: 'Makes the first frame of each shot from its assets\' images.', action: 'frames', empty: p.shots.some((s) => !s.frame_url) ? null : 'No frames are missing.' }),
  ];
  const characters = p.assets.filter((a) => a.kind === 'character' && a.name).map((a) => [a.name, a.name]);
  p.scenes.forEach((scene, i) => {
    const head = el('div', 'flex items-center gap-3 flex-wrap');
    head.append(el('h3', SECTION_LABEL, scene.title || `Scene ${i + 1}`), redoButton(store, registry, { label: 'Redo scene shots', hint: 'Plans this scene\'s shots again, replacing them.', action: 'storyboard', id: scene.id }));
    const grid = el('div', GRID);
    for (const shot of p.shots.filter((s) => s.scene_id === scene.id)) {
      const card = el('div', PANEL);
      if (shot.frame_url) card.appendChild(media('img', shot.frame_url, 'First frame'));
      const chips = el('div', 'flex flex-wrap gap-2');
      for (const asset of p.assets) {
        const box = el('input');
        box.type = 'checkbox';
        box.checked = shot.asset_ids?.includes(asset.id);
        box.disabled = store.busy();
        box.onchange = () => { shot.asset_ids = box.checked ? [...(shot.asset_ids || []), asset.id] : shot.asset_ids.filter((x) => x !== asset.id); store.edit(); };
        const label = el('label', 'flex items-center gap-1 text-xs text-white/70');
        label.append(tip(box, asset.name || 'Asset', 'Uses this asset\'s image in the shot\'s frame.'), el('span', '', asset.name || 'Unnamed'));
        chips.appendChild(label);
      }
      const speakers = [['', 'Nobody'], ...characters];
      if (shot.speaker && !speakers.some(([v]) => v === shot.speaker)) speakers.push([shot.speaker, shot.speaker]);
      card.append(...[failure(shot),
        field(store, shot, 'visual', 'Visual', 'What the first frame shows. Changing this clears the frame and clips.', { rows: 3 }),
        field(store, shot, 'motion', 'Motion', 'What moves in the clip. Changing this clears the clips.', { rows: 2 }),
        field(store, shot, 'audio', 'Sound', 'What is heard. Changing this clears the clips.'),
        field(store, shot, 'speaker', 'Speaker', 'Who says the line.', { options: speakers }),
        field(store, shot, 'dialogue', 'Dialogue', 'The spoken line. Changing this clears voice and lip sync.', { rows: 2 }),
        chips,
        redoButton(store, registry, { label: shot.frame_url ? 'Redo frame' : 'Make frame', hint: 'Makes this shot\'s first frame.', action: 'frames', id: shot.id }),
        removeButton(store, p.shots, shot, 'shot', rerender),
      ].filter(Boolean));
      grid.appendChild(card);
    }
    nodes.push(head, grid, addButton(store, 'shot', () => { p.shots.push({ id: newId(), scene_id: scene.id, visual: '', motion: '', audio: '', speaker: '', dialogue: '', asset_ids: [] }); store.edit(); rerender(); }));
  });
  return nodes;
}
