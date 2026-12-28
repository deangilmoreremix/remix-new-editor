'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampLayer, hitTest, resizeLayer, rotationFromPointer, updateLayer, type DesignProject, type Handle, type Layer } from './model';
import { boundsOf, expandToGroups, layersInRect, moveMany, rotateMany, scaleMany, type Box } from './groupOps';
import { renderProject, type RenderAssets } from './render';
import { SNAP_SCREEN_PX, snapMove, type Guide } from './snapGuides';
import { useTemplateFonts } from './personalized/useTemplateFonts';

const HANDLES: { handle: Handle; x: number; y: number; cursor: string }[] = [
  { handle: 'nw', x: 0, y: 0, cursor: 'nwse-resize' },
  { handle: 'n', x: 50, y: 0, cursor: 'ns-resize' },
  { handle: 'ne', x: 100, y: 0, cursor: 'nesw-resize' },
  { handle: 'e', x: 100, y: 50, cursor: 'ew-resize' },
  { handle: 'se', x: 100, y: 100, cursor: 'nwse-resize' },
  { handle: 's', x: 50, y: 100, cursor: 'ns-resize' },
  { handle: 'sw', x: 0, y: 100, cursor: 'nesw-resize' },
  { handle: 'w', x: 0, y: 50, cursor: 'ew-resize' },
];

type Gesture = { started: boolean; start: { x: number; y: number }; orig: Layer } & ({ mode: 'move' } | { mode: 'resize'; handle: Handle } | { mode: 'rotate' });

export interface DesignerStageProps {
  project: DesignProject;
  assets: RenderAssets;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Called before the first change of a gesture so the caller can record an undo step. */
  onGestureStart: (key?: string) => void;
  onChange: (project: DesignProject) => void;
  onDelete: (id: string) => void;
  onUndo: () => void;
  /** Ctrl/Cmd+C and Ctrl/Cmd+V on the canvas; leave out to turn the shortcuts off. */
  onCopy?: (id: string) => void;
  onPaste?: () => void;
  /** Canvas size as a multiple of the fitted size (1 = fit). Above 1 the canvas scrolls inside its box. */
  zoom?: number;
  /** Ctrl/Cmd + wheel (or a pinch) zooms about the pointer and reports the new zoom here. */
  onZoomChange?: (zoom: number) => void;
  /** Layers selected together (ticked, dragged round, or a whole group). Two or more act as one: they move, scale and turn together. */
  multiIds?: string[];
  onMulti?: (ids: string[]) => void;
  onDeleteMany?: (ids: string[]) => void;
  /** The hand tool: a drag moves the view instead of selecting. Holding Space or the middle button does the same. */
  handTool?: boolean;
  onRedo: () => void;
  /** Pull a dragged layer or group onto the canvas edges and centre and onto other layers' edges and centres (Alt held turns it off for one drag). */
  snap?: boolean;
  /** Keyboard commands the stage cannot carry out itself (Ctrl/Cmd+G group, +Shift+G ungroup, +D duplicate, +A select all, +0 fit, +plus and +minus zoom). */
  onCommand?: (command: StageCommand) => void;
}

export type StageCommand = 'group' | 'ungroup' | 'duplicate' | 'selectAll' | 'fit' | 'zoomIn' | 'zoomOut';

/** The editing canvas: draws the project and turns pointer / keyboard input into layer changes. */
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export default function DesignerStage({ project, assets, selectedId, onSelect, onGestureStart, onChange, onDelete, onUndo, onRedo, onCopy, onPaste, zoom = 1, onZoomChange, multiIds = [], onMulti, onDeleteMany, handTool = false, snap = true, onCommand }: DesignerStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);
  const pan = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const multiGesture = useRef<{ mode: 'move' | 'resize' | 'rotate' | 'marquee'; started: boolean; start: { x: number; y: number }; project: DesignProject; ids: string[]; box: Box | null; handle?: Handle; base: string[]; add: boolean; toggle: boolean; angle0?: number } | null>(null);
  const zoomAnchor = useRef<{ fx: number; fy: number; cx: number; cy: number } | null>(null);
  // Alignment guides shown while a drag is pulled onto a line. They are drawn as an overlay (never on the canvas), so no export can contain them.
  const [guides, setGuides] = useState<Guide[]>([]);
  // Touch: one finger edits like a mouse; two fingers zoom and move the view and cancel whatever one finger had started.
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d0: number; zoom0: number; fx: number; fy: number } | null>(null);
  const zoomNow = useRef(zoom);
  useLayoutEffect(() => { zoomNow.current = zoom; }, [zoom]);
  const snapThreshold = () => {
    const r = wrapRef.current?.getBoundingClientRect();
    const w = projectRef.current.width;
    return (SNAP_SCREEN_PX * w) / (r?.width || w);
  };
  // Pointer handlers read the latest project without being re-created on every drag step.
  const projectRef = useRef(project);
  useLayoutEffect(() => { projectRef.current = project; }, [project]);

  const fonts = useTemplateFonts();
  useEffect(() => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) renderProject(ctx, project, assets, { guides: true, selectedId });
  }, [project, assets, selectedId, fonts]);

  const toCanvas = useCallback((e: { clientX: number; clientY: number }) => {
    const rect = wrapRef.current!.getBoundingClientRect();
    const p = projectRef.current;
    return { x: ((e.clientX - rect.left) * p.width) / (rect.width || p.width), y: ((e.clientY - rect.top) * p.height) / (rect.height || p.height) };
  }, []);

  const selected = selectedId ? project.layers.find((l) => l.id === selectedId) ?? null : null;
  const editable = !!selected && !selected.locked && !selected.hidden;
  const live = multiIds.filter((id) => project.layers.some((l) => l.id === id));
  const isMulti = live.length >= 2;
  const multiLayers = isMulti ? project.layers.filter((l) => live.includes(l.id)) : [];
  const multiBox = isMulti ? boundsOf(multiLayers.filter((l) => !l.hidden)) : null;
  const multiEditable = isMulti && multiLayers.some((l) => !l.locked && !l.hidden);
  /** Only unlocked, visible members change; locked ones stay where they are. */
  const movable = (ids: string[], p: DesignProject) => ids.filter((id) => { const l = p.layers.find((x) => x.id === id); return !!l && !l.locked && !l.hidden; });
  const panView = pan; // the view is moved by scrolling its box

  /** Two fingers down: drop whatever one finger had started and remember how far apart they are and which part of the canvas sits between them. */
  const beginPinch = () => {
    const pts = [...touches.current.values()];
    const wrap = wrapRef.current;
    if (pts.length < 2 || !wrap) return;
    gesture.current = null; multiGesture.current = null; panView.current = null;
    setMarquee(null); setGuides([]); setPanning(false);
    const r = wrap.getBoundingClientRect();
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    pinch.current = { d0: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1, zoom0: zoomNow.current, fx: (mid.x - r.left) / (r.width || 1), fy: (mid.y - r.top) / (r.height || 1) };
  };
  /** Two fingers moving: the spread sets the zoom, and the point between them keeps the same part of the canvas under it (so it pans too). */
  const movePinch = () => {
    const pts = [...touches.current.values()];
    const box = scrollRef.current, wrap = wrapRef.current, pz = pinch.current;
    if (pts.length < 2 || !box || !wrap || !pz) return;
    const vr = box.getBoundingClientRect();
    const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
    const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
    const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(pz.zoom0 * (d / pz.d0) * 100) / 100));
    const anchor = { fx: pz.fx, fy: pz.fy, cx: mid.x - vr.left, cy: mid.y - vr.top };
    if (next !== zoomNow.current && onZoomChange) { zoomAnchor.current = anchor; onZoomChange(next); }
    else { box.scrollLeft = anchor.fx * wrap.offsetWidth - anchor.cx; box.scrollTop = anchor.fy * wrap.offsetHeight - anchor.cy; }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size === 2) { beginPinch(); return; }
      if (touches.current.size > 2) return;
    }
    const isMiddle = e.button === 1;
    if (e.button !== undefined && e.button > 0 && !isMiddle) return;
    wrapRef.current?.focus();
    // Moving the view: hand tool, Space held, or the middle button. A drag scrolls the box the canvas sits in.
    if (handTool || spaceDown || isMiddle) {
      const box = scrollRef.current;
      if (box) { e.preventDefault(); panView.current = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop }; setPanning(true); try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ } }
      return;
    }
    const pt = toCanvas(e);
    const target = e.target as HTMLElement;
    const handleEl = target.closest?.('[data-handle]') as HTMLElement | null;
    const p = projectRef.current;
    const additive = e.shiftKey, toggling = e.ctrlKey || e.metaKey;
    // Handles of a multi-selection sit on the box around all of it.
    if (handleEl && isMulti && multiEditable && multiBox) {
      const ids = movable(live, p);
      multiGesture.current = { mode: handleEl.dataset.handle === 'rotate' ? 'rotate' : 'resize', handle: handleEl.dataset.handle as Handle, started: false, start: pt, project: p, ids, box: multiBox, base: live, add: false, toggle: false,
        angle0: Math.atan2(pt.y - (multiBox.y + multiBox.h / 2), pt.x - (multiBox.x + multiBox.w / 2)) };
      try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
      return;
    }
    if (handleEl && selected && editable && !isMulti) {
      gesture.current = handleEl.dataset.handle === 'rotate'
        ? { mode: 'rotate', started: false, start: pt, orig: selected }
        : { mode: 'resize', handle: handleEl.dataset.handle as Handle, started: false, start: pt, orig: selected };
      try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
      return;
    }
    const hit = hitTest(p, pt.x, pt.y);
    if (hit && onMulti) {
      const members = expandToGroups(p, [hit.id]);
      if (additive || toggling) {
        // Shift adds, Ctrl or Cmd toggles; no drag starts, so the click only changes what is selected.
        const cur = isMulti ? live : (selectedId ? expandToGroups(p, [selectedId]) : []);
        const inSet = members.every((id) => cur.includes(id));
        const next = toggling && inSet ? cur.filter((id) => !members.includes(id)) : Array.from(new Set([...cur, ...members]));
        onMulti(next.length >= 2 ? next : []);
        onSelect(next.length ? next[next.length - 1] : null);
        gesture.current = null; multiGesture.current = null;
        return;
      }
      if (isMulti && live.includes(hit.id)) {
        multiGesture.current = { mode: 'move', started: false, start: pt, project: p, ids: movable(live, p), box: multiBox, base: live, add: false, toggle: false };
        try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
        return;
      }
      if (members.length >= 2) {
        onMulti(members); onSelect(hit.id);
        multiGesture.current = { mode: 'move', started: false, start: pt, project: p, ids: movable(members, p), box: boundsOf(p.layers.filter((l) => members.includes(l.id))), base: members, add: false, toggle: false };
        try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
        return;
      }
      onMulti([]);
    }
    if (!hit) {
      // Empty canvas: a click clears the selection, a drag draws a box that selects what it touches.
      if (!onMulti) { onSelect(null); gesture.current = null; return; }
      multiGesture.current = { mode: 'marquee', started: false, start: pt, project: p, ids: [], box: null, base: isMulti ? live : (selectedId ? [selectedId] : []), add: additive, toggle: toggling };
      try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* synthetic */ }
      return;
    }
    onSelect(hit.id);
    gesture.current = { mode: 'move', started: false, start: pt, orig: hit };
    try { wrapRef.current?.setPointerCapture?.(e.pointerId); } catch { /* not capturable (synthetic event) */ }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current) { movePinch(); return; }
    }
    if (panView.current) {
      const box = scrollRef.current;
      if (box) { box.scrollLeft = panView.current.left - (e.clientX - panView.current.x); box.scrollTop = panView.current.top - (e.clientY - panView.current.y); }
      return;
    }
    const mg = multiGesture.current;
    if (mg) {
      const pt = toCanvas(e);
      const dx = pt.x - mg.start.x, dy = pt.y - mg.start.y;
      if (!mg.started) {
        // A pixel or two of wobble is a click, not a drag.
        if (Math.abs(dx) < 3 && Math.abs(dy) < 3) return;
        mg.started = true;
        if (mg.mode !== 'marquee') onGestureStart();
      }
      if (mg.mode === 'marquee') { setMarquee({ x: Math.min(mg.start.x, pt.x), y: Math.min(mg.start.y, pt.y), w: Math.abs(dx), h: Math.abs(dy) }); return; }
      if (!mg.ids.length) return;
      if (mg.mode === 'move') {
        let moved = moveMany(mg.project, mg.ids, dx, dy);
        const ids = mg.ids;
        if (snap && !e.altKey) {
          const b = boundsOf(moved.layers.filter((l) => ids.includes(l.id) && !l.hidden));
          const sn = b ? snapMove(mg.project, ids, b, snapThreshold()) : null;
          if (sn && (sn.dx || sn.dy)) moved = moveMany(mg.project, ids, dx + sn.dx, dy + sn.dy);
          setGuides(sn ? sn.guides : []);
        } else setGuides([]);
        onChange(moved);
      }
      else if (mg.mode === 'rotate' && mg.box) {
        const a = Math.atan2(pt.y - (mg.box.y + mg.box.h / 2), pt.x - (mg.box.x + mg.box.w / 2));
        let deg = ((a - (mg.angle0 ?? 0)) * 180) / Math.PI;
        if (e.shiftKey) deg = Math.round(deg / 15) * 15;
        onChange(rotateMany(mg.project, mg.ids, deg));
      } else if (mg.mode === 'resize' && mg.box && mg.handle) {
        // Proportional: one factor for the whole set, measured from the opposite edge or corner.
        const h = mg.handle, west = h.includes('w'), east = h.includes('e'), north = h.includes('n'), south = h.includes('s');
        const fx = east ? (mg.box.w + dx) / mg.box.w : west ? (mg.box.w - dx) / mg.box.w : null;
        const fy = south ? (mg.box.h + dy) / mg.box.h : north ? (mg.box.h - dy) / mg.box.h : null;
        const f = fx != null && fy != null ? (Math.abs(fx - 1) >= Math.abs(fy - 1) ? fx : fy) : (fx ?? fy ?? 1);
        const anchor = { x: east ? mg.box.x : west ? mg.box.x + mg.box.w : mg.box.x + mg.box.w / 2, y: south ? mg.box.y : north ? mg.box.y + mg.box.h : mg.box.y + mg.box.h / 2 };
        onChange(scaleMany(mg.project, mg.ids, anchor, f));
      }
      return;
    }
    const g = gesture.current;
    if (!g) return;
    const p = projectRef.current;
    const pt = toCanvas(e);
    const dx = pt.x - g.start.x;
    const dy = pt.y - g.start.y;
    if (!g.started) {
      if (g.mode === 'move' && Math.abs(dx) < 1 && Math.abs(dy) < 1) return; // a click, not a drag
      g.started = true;
      onGestureStart(); // one undo step per gesture, recorded when it really changes something
    }
    let next: Layer;
    if (g.mode === 'move') {
      next = clampLayer(p, { ...g.orig, x: g.orig.x + dx, y: g.orig.y + dy } as Layer);
      const b = snap && !e.altKey ? boundsOf([next]) : null;
      const sn = b ? snapMove(p, [g.orig.id], b, snapThreshold()) : null;
      if (sn && (sn.dx || sn.dy)) next = clampLayer(p, { ...next, x: next.x + sn.dx, y: next.y + sn.dy } as Layer);
      setGuides(sn ? sn.guides : []);
    }
    else if (g.mode === 'resize') next = resizeLayer(g.orig, g.handle, dx, dy, { keepAspect: g.orig.kind === 'image' || e.shiftKey });
    else next = { ...g.orig, rotation: rotationFromPointer(g.orig, pt.x, pt.y, e.shiftKey ? 15 : 0) } as Layer;
    onChange(updateLayer(p, g.orig.id, { x: next.x, y: next.y, w: next.w, h: next.h, rotation: next.rotation }));
  };

  const endGesture = (e: React.PointerEvent<HTMLDivElement>) => {
    setGuides([]);
    if (e.pointerType === 'touch') {
      touches.current.delete(e.pointerId);
      if (pinch.current) { if (touches.current.size < 2) pinch.current = null; try { wrapRef.current?.releasePointerCapture?.(e.pointerId); } catch { /* not captured */ } return; }
    }
    const mg = multiGesture.current;
    multiGesture.current = null;
    if (panView.current) { panView.current = null; setPanning(false); }
    if (mg && mg.mode === 'marquee') {
      const box = marquee;
      setMarquee(null);
      if (!mg.started || !box) {
        // A plain click on empty canvas: select nothing (Shift keeps what was selected).
        if (!mg.add && !mg.toggle) { onSelect(null); onMulti?.([]); }
      } else {
        const found = expandToGroups(mg.project, layersInRect(mg.project, box));
        const base = mg.add || mg.toggle ? mg.base : [];
        const next = mg.toggle ? [...base.filter((id) => !found.includes(id)), ...found.filter((id) => !base.includes(id))] : Array.from(new Set([...base, ...found]));
        onMulti?.(next.length >= 2 ? next : []);
        onSelect(next.length ? next[next.length - 1] : null);
      }
    }
    gesture.current = null;
    try { wrapRef.current?.releasePointerCapture?.(e.pointerId); } catch { /* not captured */ }
  };

  const onKeyUp = (e: React.KeyboardEvent<HTMLDivElement>) => { if (e.key === ' ') setSpaceDown(false); };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === ' ') { e.preventDefault(); setSpaceDown(true); return; }
    if (e.key === 'Escape' && (isMulti || selectedId)) { e.preventDefault(); onMulti?.([]); onSelect(null); return; }
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      const cmd: StageCommand | null = !onCommand ? null
        : k === 'g' ? (e.shiftKey ? 'ungroup' : 'group') : k === 'd' ? 'duplicate' : k === 'a' ? 'selectAll' : k === '0' ? 'fit'
        : k === '=' || k === '+' ? 'zoomIn' : k === '-' || k === '_' ? 'zoomOut' : null;
      if (cmd) { e.preventDefault(); onCommand?.(cmd); return; }
      if (k === 'y') { e.preventDefault(); onRedo(); return; }
    }
    if (isMulti) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); const ids = movable(live, project); if (ids.length) onDeleteMany?.(ids); return; }
      const st = e.shiftKey ? 10 : 1;
      const d = e.key === 'ArrowLeft' ? [-st, 0] : e.key === 'ArrowRight' ? [st, 0] : e.key === 'ArrowUp' ? [0, -st] : e.key === 'ArrowDown' ? [0, st] : null;
      if (d && !((e.ctrlKey || e.metaKey))) { e.preventDefault(); const ids = movable(live, project); if (ids.length) { onGestureStart('nudge'); onChange(moveMany(project, ids, d[0], d[1])); } return; }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) onRedo(); else onUndo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v' && onPaste) {
      e.preventDefault();
      onPaste();
      return;
    }
    if (!selected) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && onCopy) {
      e.preventDefault();
      onCopy(selected.id);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (!selected.locked) onDelete(selected.id);
      return;
    }
    const step = e.shiftKey ? 10 : 1;
    const delta = e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step] : e.key === 'ArrowDown' ? [0, step] : null;
    if (!delta) return;
    e.preventDefault();
    if (selected.locked || selected.hidden) return;
    onGestureStart('nudge');
    const moved = clampLayer(project, { ...selected, x: selected.x + delta[0], y: selected.y + delta[1] } as Layer);
    onChange(updateLayer(project, selected.id, { x: moved.x, y: moved.y }));
  };

  // Ctrl/Cmd + wheel (and a trackpad pinch, which arrives as the same) zooms about the pointer. Plain wheel scrolls the box.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || !onZoomChange) return undefined;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const wrap = wrapRef.current; if (!wrap) return;
      const r = wrap.getBoundingClientRect(), vr = box.getBoundingClientRect();
      const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * Math.exp(-e.deltaY * 0.0025) * 100) / 100));
      if (next === zoom) return;
      zoomAnchor.current = { fx: (e.clientX - r.left) / (r.width || 1), fy: (e.clientY - r.top) / (r.height || 1), cx: e.clientX - vr.left, cy: e.clientY - vr.top };
      onZoomChange(next);
    };
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => box.removeEventListener('wheel', onWheel);
  }, [zoom, onZoomChange]);
  useLayoutEffect(() => {
    const a = zoomAnchor.current, box = scrollRef.current, wrap = wrapRef.current;
    if (!a || !box || !wrap) return;
    zoomAnchor.current = null;
    box.scrollLeft = a.fx * wrap.offsetWidth - a.cx;
    box.scrollTop = a.fy * wrap.offsetHeight - a.cy;
  }, [zoom]);
  useEffect(() => { if (zoom <= 1 && scrollRef.current) { scrollRef.current.scrollLeft = 0; scrollRef.current.scrollTop = 0; } }, [zoom]);

  const pct = (v: number, total: number) => `${(v / total) * 100}%`;
  const cursor = panning ? 'grabbing' : handTool || spaceDown ? 'grab' : undefined;

  return (
    <div ref={scrollRef} className={zoom > 1 ? 'overflow-auto rounded-lg' : 'flex justify-center'} style={zoom > 1 ? { maxHeight: '70vh' } : undefined} data-testid="designer-stage-scroll">
      <div
        ref={wrapRef}
        data-testid="designer-stage"
        role="application"
        tabIndex={0}
        aria-label="Thumbnail canvas. Drag layers to move them. Arrow keys nudge the selected layer, Delete removes it."
        className="relative select-none rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#d9ff00]"
        style={{ width: zoom > 1 ? `${Math.round(zoom * 100)}%` : `min(100%, calc(62vh * ${project.width / project.height}))`, aspectRatio: `${project.width} / ${project.height}`, touchAction: 'none', background: '#000', cursor: cursor ?? 'default' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
      >
        <canvas ref={canvasRef} data-testid="designer-canvas" width={project.width} height={project.height} className="block h-full w-full rounded-lg" />
        {isMulti && multiLayers.filter((l) => !l.hidden).map((l) => (
          <div key={l.id} aria-hidden data-testid="multi-outline" className="pointer-events-none absolute"
            style={{ left: pct(l.x, project.width), top: pct(l.y, project.height), width: pct(l.w, project.width), height: pct(l.h, project.height), transform: `rotate(${l.rotation}deg)`, transformOrigin: 'center', border: `1px dashed ${l.locked ? 'rgba(255,255,255,0.5)' : '#d9ff00'}` }} />
        ))}
        {isMulti && multiBox && multiEditable && (
          <div data-testid="multi-handles" className="pointer-events-none absolute" style={{ left: pct(multiBox.x, project.width), top: pct(multiBox.y, project.height), width: pct(multiBox.w, project.width), height: pct(multiBox.h, project.height), border: '1px solid #d9ff00' }}>
            <span aria-hidden className="absolute left-1/2 top-0 w-px -translate-x-1/2 bg-[#d9ff00]" style={{ height: 22, top: -22 }} />
            <button type="button" tabIndex={-1} data-handle="rotate" aria-label="Turn the selected layers together" className="pointer-events-auto absolute left-1/2 h-[18px] w-[18px] -translate-x-1/2 rounded-full border-2 border-[#d9ff00] bg-white" style={{ top: -32, cursor: 'grab', touchAction: 'none' }} />
            {HANDLES.map((h) => (
              <button key={h.handle} type="button" tabIndex={-1} data-handle={h.handle} aria-label={`Scale the selected layers together ${h.handle}`} className="pointer-events-auto absolute h-[16px] w-[16px] -translate-x-1/2 -translate-y-1/2 rounded-[4px] border-2 border-[#d9ff00] bg-white" style={{ left: `${h.x}%`, top: `${h.y}%`, cursor: h.cursor, touchAction: 'none' }} />
            ))}
          </div>
        )}
        {guides.map((g) => (
          <div key={`${g.axis}-${g.at}`} aria-hidden data-testid="snap-guide" data-axis={g.axis} className="pointer-events-none absolute"
            style={g.axis === 'x'
              ? { left: pct(g.at, project.width), top: pct(g.from, project.height), height: pct(g.to - g.from, project.height), width: 0, borderLeft: '1px solid #ff4fd8' }
              : { top: pct(g.at, project.height), left: pct(g.from, project.width), width: pct(g.to - g.from, project.width), height: 0, borderTop: '1px solid #ff4fd8' }} />
        ))}
        {marquee && <div aria-hidden data-testid="marquee" className="pointer-events-none absolute" style={{ left: pct(marquee.x, project.width), top: pct(marquee.y, project.height), width: pct(marquee.w, project.width), height: pct(marquee.h, project.height), border: '1px solid #d9ff00', background: 'rgba(217,255,0,0.12)' }} />}
        {selected && editable && !isMulti && (
          <div
            data-testid="designer-handles"
            className="pointer-events-none absolute"
            style={{
              left: `${(selected.x / project.width) * 100}%`,
              top: `${(selected.y / project.height) * 100}%`,
              width: `${(selected.w / project.width) * 100}%`,
              height: `${(selected.h / project.height) * 100}%`,
              transform: `rotate(${selected.rotation}deg)`,
              transformOrigin: 'center',
            }}
          >
            <span aria-hidden className="absolute left-1/2 top-0 w-px -translate-x-1/2 bg-[#d9ff00]" style={{ height: 22, top: -22 }} />
            <button type="button" tabIndex={-1} data-handle="rotate" aria-label="Rotate layer" className="pointer-events-auto absolute left-1/2 h-[18px] w-[18px] -translate-x-1/2 rounded-full border-2 border-[#d9ff00] bg-black" style={{ top: -30, cursor: 'grab', touchAction: 'none' }} />
            {HANDLES.map((h) => (
              <button
                key={h.handle}
                type="button"
                tabIndex={-1}
                data-handle={h.handle}
                aria-label={`Resize ${h.handle}`}
                className="pointer-events-auto absolute h-[16px] w-[16px] -translate-x-1/2 -translate-y-1/2 rounded-[4px] border-2 border-[#d9ff00] bg-white"
                style={{ left: `${h.x}%`, top: `${h.y}%`, cursor: h.cursor, touchAction: 'none' }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
