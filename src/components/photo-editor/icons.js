/** Inline 24px stroke icons. */
const svg = (b) => `<svg viewBox="0 0 24 24" aria-hidden="true">${b}</svg>`;
export const ICONS = {
  move: svg('<path d="M5 3l14 8-6 2-2 6z"/>'),
  crop: svg('<path d="M6 2v14a2 2 0 002 2h14M18 22V8a2 2 0 00-2-2H2"/>'),
  brush: svg('<path d="M18 3l3 3-9 9-3-3z"/><path d="M9 12c-3 0-4 2-4 4 0 2-1 3-2 4 3 1 8 1 8-4"/>'),
  eraser: svg('<path d="M20 20H9L3 14a2 2 0 010-3l8-8a2 2 0 013 0l6 6a2 2 0 010 3l-8 8"/><path d="M8 8l8 8"/>'),
  mask: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="12" cy="12" r="5"/>'),
  text: svg('<path d="M4 7V4h16v3M9 20h6M12 4v16"/>'),
  rect: svg('<rect x="4" y="6" width="16" height="12"/>'),
  rounded: svg('<rect x="4" y="6" width="16" height="12" rx="4"/>'),
  ellipse: svg('<ellipse cx="12" cy="12" rx="9" ry="6"/>'),
  line: svg('<path d="M5 19L19 5"/>'),
  arrow: svg('<path d="M5 19L19 5M10 5h9v9"/>'),
  highlighter: svg('<path d="M9 11l4 4M4 20l4-1 10-10-3-3L5 16z"/><path d="M14 4l6 6"/>'),
  remove: svg('<path d="M4 20h16"/><path d="M7 16l8-8 3 3-8 8H7z"/><path d="M14 6l2-2 4 4-2 2"/><path d="M3 3l3 3M9 2v3M2 9h3"/>'),
  hand: svg('<path d="M8 13V5a1.5 1.5 0 013 0v6M11 11V3.5a1.5 1.5 0 013 0V11M14 11V5.5a1.5 1.5 0 013 0V14a7 7 0 01-7 7c-3 0-4-1-6-4l-2-3a1.5 1.5 0 012-2l3 3"/>'),
  eye: svg('<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>'),
  eyeOff: svg('<path d="M17.9 17.9A10.9 10.9 0 0112 19C5 19 1 12 1 12a18 18 0 015-5.9M9.9 4.2A9 9 0 0112 4c7 0 11 8 11 8a18 18 0 01-2.2 3.2M1 1l22 22"/>'),
  lock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 018 0v4"/>'),
  unlock: svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 017.5-2"/>'),
  up: svg('<path d="M12 19V5M5 12l7-7 7 7"/>'),
  down: svg('<path d="M12 5v14M19 12l-7 7-7-7"/>'),
  trash: svg('<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 010 12h-3"/>'),
  redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H10a6 6 0 000 12h3"/>'),
};
export const icon = (name) => ICONS[name] || '';
