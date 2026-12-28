// The left column of the image viewer: the picture, its view tools and full screen. Nothing here changes the file;
// zoom, rotate, flip and picture adjustments are how it is shown.
import {
  PICTURE_CONTROLS, PICTURE_PRESETS, VIEW_DEFAULTS, buildFilter, buildTransform, clampPan, nextZoomStep,
  rotationFit, ZOOM_MAX, normalizePicture,
} from '../../lib/playback/viewAdjust.js';
import '../../styles/image-stage.css';

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};
const button = (tool, label, title) => {
  const b = el('button', 'ims-btn', label);
  b.type = 'button';
  b.dataset.tool = tool;
  if (title) { b.title = title; b.setAttribute('aria-label', title); }
  return b;
};

export function createImageStage({ url, alt = '' } = {}) {
  const state = { url, native: false, view: { ...VIEW_DEFAULTS }, picture: normalizePicture(), panel: '' };
  const root = el('div', 'ims');
  root.tabIndex = -1;

  const top = el('div', 'ims-row');
  top.append(
    button('improve', 'Improve Picture'), button('view', 'Zoom & View'), button('info', 'Info'), button('fullscreen', 'Full screen'),
  );
  const panel = el('div', 'ims-panel');
  panel.hidden = true;
  const frame = el('div', 'ims-frame');
  const img = el('img', 'ims-img');
  img.alt = alt;
  img.draggable = false;
  // The picture sits in a layer of its own, so before/after can cut it in screen space however it is rotated.
  const layer = el('div', 'ims-layer');
  layer.appendChild(img);
  const missing = el('p', 'ims-missing', 'This picture could not be loaded.');
  missing.setAttribute('role', 'status');
  missing.hidden = true;
  img.addEventListener('error', () => { missing.hidden = false; });
  img.addEventListener('load', () => { missing.hidden = true; });
  frame.append(layer, missing);
  const bottom = el('div', 'ims-row');
  bottom.append(
    button('zoom-out', '−', 'Zoom out'), button('fit', 'Fit'), button('actual', '100%', 'Actual size'), button('zoom-in', '+', 'Zoom in'),
    button('rotate-left', '↺', 'Rotate left'), button('rotate-right', '↻', 'Rotate right'), button('flip', 'Flip'),
  );
  const toolRow = el('div', 'ims-row ims-edit');
  root.append(top, panel, frame, bottom, toolRow);

  const box = () => ({ width: frame.clientWidth, height: frame.clientHeight });
  function paint() {
    // At its own size nothing is scaled, only turned and flipped.
    const { rotate, flipH, flipV } = state.view;
    img.style.transform = state.native
      ? [rotate ? `rotate(${rotate}deg)` : '', flipH ? 'scaleX(-1)' : '', flipV ? 'scaleY(-1)' : ''].filter(Boolean).join(' ') || 'none'
      : buildTransform(state.view, box());
    img.style.filter = buildFilter(state.picture);
    // A picture smaller than the frame is shown at its own size by not fitting it at all.
    img.style.objectFit = state.native ? 'none' : state.view.fit;
    // At its own size the element is the picture's own box, centred: a frame-sized one would cut a tall picture
    // before rotating it.
    const { naturalWidth: w, naturalHeight: h } = img;
    Object.assign(img.style, state.native
      ? { width: `${w}px`, height: `${h}px`, left: `calc(50% - ${w / 2}px)`, top: `calc(50% - ${h / 2}px)` }
      : { width: '', height: '', left: '', top: '' });
    frame.classList.toggle('is-zoomed', state.view.zoom > 1);
    root.dispatchEvent(new CustomEvent('ims:paint'));
  }
  const setView = (over) => {
    if ('zoom' in over || 'fit' in over) state.native = false;
    const v = { ...state.view, ...over };
    state.view = { ...v, ...clampPan(v.panX, v.panY, v.zoom, box()) };
    paint();
  };
  const setUrl = (next) => {
    state.url = next;
    state.native = false;
    missing.hidden = true;
    img.src = next;
    paint();
    root.dispatchEvent(new CustomEvent('ims:change', { detail: next }));
  };
  const reset = () => { state.native = false; state.view = { ...VIEW_DEFAULTS }; state.picture = normalizePicture(); showPanel(''); paint(); };

  function infoRows() {
    let host = '';
    let type = '';
    try {
      const u = new URL(state.url, globalThis.location?.href);
      host = u.protocol === 'data:' ? 'Edited on this device' : u.host;
      type = (u.protocol === 'data:' ? u.pathname.split(/[;,]/)[0].split('/')[1] : u.pathname.match(/\.(\w{3,4})$/)?.[1]) || '';
    } catch { /* leave blank */ }
    return [
      ['Size', img.naturalWidth ? `${img.naturalWidth} × ${img.naturalHeight}` : 'Unknown'],
      ['Type', type ? type.toUpperCase() : 'Unknown'],
      ['From', host || 'Unknown'],
    ];
  }

  function showPanel(name) {
    state.panel = name;
    panel.hidden = !name;
    panel.replaceChildren();
    if (name === 'improve') {
      const presets = el('div', 'ims-row');
      Object.entries(PICTURE_PRESETS).forEach(([id, p]) => {
        const b = el('button', 'ims-btn', p.label);
        b.type = 'button';
        b.dataset.preset = id;
        presets.appendChild(b);
      });
      const sliders = el('div', 'ims-sliders');
      PICTURE_CONTROLS.forEach((c) => {
        const label = el('label', 'ims-slider', c.label);
        const input = el('input');
        Object.assign(input, { type: 'range', min: c.min, max: c.max, step: 1, value: state.picture[c.key] });
        input.dataset.picture = c.key;
        label.appendChild(input);
        sliders.appendChild(label);
      });
      panel.append(presets, sliders);
    } else if (name === 'view') {
      const row = el('div', 'ims-row');
      row.append(button('fit-contain', 'Show whole picture'), button('fit-cover', 'Fill frame'), button('flip-v', 'Flip vertical'));
      panel.appendChild(row);
    } else if (name === 'info') {
      const list = el('dl', 'ims-info');
      infoRows().forEach(([k, v]) => list.append(el('dt', '', k), el('dd', '', v)));
      panel.appendChild(list);
    }
  }

  const isFullscreen = () => root.classList.contains('is-fullscreen');
  function setFullscreen(on) {
    root.classList.toggle('is-fullscreen', on);
    root.querySelector('[data-tool="fullscreen"]').textContent = on ? 'Exit full screen' : 'Full screen';
    if (on) root.focus();
    paint();
  }

  let step = null;
  const actions = {
    improve: () => showPanel(state.panel === 'improve' ? '' : 'improve'),
    view: () => showPanel(state.panel === 'view' ? '' : 'view'),
    info: () => showPanel(state.panel === 'info' ? '' : 'info'),
    fullscreen: () => setFullscreen(!isFullscreen()),
    'zoom-in': () => setView({ zoom: nextZoomStep(state.view.zoom, 1) }),
    // A small picture at its own size is already smaller than the frame: fitting it would enlarge it.
    'zoom-out': () => { if (!state.native) setView({ zoom: nextZoomStep(state.view.zoom, -1) }); },
    prev: () => step?.(-1),
    next: () => step?.(1),
    fit: () => { state.native = false; state.view = { ...VIEW_DEFAULTS }; paint(); },
    actual: () => {
      const { width, height } = box();
      const { naturalWidth: w, naturalHeight: h } = img;
      const { rotate, flipH, flipV } = state.view;
      // On its side the picture's width and height swap, and the painter shrinks it: cancel that, do not magnify.
      const [across, down] = rotate % 180 === 0 ? [w, h] : [h, w];
      if (w && h && across <= width && down <= height) {
        state.view = { ...VIEW_DEFAULTS, rotate, flipH, flipV };
        state.native = true;
        paint();
        return;
      }
      // 100% is measured against the whole-picture fit, less the shrink a quarter turn adds.
      // The fit can enlarge (below 1:1) before the turn shrinks it again, so correct for both before limiting.
      if (w && h && width && height) {
        const z = Math.max(w / width, h / height) / rotationFit(rotate, box());
        setView({ fit: 'contain', zoom: Math.min(ZOOM_MAX, Math.max(1, z)) });
      }
    },
    'rotate-left': () => setView({ rotate: (state.view.rotate + 270) % 360 }),
    'rotate-right': () => setView({ rotate: (state.view.rotate + 90) % 360 }),
    flip: () => setView({ flipH: !state.view.flipH }),
    'flip-v': () => setView({ flipV: !state.view.flipV }),
    'fit-contain': () => setView({ fit: 'contain' }),
    'fit-cover': () => setView({ fit: 'cover' }),
  };
  root.addEventListener('click', (e) => {
    const preset = e.target.closest('[data-preset]');
    if (preset) {
      state.picture = normalizePicture(PICTURE_PRESETS[preset.dataset.preset].values);
      showPanel('improve');
      paint();
      return;
    }
    const b = e.target.closest('[data-tool]');
    if (b && actions[b.dataset.tool]) actions[b.dataset.tool]();
  });
  root.addEventListener('input', (e) => {
    const key = e.target.dataset?.picture;
    if (!key) return;
    state.picture = normalizePicture({ ...state.picture, [key]: Number(e.target.value) });
    paint();
  });
  // Handled here (and marked) so the popup around the stage does not also close on the same press.
  root.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isFullscreen()) { e.preventDefault(); e.stopPropagation(); setFullscreen(false); }
  });

  let drag = null;
  frame.addEventListener('pointerdown', (e) => {
    if (state.view.zoom <= 1 || e.target.closest('input, button')) return;
    drag = { x: e.clientX - state.view.panX, y: e.clientY - state.view.panY };
    frame.setPointerCapture?.(e.pointerId);
  });
  frame.addEventListener('pointermove', (e) => { if (drag) setView({ panX: e.clientX - drag.x, panY: e.clientY - drag.y }); });
  ['pointerup', 'pointercancel'].forEach((t) => frame.addEventListener(t, () => { drag = null; }));

  setUrl(url);
  paint();
  return {
    el: root,
    img,
    toolRow,
    setUrl,
    // Arrows shown only in full screen, where the popup's own are covered.
    addSteps(fn) {
      step = fn;
      for (const [tool, label, title] of [['prev', '‹', 'Previous picture'], ['next', '›', 'Next picture']]) {
        const b = button(tool, label, title);
        b.classList.add('ims-step', `ims-step-${tool}`);
        frame.appendChild(b);
      }
    },
    getUrl: () => state.url,
    reset,
    isFullscreen,
    enterFullscreen: () => setFullscreen(true),
    exitFullscreen: () => setFullscreen(false),
    destroy() { root.remove(); },
  };
}
