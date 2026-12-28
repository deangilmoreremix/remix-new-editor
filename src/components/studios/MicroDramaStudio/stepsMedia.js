// Export step.
import { el, tip, button, PANEL, PRIMARY_BTN } from './ui.js';
import { media } from './widgets.js';

const shotName = (p, shot) => {
  const scene = p.scenes.findIndex((s) => s.id === shot.scene_id);
  const n = p.shots.filter((s) => s.scene_id === shot.scene_id).indexOf(shot);
  return `Scene ${scene + 1}, shot ${n + 1}`;
};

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
