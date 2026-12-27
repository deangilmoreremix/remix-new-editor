// Video, Voice and Export steps.
import { el, tip, button, PANEL, GRID, PRIMARY_BTN } from './ui.js';
import { field, media, failure, paidBar, redoButton } from './widgets.js';
import { voiceOptions } from './stepsStory.js';

const shotName = (p, shot) => {
  const scene = p.scenes.findIndex((s) => s.id === shot.scene_id);
  const n = p.shots.filter((s) => s.scene_id === shot.scene_id).indexOf(shot);
  return `Scene ${scene + 1}, shot ${n + 1}`;
};

export function videoStep({ store, registry }) {
  const p = store.draft;
  const missing = p.shots.filter((s) => !s.video_url);
  const nodes = [paidBar(store, registry, { label: 'Make missing clips', hint: 'Makes a clip from each shot\'s first frame.', action: 'videos', empty: !p.shots.length ? 'Make the storyboard first.' : missing.length ? null : 'No clips are missing.' })];
  const grid = el('div', GRID);
  for (const shot of p.shots) {
    const card = el('div', PANEL);
    card.append(el('p', 'text-xs font-bold text-white', shotName(p, shot)));
    if (shot.video_url) card.appendChild(media('video', shot.video_url));
    else if (shot.frame_url) card.appendChild(media('img', shot.frame_url, 'First frame'));
    card.append(...[failure(shot),
      field(store, shot, 'motion', 'Motion', 'What moves in the clip. Changing this clears the clips.', { rows: 2 }),
      redoButton(store, registry, { label: shot.video_url ? 'Redo clip' : 'Make clip', hint: 'Makes this shot\'s clip.', action: 'videos', id: shot.id }),
    ].filter(Boolean));
    grid.appendChild(card);
  }
  nodes.push(grid);
  return nodes;
}

export function voiceStep({ store, registry }) {
  const p = store.draft;
  const lines = p.shots.filter((s) => s.dialogue?.trim());
  if (!lines.length) return [el('p', 'text-xs text-white/60', 'No shot has dialogue. Add lines in the Storyboard step.')];
  const nodes = [
    paidBar(store, registry, { label: 'Make missing voices', hint: 'Speaks each line in the speaker\'s voice.', action: 'voices', empty: lines.some((s) => !s.voice_url) ? null : 'No voices are missing.' }),
    paidBar(store, registry, { label: 'Lip sync missing shots', hint: 'Matches mouths to the voice for shots that have a clip and a voice.', action: 'lipsync', empty: lines.some((s) => s.video_url && s.voice_url && !s.lipsync_url) ? null : 'No shot with a clip and a voice needs lip sync.' }),
  ];
  const grid = el('div', GRID);
  for (const shot of lines) {
    const card = el('div', PANEL);
    const speaker = p.assets.find((a) => a.kind === 'character' && a.name === shot.speaker);
    card.append(el('p', 'text-xs font-bold text-white', `${shotName(p, shot)} · ${shot.speaker || 'No speaker'}`));
    if (shot.lipsync_url || shot.video_url) card.appendChild(media('video', shot.lipsync_url || shot.video_url));
    if (shot.voice_url) card.appendChild(media('audio', shot.voice_url));
    card.append(...[failure(shot),
      field(store, shot, 'dialogue', 'Dialogue', 'The spoken line. Changing this clears voice and lip sync.', { rows: 2 }),
      speaker ? field(store, speaker, 'voice_id', `Voice for ${speaker.name}`, 'Used for all of this character\'s lines. Changing it clears their voice and lip sync.', { options: voiceOptions }) : null,
      redoButton(store, registry, { label: shot.voice_url ? 'Redo voice' : 'Make voice', hint: 'Speaks this line.', action: 'voices', id: shot.id }),
      redoButton(store, registry, { label: shot.lipsync_url ? 'Redo lip sync' : 'Lip sync', hint: 'Matches the mouth to the voice.', action: 'lipsync', id: shot.id, disabled: !shot.video_url || !shot.voice_url }),
    ].filter(Boolean));
    grid.appendChild(card);
  }
  nodes.push(grid);
  return nodes;
}

export function exportStep({ store, registry }) {
  const p = store.draft;
  // The gateway also refuses a scene with no shots.
  const missing = [
    ...p.shots.filter((s) => !s.video_url).map((s) => shotName(p, s)),
    ...p.scenes.flatMap((scene, i) => (p.shots.some((s) => s.scene_id === scene.id) ? [] : [`Scene ${i + 1} (no shots)`])),
  ];
  const nodes = [];
  const skip = el('input');
  skip.type = 'checkbox';
  const run = button('Export video', PRIMARY_BTN, 'Export video', 'Joins the clips into one MP4 with subtitles (SRT).', () => store.run({ action: 'export', ...(skip.checked && { skip_missing: true }) }));
  const sync = () => { run.disabled = store.locked() || !p.shots.some((s) => s.video_url) || (missing.length > 0 && !skip.checked); };
  registry.push(sync);
  if (missing.length) {
    nodes.push(el('p', 'text-xs text-red-300', `Missing clips: ${missing.join('; ')}`));
    const label = el('label', 'flex items-center gap-2 text-xs text-white/70');
    skip.onchange = sync;
    label.append(tip(skip, 'Leave out missing clips', 'Exports without these shots and lists what was left out.'), el('span', '', 'Export without the missing clips'));
    nodes.push(label);
  }
  if (!p.shots.length) nodes.push(el('p', 'text-xs text-white/60', 'Make the storyboard and clips first.'));
  sync();
  nodes.push(run);
  const { video_url: video, srt_url: srt, skipped = [] } = p.export || {};
  if (skipped.length) {
    nodes.push(el('p', 'text-xs text-yellow-200', `Left out: ${skipped.map((x) => x.label || x.id || x).join('; ')}`));
  }
  if (video) {
    const card = el('div', `${PANEL} max-w-3xl`);
    const links = el('div', 'flex gap-4 text-xs text-primary');
    const link = (href, text, file, help) => { const a = el('a', '', text); a.href = href; a.download = file; a.target = '_blank'; a.rel = 'noopener noreferrer'; return tip(a, text, help); };
    links.appendChild(link(video, 'Download video', `microdrama-${p.id}.mp4`, 'Saves the finished MP4.'));
    if (srt) links.appendChild(link(srt, 'Download subtitles', `microdrama-${p.id}.srt`, 'Saves the SRT subtitle file.'));
    card.append(media('video', video), links);
    nodes.push(card);
  }
  return nodes;
}
