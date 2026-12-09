/** Adjust tab: properties of the selected layer (transform, blend, text, shape, gradient, shadow, border, masks). */
import { h, clear, sliderField, selectField, toggleField, colorField, textField, numberField, button, section } from './dom.js';
import { BLEND_MODES, GRADIENT_PRESETS } from './blend.js';
import { selectedLayer, indexOfLayer, clearCrop, normDeg } from './model.js';
import { anchorPosition } from './geometry.js';
import { TEXT_FONTS } from './textLayout.js';

const ANCHORS = ['top-left', 'top-center', 'top-right', 'center-left', 'center-center', 'center-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const ARROWS = ['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘'];

export function createAdjustPanel(editor, ui, ctx) {
  const el = h('div');
  let sig = '';
  let binds = [];
  let textRow = null;
  let curId = null;

  const bind = (row, get) => { binds.push([row, get]); return row; };
  const upd = (patch, key) => editor.updateLayer(curId, patch, key ? { key: `${key}:${curId}` } : {});
  const nest = (field, patch, key) => editor.updateLayer(curId, (l) => ({ [field]: { ...l[field], ...patch } }), key ? { key: `${key}:${curId}` } : {});

  function refreshValues(l) {
    binds.forEach(([row, get]) => { if (!row.contains(document.activeElement)) { try { row.set(get(l)); } catch { /* row gone */ } } });
  }

  function structure(l, st) {
    return [l.id, l.type, l.shape || '', l.gradient?.kind || '', l.gradient?.stops.length || 0, !!l.mask, indexOfLayer(st, l.id) > 0, !!l.crop, l.clip, l.locked].join('|');
  }

  function buildGroup(l) {
    el.append(
      section(`${l.name} · group`,
        bind(sliderField({ label: 'Group opacity', value: Math.round(l.opacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => upd({ opacity: v / 100 }, 'op') }), (x) => Math.round(x.opacity * 100)),
        bind(selectField({ label: 'Group blend mode', value: l.blend, options: [{ value: 'pass', label: 'Pass through (layers blend with what is below)' }, ...BLEND_MODES.map((b) => ({ value: b.id, label: b.label }))], onChange: (v) => upd({ blend: v }) }), (x) => x.blend),
        h('div', { class: 'pe-actions' },
          button(l.visible ? 'Hide group' : 'Show group', () => upd({ visible: !l.visible }), { cls: 'pe-sm' }),
          button(l.locked ? 'Unlock group' : 'Lock group', () => upd({ locked: !l.locked }), { cls: 'pe-sm' }),
          button('Ungroup', () => editor.ungroup(l.id), { cls: 'pe-sm' }),
          button('Duplicate group', () => editor.duplicateLayer(l.id), { cls: 'pe-sm' })),
        h('p', { class: 'pe-note' }, 'Move the group with the Move tool (drag any layer inside it) or the arrow keys. Opacity and blend apply to the group as one picture; Pass through at 100% keeps the layers blending with what is below.')),
    );
  }

  function build(l, st) {
    clear(el); binds = []; textRow = null; curId = l.id;
    const isImg = l.type === 'image';
    if (l.type === 'group') { buildGroup(l); return; }

    el.append(section(l.name === l.type ? l.name : `${l.name} · ${l.type}`,
      bind(sliderField({ label: 'Opacity', value: Math.round(l.opacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => upd({ opacity: v / 100 }, 'op') }), (x) => Math.round(x.opacity * 100)),
      bind(selectField({ label: 'Blend mode (double exposure: Screen / Lighten / Multiply)', value: l.blend, options: BLEND_MODES.map((b) => ({ value: b.id, label: b.label })), onChange: (v) => upd({ blend: v }) }), (x) => x.blend),
      h('div', { class: 'pe-actions' },
        button(l.visible ? 'Hide' : 'Show', () => upd({ visible: !l.visible }), { cls: 'pe-sm' }),
        button(l.locked ? 'Unlock' : 'Lock', () => upd({ locked: !l.locked }), { cls: 'pe-sm' })),
    ));

    // transform
    const lockAspect = { on: true };
    el.append(section('Transform',
      bind(sliderField({ label: 'Rotate / straighten', value: l.rotation, min: -180, max: 180, step: 0.1, unit: '°', onInput: (v) => upd({ rotation: v }, 'rot') }), (x) => x.rotation),
      h('div', { class: 'pe-actions' },
        button('⟲ 90°', () => upd({ rotation: normDeg(editor.state.layers.find((q) => q.id === curId).rotation - 90) }), { cls: 'pe-sm' }),
        button('⟳ 90°', () => upd({ rotation: normDeg(editor.state.layers.find((q) => q.id === curId).rotation + 90) }), { cls: 'pe-sm' }),
        button('Flip ↔', () => upd({ flipX: !editor.state.layers.find((q) => q.id === curId).flipX }), { cls: 'pe-sm' }),
        button('Flip ↕', () => upd({ flipY: !editor.state.layers.find((q) => q.id === curId).flipY }), { cls: 'pe-sm' }),
        button('Reset angle', () => upd({ rotation: 0 }), { cls: 'pe-sm' })),
      h('div', { class: 'pe-grid2' },
        bind(numberField({ label: 'Width px', value: Math.round(l.w), min: 1, max: 20000, onChange: (v) => {
          const c = editor.state.layers.find((q) => q.id === curId); if (!c || !(v > 0)) return;
          if (lockAspect.on && c.type !== 'text') upd({ w: v, h: (v * c.h) / c.w }); else if (c.type === 'text') upd({ fontSize: Math.max(6, (c.fontSize * v) / c.w) }); else upd({ w: v });
        } }), (x) => Math.round(x.w)),
        bind(numberField({ label: 'Height px', value: Math.round(l.h), min: 1, max: 20000, onChange: (v) => {
          const c = editor.state.layers.find((q) => q.id === curId); if (!c || !(v > 0) || c.type === 'text') return;
          if (lockAspect.on) upd({ h: v, w: (v * c.w) / c.h }); else upd({ h: v });
        } }), (x) => Math.round(x.h))),
      toggleField({ label: 'Keep proportions', value: true, onChange: (v) => { lockAspect.on = v; } }),
      h('div', { class: 'pe-lbl', style: { marginTop: '4px' } }, 'Place on canvas'),
      h('div', { style: { display: 'flex', gap: '10px', alignItems: 'center', marginTop: '4px' } },
        h('div', { class: 'pe-anchors' }, ANCHORS.map((a, i) => {
          const b = h('button', { type: 'button', title: a.replace('-', ' '), 'aria-label': `Place ${a}` }, ARROWS[i]);
          b.addEventListener('click', () => {
            const c = editor.state.layers.find((q) => q.id === curId); const cv = editor.state.canvas;
            upd(anchorPosition(c, a, cv.width, cv.height, Math.round(Math.min(cv.width, cv.height) * 0.03)));
          });
          return b;
        })),
        h('div', { class: 'pe-actions', style: { margin: 0 } },
          button('Fit canvas', () => { const c = editor.state.layers.find((q) => q.id === curId); const cv = editor.state.canvas; const f = Math.min(cv.width / c.w, cv.height / c.h); upd({ w: c.w * f, h: c.h * f, x: cv.width / 2, y: cv.height / 2 }); }, { cls: 'pe-sm' }),
          button('Fill canvas', () => { const c = editor.state.layers.find((q) => q.id === curId); const cv = editor.state.canvas; const f = Math.max(cv.width / c.w, cv.height / c.h); upd({ w: c.w * f, h: c.h * f, x: cv.width / 2, y: cv.height / 2 }); }, { cls: 'pe-sm' }))),
    ));

    // type specific
    if (l.type === 'text') {
      textRow = textField({ label: 'Text', value: l.text, multiline: true, onInput: (v) => upd({ text: v }, 'text') });
      el.append(section('Text',
        bind(textRow, (x) => x.text),
        h('div', { class: 'pe-grid2' },
          bind(selectField({ label: 'Font', value: l.font, options: TEXT_FONTS, onChange: (v) => upd({ font: v }) }), (x) => x.font),
          bind(selectField({ label: 'Align', value: l.align, options: ['left', 'center', 'right'], onChange: (v) => upd({ align: v }) }), (x) => x.align)),
        bind(sliderField({ label: 'Size', value: Math.round(l.fontSize), min: 8, max: 600, unit: 'px', onInput: (v) => upd({ fontSize: v }, 'fs') }), (x) => Math.round(x.fontSize)),
        bind(colorField({ label: 'Colour', value: l.color, onInput: (v) => upd({ color: v }, 'tc') }), (x) => x.color),
        h('div', { class: 'pe-grid2' },
          bind(toggleField({ label: 'Bold', value: l.bold, onChange: (v) => upd({ bold: v }) }), (x) => x.bold),
          bind(toggleField({ label: 'Italic', value: l.italic, onChange: (v) => upd({ italic: v }) }), (x) => x.italic)),
        bind(sliderField({ label: 'Outline', value: l.outlineWidth, min: 0, max: 40, unit: 'px', onInput: (v) => upd({ outlineWidth: v }, 'ow') }), (x) => x.outlineWidth),
        bind(colorField({ label: 'Outline colour', value: l.outlineColor, onInput: (v) => upd({ outlineColor: v }, 'oc') }), (x) => x.outlineColor),
        bind(sliderField({ label: 'Curve (− bowl · + arch)', value: l.curve, min: -100, max: 100, onInput: (v) => upd({ curve: v }, 'curve') }), (x) => x.curve),
        bind(sliderField({ label: 'Line spacing', value: l.lineHeight, min: 0.8, max: 2.5, step: 0.05, onInput: (v) => upd({ lineHeight: v }, 'lh') }), (x) => x.lineHeight),
        h('p', { class: 'pe-note' }, 'Use the Shadow section below for a text shadow.'),
      ));
    } else if (l.type === 'shape') {
      const linear = ['line', 'arrow', 'highlighter'].includes(l.shape);
      el.append(section('Shape',
        linear ? null : bind(toggleField({ label: 'Fill', value: l.fillEnabled, onChange: (v) => upd({ fillEnabled: v }) }), (x) => x.fillEnabled),
        linear ? null : bind(colorField({ label: 'Fill colour', value: l.fill, onInput: (v) => upd({ fill: v }, 'fill') }), (x) => x.fill),
        linear ? null : bind(toggleField({ label: 'Outline', value: l.strokeEnabled, onChange: (v) => upd({ strokeEnabled: v }) }), (x) => x.strokeEnabled),
        bind(colorField({ label: linear ? 'Colour' : 'Outline colour', value: l.stroke, onInput: (v) => upd({ stroke: v }, 'stroke') }), (x) => x.stroke),
        bind(sliderField({ label: linear ? 'Thickness' : 'Outline width', value: l.strokeWidth, min: 1, max: 120, unit: 'px', onInput: (v) => upd({ strokeWidth: v }, 'sw') }), (x) => x.strokeWidth),
        l.shape === 'rounded' ? bind(sliderField({ label: 'Corner radius', value: l.radius, min: 0, max: 300, unit: 'px', onInput: (v) => upd({ radius: v }, 'rad') }), (x) => x.radius) : null,
      ));
    } else if (l.type === 'gradient') {
      buildGradient(l);
    } else if (isImg) {
      el.append(section('Picture',
        bind(sliderField({ label: 'Rounded corners', value: l.radius || 0, min: 0, max: Math.round(Math.min(l.w, l.h) / 2), unit: 'px', onInput: (v) => upd({ radius: v }, 'rad') }), (x) => x.radius || 0),
        l.crop ? button('Remove crop (show whole picture)', () => editor.commit?.(clearCrop(editor.state, curId)), { cls: 'pe-sm' }) : null,
        h('p', { class: 'pe-note' }, 'Colour, filters and effects are in the Effects tab and never change the original.'),
      ));
    }

    // shadow & border
    el.append(section('Drop shadow',
      bind(toggleField({ label: 'Enable shadow', value: l.shadow.enabled, onChange: (v) => nest('shadow', { enabled: v }) }), (x) => x.shadow.enabled),
      bind(colorField({ label: 'Colour', value: l.shadow.color, onInput: (v) => nest('shadow', { color: v }, 'shc') }), (x) => x.shadow.color),
      bind(sliderField({ label: 'Blur', value: l.shadow.blur, min: 0, max: 120, onInput: (v) => nest('shadow', { blur: v, enabled: true }, 'shb') }), (x) => x.shadow.blur),
      h('div', { class: 'pe-grid2' },
        bind(sliderField({ label: 'Offset X', value: l.shadow.offsetX, min: -100, max: 100, onInput: (v) => nest('shadow', { offsetX: v, enabled: true }, 'shx') }), (x) => x.shadow.offsetX),
        bind(sliderField({ label: 'Offset Y', value: l.shadow.offsetY, min: -100, max: 100, onInput: (v) => nest('shadow', { offsetY: v, enabled: true }, 'shy') }), (x) => x.shadow.offsetY)),
      bind(sliderField({ label: 'Strength', value: Math.round(l.shadow.opacity * 100), min: 0, max: 100, unit: '%', onInput: (v) => nest('shadow', { opacity: v / 100, enabled: true }, 'sho') }), (x) => Math.round(x.shadow.opacity * 100)),
    ));
    if (l.type !== 'shape') {
      el.append(section('Border',
        bind(toggleField({ label: 'Enable border', value: l.border.enabled, onChange: (v) => nest('border', { enabled: v }) }), (x) => x.border.enabled),
        bind(colorField({ label: 'Colour', value: l.border.color, onInput: (v) => nest('border', { color: v, enabled: true }, 'bc') }), (x) => x.border.color),
        bind(sliderField({ label: 'Width', value: l.border.width, min: 1, max: 100, unit: 'px', onInput: (v) => nest('border', { width: v, enabled: true }, 'bw') }), (x) => x.border.width),
      ));
    }

    // masks & clipping
    const hasMask = !!l.mask;
    el.append(section('Mask & clipping',
      hasMask ? h('div', null,
        bind(toggleField({ label: 'Mask enabled', value: l.mask.enabled !== false, onChange: (v) => nest('mask', { enabled: v }) }), (x) => x.mask?.enabled !== false),
        h('div', { class: 'pe-actions' },
          button('Paint mask', () => { ui.mask.mode = 'reveal'; ui.setTool('mask'); }, { cls: 'pe-sm' }),
          button('Hide with brush', () => { ui.mask.mode = 'hide'; ui.setTool('mask'); }, { cls: 'pe-sm' }),
          button('Invert', () => editor.invertMask(curId), { cls: 'pe-sm' }),
          button('Delete mask', () => editor.removeMask(curId), { cls: 'pe-sm pe-danger' })))
        : h('div', { class: 'pe-actions' },
          button('Add mask (show all)', () => editor.addMask(curId), { cls: 'pe-sm' }),
          button('Add mask (hide all)', () => { editor.addMask(curId, { hidden: true }); ui.mask.mode = 'reveal'; ui.setTool('mask'); }, { cls: 'pe-sm' })),
      h('p', { class: 'pe-note' }, 'Masks follow the layer. Brush on the mask with the Mask tool (M), or use the Eraser on any layer.'),
      bind(toggleField({ label: 'Clip to layer below (clipping mask)', value: l.clip, onChange: (v) => { if (indexOfLayer(editor.state, curId) < 1) { editor.toast('There is no layer below to clip to.'); refreshValues(selectedLayer(editor.state)); return; } upd({ clip: v }); } }), (x) => x.clip),
    ));
  }

  function buildGradient(l) {
    const g = l.gradient;
    const setG = (patch, key) => upd({ gradient: { ...editor.state.layers.find((q) => q.id === curId).gradient, ...patch } }, key);
    const stopsBox = h('div', { class: 'pe-stops' });
    const bar = h('div', { class: 'pe-bar' });
    const paintBar = (gr) => { bar.style.background = `linear-gradient(90deg,${gr.stops.map((s) => `${s.color} ${Math.round(s.offset * 100)}%`).join(',')})`; };
    paintBar(g);
    const setStop = (i, patch, key) => {
      const cur = editor.state.layers.find((q) => q.id === curId).gradient;
      setG({ stops: cur.stops.map((s, j) => (j === i ? { ...s, ...patch } : s)) }, key);
    };
    g.stops.forEach((s, i) => {
      const color = h('input', { type: 'color', value: s.color });
      const off = h('input', { type: 'range', min: 0, max: 100, value: Math.round(s.offset * 100), title: 'Position' });
      const alpha = h('input', { class: 'pe-input', type: 'number', min: 0, max: 100, value: Math.round(s.alpha * 100), title: 'Opacity %' });
      const del = h('button', { type: 'button', class: 'pe-mini', title: 'Remove stop', 'aria-label': 'Remove stop' }, '✕');
      color.addEventListener('input', () => setStop(i, { color: color.value }, `gc${i}`));
      off.addEventListener('input', () => setStop(i, { offset: Number(off.value) / 100 }, `go${i}`));
      alpha.addEventListener('change', () => setStop(i, { alpha: Math.min(1, Math.max(0, Number(alpha.value) / 100)) }));
      del.addEventListener('click', () => { const cur = editor.state.layers.find((q) => q.id === curId).gradient; if (cur.stops.length <= 2) { editor.toast('A gradient needs at least 2 colour stops.'); return; } setG({ stops: cur.stops.filter((_, j) => j !== i) }); });
      stopsBox.append(h('div', { class: 'pe-stop' }, color, off, alpha, del));
    });
    el.append(section('Gradient',
      bar,
      bind(selectField({ label: 'Type', value: g.kind, options: [{ value: 'linear', label: 'Linear' }, { value: 'radial', label: 'Radial' }], onChange: (v) => setG({ kind: v }) }), (x) => x.gradient.kind),
      g.kind === 'linear' ? bind(sliderField({ label: 'Angle', value: g.angle, min: 0, max: 360, unit: '°', onInput: (v) => setG({ angle: v }, 'ga') }), (x) => x.gradient.angle) : bind(sliderField({ label: 'Radius', value: Math.round((g.radius ?? 1) * 100), min: 10, max: 200, unit: '%', onInput: (v) => setG({ radius: v / 100 }, 'gr') }), (x) => Math.round((x.gradient.radius ?? 1) * 100)),
      h('div', { class: 'pe-lbl' }, h('span', null, 'Colour stops'), h('span', null, 'colour · position · opacity %')),
      stopsBox,
      h('div', { class: 'pe-actions', style: { marginTop: '8px' } },
        button('+ Add stop', () => {
          const cur = editor.state.layers.find((q) => q.id === curId).gradient;
          const stops = [...cur.stops, { offset: 0.5, color: '#ffffff', alpha: 1 }].sort((a, b) => a.offset - b.offset);
          setG({ stops });
        }, { cls: 'pe-sm' }),
        ...GRADIENT_PRESETS.map((p) => button(p.name, () => setG({ kind: p.kind, angle: p.angle ?? 90, radius: p.radius ?? 1, stops: p.stops.map((s) => ({ ...s })) }), { cls: 'pe-sm' }))),
      h('p', { class: 'pe-note' }, 'Tip: set the blend mode to Overlay/Soft light, or lower the opacity, for a gradient overlay.'),
    ));
  }

  function refresh() {
    const st = editor.state; const l = selectedLayer(st);
    if (!l) {
      if (sig !== 'none') { sig = 'none'; clear(el); curId = null; el.append(h('p', { class: 'pe-note' }, 'Select a layer (click it on the picture or in the Layers tab) to adjust it.')); }
      return;
    }
    const s = structure(l, st);
    if (s !== sig) { sig = s; build(l, st); return; }
    refreshValues(l);
  }
  ui.on((t) => { if (t === 'edit-text') { ctx.switchTab('adjust'); setTimeout(() => { refresh(); const i = textRow?.input; if (i) { i.focus(); i.select(); } }, 30); } });
  return { el, refresh };
}
