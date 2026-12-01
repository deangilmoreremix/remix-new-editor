/** Shared UI state (active tool, tool options, view) + a tiny event bus. */
export function createUi() {
  const handlers = new Set();
  const ui = {
    tool: 'move',
    snap: true,
    guides: { x: false, y: false },
    brush: { size: 48, hardness: 0.7, opacity: 1, color: '#ff3b30' },
    eraser: { size: 64, hardness: 0.7, opacity: 1 },
    mask: { mode: 'hide', size: 90, hardness: 0.6, opacity: 1 },
    shape: { fill: '#d9ff00', fillEnabled: true, stroke: '#ff3b30', strokeEnabled: false, strokeWidth: 10 },
    text: { font: 'Sans-serif', color: '#ffffff', bold: true },
    crop: { aspect: 'Free', rect: null },
    compare: { mode: 'off', pos: 0.5 },
    view: { zoom: 1, ox: 0, oy: 0 },
    exportOpts: { format: 'PNG', quality: 90, scale: 1 },
    remove: { size: 60, mode: 'paint', mask: null },
    retouch: { mode: 'clone', size: 48, hardness: 0.5, opacity: 1, strength: 0.5, range: 'midtones', aligned: true, color: '#d2691e', tolerance: 35, source: null, offset: null, settingSource: false, sourceHover: null },
    select: { shape: 'rect', mode: 'replace' },
    wand: { tolerance: 32, contiguous: true, sampleAll: true, mode: 'replace' },
    fillOpts: { color: '#ff3b30', color2: '#3b82f6', gradient: false, angle: 90, opacity: 1 },
    selPreview: null, // { shape, p0, p1, points } while a selection shape is being drawn
    poly: null, // { points, mode } while a polygon selection is being clicked out
    multi: new Set(), // extra layer ids picked in the layers panel (for Group)
    job: null,
    jobError: '',
    hover: null,
    shapePreview: null,
    on(fn) { handlers.add(fn); return () => handlers.delete(fn); },
    emit(type, payload) { handlers.forEach((fn) => fn(type, payload)); },
    setTool(tool) {
      if (ui.tool === tool) return;
      ui.tool = tool;
      if (tool !== 'crop') ui.crop.rect = null;
      ui.shapePreview = null; ui.selPreview = null; ui.poly = null;
      ui.emit('tool', tool);
    },
  };
  return ui;
}

export const BRUSH_TOOLS = ['brush', 'eraser', 'mask'];
export const SHAPE_TOOLS = ['rect', 'rounded', 'ellipse', 'line', 'arrow', 'highlighter'];

/** Tools that paint with a round brush (circle cursor, size from their options). */
export const RETOUCH_TOOL = 'retouch';
export const SELECT_TOOLS = ['select', 'wand'];
/** The options object that holds `size` for the active brush-like tool, or null. */
export function brushOptions(ui) {
  const t = ui.tool;
  return t === 'brush' ? ui.brush : t === 'eraser' ? ui.eraser : t === 'mask' ? ui.mask : t === 'remove' ? ui.remove : t === RETOUCH_TOOL ? ui.retouch : null;
}
