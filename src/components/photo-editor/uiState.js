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
      ui.shapePreview = null;
      ui.emit('tool', tool);
    },
  };
  return ui;
}

export const BRUSH_TOOLS = ['brush', 'eraser', 'mask'];
export const SHAPE_TOOLS = ['rect', 'rounded', 'ellipse', 'line', 'arrow', 'highlighter'];
