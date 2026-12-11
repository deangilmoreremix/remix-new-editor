/** Keyboard shortcuts of the preview viewer, as data so the help reference and the handlers stay in one place. */
export const SHORTCUTS = [
  { keys: ['Space', 'K'], action: 'Play or pause', group: 'Playback' },
  { keys: ['←'], action: 'Rewind 5 seconds', group: 'Playback' },
  { keys: ['→'], action: 'Forward 5 seconds', group: 'Playback' },
  { keys: ['J'], action: 'Rewind 10 seconds', group: 'Playback' },
  { keys: ['L'], action: 'Forward 10 seconds', group: 'Playback' },
  { keys: [','], action: 'Previous frame (when the frame rate is known)', group: 'Playback' },
  { keys: ['.'], action: 'Next frame (when the frame rate is known)', group: 'Playback' },
  { keys: ['↑'], action: 'Volume up', group: 'Sound' },
  { keys: ['↓'], action: 'Volume down', group: 'Sound' },
  { keys: ['M'], action: 'Mute or unmute', group: 'Sound' },
  { keys: ['F'], action: 'Fullscreen', group: 'View' },
  { keys: ['C'], action: 'Show or hide captions (when loaded)', group: 'View' },
  { keys: ['B'], action: 'Bookmark this moment', group: 'Navigate' },
  { keys: ['Esc'], action: 'Close the open menu, panel or viewing mode', group: 'View' },
  { keys: ['Double-tap left / right'], action: 'Back / forward 10 seconds (touch)', group: 'Touch' },
  { keys: ['Pinch', 'Drag'], action: 'Zoom and pan the picture (touch)', group: 'Touch' },
];

export function filterShortcuts(query, list = SHORTCUTS) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return list;
  return list.filter((s) => `${s.keys.join(' ')} ${s.action} ${s.group}`.toLowerCase().includes(q));
}
