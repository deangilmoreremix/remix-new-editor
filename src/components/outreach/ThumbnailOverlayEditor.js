// src/components/outreach/ThumbnailOverlayEditor.js
//
// Edit the thumbnail's text, shapes and pictures directly on the picture: drag to move, drag a corner to resize, drag the round handle to
// rotate, arrow keys to nudge, Delete to remove. It uses Konva (MIT, loaded only when you turn "Edit on the picture" on) for the handles and
// pointer handling. Konva draws nothing visible here: each item is a see-through box over the preview, and the preview canvas keeps being
// drawn by the thumbnail's own Canvas code (thumbnailOverlay.js), so what you edit is exactly what the campaign renders. Every change is
// also available as numbers and buttons in the designer (the list and panel there), for keyboard use.
//
// createOverlayEditor({ host, canvas, getItems, onLive(items), onCommit(items), onSelect(id|null), onRemove(id) }) -> Promise<{ sync, select, selected, destroy }>
import { updateItem } from '../../lib/outreach/thumbnailOverlay.js';

const LIME = '#c6ff2e';

export async function createOverlayEditor({ host, canvas, getItems, onLive = () => {}, onCommit = () => {}, onSelect = () => {}, onRemove = () => {} }) {
  const Konva = (await import('konva')).default;
  const layerDiv = document.createElement('div');
  layerDiv.className = 'absolute inset-0 touch-none';
  layerDiv.tabIndex = 0;
  layerDiv.setAttribute('data-thumb-overlay-stage', '');
  layerDiv.setAttribute('role', 'application');
  layerDiv.setAttribute('aria-label', 'Edit on the picture. Use the list below for keyboard editing.');
  host.appendChild(layerDiv);

  const size = () => ({ w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) });
  const stage = new Konva.Stage({ container: layerDiv, width: size().w, height: size().h });
  const layer = new Konva.Layer();
  stage.add(layer);
  const tr = new Konva.Transformer({
    rotateEnabled: true, keepRatio: false, ignoreStroke: true, rotationSnaps: [0, 45, 90, 135, 180, -45, -90, -135], rotationSnapTolerance: 4,
    borderStroke: LIME, anchorStroke: LIME, anchorFill: '#0b0b0f', anchorSize: 10, anchorCornerRadius: 3, rotateAnchorOffset: 24, padding: 0,
    boundBoxFunc: (oldBox, newBox) => (newBox.width < 12 || newBox.height < 12 ? oldBox : newBox),
  });
  layer.add(tr);

  let selectedId = null;
  let destroyed = false;
  // While an item is being dragged or transformed the boxes are not rebuilt (a resize or a redraw from outside would cut the gesture short); the rebuild waits for the drop.
  let gesture = false; let pending = false;

  const toItem = (node) => {
    const { w: W, h: H } = size();
    const w = (node.width() * node.scaleX()) / W; const h = (node.height() * node.scaleY()) / H;
    let rot = node.rotation() % 360; if (rot > 180) rot -= 360; if (rot < -180) rot += 360;
    return { x: node.x() / W - w / 2, y: node.y() / H - h / 2, w, h, rotation: rot };
  };
  const change = (id, node) => updateItem(getItems(), id, toItem(node));

  function build() {
    if (destroyed) return;
    if (gesture) { pending = true; return; }
    pending = false;
    const { w: W, h: H } = size();
    stage.size({ width: W, height: H });
    layer.getChildren((n) => n !== tr).forEach((n) => n.destroy());
    getItems().forEach((it) => {
      const bw = it.w * W; const bh = it.h * H;
      const node = new Konva.Rect({
        id: it.id, name: 'item', x: (it.x + it.w / 2) * W, y: (it.y + it.h / 2) * H, width: bw, height: bh, offsetX: bw / 2, offsetY: bh / 2, rotation: it.rotation,
        fill: 'rgba(0,0,0,0.004)', stroke: it.id === selectedId ? LIME : 'rgba(198,255,46,0.5)', strokeWidth: 1, dash: it.id === selectedId ? [] : [4, 3], draggable: true,
      });
      node.on('mousedown touchstart', () => select(it.id));
      node.on('dragstart transformstart', () => { gesture = true; });
      node.on('dragmove transform', () => onLive(change(it.id, node)));
      node.on('dragend', () => { gesture = false; onCommit(change(it.id, node)); if (pending) build(); });
      node.on('transformend', () => {
        const next = change(it.id, node);
        node.scale({ x: 1, y: 1 });
        gesture = false;
        onCommit(next);
        if (pending) build();
      });
      node.on('mouseenter', () => { layerDiv.style.cursor = 'move'; });
      node.on('mouseleave', () => { layerDiv.style.cursor = ''; });
      layer.add(node);
    });
    tr.moveToTop();
    attach();
    layer.batchDraw();
  }

  function attach() {
    const node = selectedId ? layer.getChildren().find((n) => n !== tr && n.id() === selectedId) || null : null;
    tr.nodes(node ? [node] : []);
  }

  function select(id) {
    const next = id && getItems().some((i) => i.id === id) ? id : null;
    if (next === selectedId) return;
    selectedId = next;
    layer.getChildren((n) => n !== tr).forEach((n) => { const on = n.id() === selectedId; n.stroke(on ? LIME : 'rgba(198,255,46,0.5)'); n.dash(on ? [] : [4, 3]); });
    attach(); layer.batchDraw();
    onSelect(selectedId);
  }

  stage.on('mousedown touchstart', (e) => { if (e.target === stage) select(null); });
  layerDiv.addEventListener('keydown', (e) => {
    if (!selectedId) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onRemove(selectedId); return; }
    const step = e.shiftKey ? 0.02 : 0.005;
    const move = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!move) return;
    e.preventDefault();
    const it = getItems().find((i) => i.id === selectedId);
    if (it) onCommit(updateItem(getItems(), selectedId, { x: it.x + move[0], y: it.y + move[1] }));
  });

  const RO = globalThis.ResizeObserver;
  const ro = typeof RO === 'function' ? new RO(() => build()) : null;
  ro?.observe(canvas);
  build();

  return {
    /** Redraw the handles after the items changed from outside (the panel, undo, a new item). */
    sync: build,
    select,
    selected: () => selectedId,
    destroy() { destroyed = true; ro?.disconnect(); try { stage.destroy(); } catch { /* gone */ } layerDiv.remove(); },
  };
}
