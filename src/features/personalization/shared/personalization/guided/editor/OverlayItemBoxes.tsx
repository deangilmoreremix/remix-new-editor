'use client'

import { VideoPoster } from './VideoPoster'
import { Fragment, useEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, EyeOff, Lock, Trash2, Unlock } from 'lucide-react'
import { C } from '../tokens'
import { ShapesLayer } from '../../preview/ShapesLayer'
import { keyframeStateFor, keyframeTransformParts } from '../../preview/keyframes'
import { rotateCss } from '../../preview/rotation'
import { moveOverlayItemBy, itemHandles, resizeOverlayItem, type ItemPatch, type OverlayItem } from '../../preview/overlayItems'
import type { ShapeLayer } from '../../preview/shapes'
import { HANDLES, cursorForHandle, rotationFromPointer, type HandleId } from './transform'
import { snapMove, snapTargets, type SnapBox } from './snap'
import { SAFE_AREA_MARGIN, nudgeDeltaForKey } from '../overlayGeometry'

/** A hit area never gets thinner than this on the stage (a line is only a few pixels tall). */
const MIN_HIT_STAGE_PX = 18

export type ItemToolbarAction = 'forward' | 'backward' | 'lock' | 'hide' | 'delete'

interface DragState {
  id: string
  mode: 'move' | 'resize' | 'rotate'
  handle?: HandleId
  startX: number
  startY: number
  origin: OverlayItem
  pointerId: number | null
}

/** The frame a still stage shows a shape at: after its entrance and draw-in have settled, inside its on-screen window. */
export function settledFrame(s: Pick<ShapeLayer, 'startFrame' | 'endFrame' | 'animationDelay' | 'drawIn'>): number {
  const settled = s.startFrame + (s.animationDelay || 0) + (s.drawIn ?? 0) + 20
  return s.endFrame !== undefined ? Math.min(settled, s.endFrame) : settled
}

/**
 * Shapes and Lottie clips on the editor stage: a hit box for each one (select, drag, eight resize handles or two for a line, a rotate
 * handle, arrow keys) and a small toolbar for the selected one (forward, backward, lock, hide, delete). On the still stage the shapes are
 * drawn too, by the same ShapesLayer the composition uses; with the live Player on, the Player draws them and these boxes are transparent.
 * All edits go out as `onPatch` and are written by the editor through `patchOverlayItem`, so a locked item refuses them there.
 */
export function OverlayItemBoxes({
  items, shapes, selectedId, multiIds, factor, compW, compH, fps, stageRef, videoFrame, liveOn, snapOn, snapOthers, canMove,
  onSelect, onPatch, onAction, onGuides, onGrab,
}: {
  items: OverlayItem[]
  shapes: ShapeLayer[] | undefined
  selectedId: string | null
  multiIds: string[]
  factor: number
  compW: number
  compH: number
  fps: number
  stageRef: React.RefObject<HTMLDivElement | null>
  /** The video's own frame at the playhead (keyframes). */
  videoFrame: number
  liveOn: boolean
  snapOn: boolean
  /** Boxes of the layers (normalized) the item can snap to. */
  snapOthers: SnapBox[]
  canMove: (id: string, move: 'forward' | 'backward') => boolean
  onSelect: (id: string, event?: { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean }) => void
  onPatch: (id: string, patch: ItemPatch) => void
  onAction: (id: string, action: ItemToolbarAction) => void
  onGuides: (g: { x: number[]; y: number[] }) => void
  /** Called when a box is grabbed (stop playback). */
  onGrab?: () => void
}): React.JSX.Element | null {
  const drag = useRef<DragState | null>(null)
  const live = useRef({ items, snapOn, snapOthers, compW, compH, onPatch, onGuides })
  live.current = { items, snapOn, snapOthers, compW, compH, onPatch, onGuides }

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const d = drag.current
      const stage = stageRef.current
      if (!d || !stage) return
      if (d.pointerId !== null && event.pointerId !== d.pointerId) return
      const rect = stage.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      const { compW: cw, compH: ch, onPatch: patch, onGuides: guides } = live.current
      const pointer = { x: ((event.clientX - rect.left) / rect.width) * cw, y: ((event.clientY - rect.top) / rect.height) * ch }
      if (d.mode === 'move') {
        const dx = (event.clientX - d.startX) / rect.width
        const dy = (event.clientY - d.startY) / rect.height
        const moved = moveOverlayItemBy(d.origin, dx, dy)
        let x = moved.x as number
        let y = moved.y as number
        if (live.current.snapOn && !event.altKey) {
          const others = [...live.current.snapOthers, ...live.current.items.filter((i) => i.id !== d.id && i.visible).map((i): SnapBox => ({ cx: i.x, cy: i.y, w: i.w / cw, h: i.h / ch }))]
          const res = snapMove({ cx: x, cy: y, w: d.origin.w / cw, h: d.origin.h / ch }, snapTargets(others, SAFE_AREA_MARGIN))
          x += res.dx
          y += res.dy
          guides({ x: res.guidesX, y: res.guidesY })
        } else guides({ x: [], y: [] })
        patch(d.id, { x, y })
      } else if (d.mode === 'resize' && d.handle) {
        patch(d.id, resizeOverlayItem(d.origin, d.handle, pointer, cw, ch, event.shiftKey))
      } else if (d.mode === 'rotate') {
        patch(d.id, { rotation: rotationFromPointer({ x: d.origin.x * cw, y: d.origin.y * ch }, pointer, { snap: event.shiftKey, current: d.origin.rotation }) })
      }
    }
    const end = () => { if (drag.current) { drag.current = null; live.current.onGuides({ x: [], y: [] }) } }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [stageRef])

  if (!(factor > 0)) return null
  const grab = (event: React.PointerEvent, item: OverlayItem, mode: DragState['mode'], handle?: HandleId) => {
    event.preventDefault()
    event.stopPropagation()
    if (mode === 'move') {
      onSelect(item.id, event)
      if (event.shiftKey || event.metaKey || event.ctrlKey) return
    } else onSelect(item.id)
    onGrab?.()
    if (item.locked) return // locked: selectable, but not draggable until unlocked
    drag.current = { id: item.id, mode, handle, startX: event.clientX, startY: event.clientY, origin: item, pointerId: typeof event.pointerId === 'number' ? event.pointerId : null }
    if (mode === 'move') (event.currentTarget as HTMLElement | null)?.focus?.({ preventScroll: true })
  }
  const onKey = (event: React.KeyboardEvent, item: OverlayItem) => {
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(item.id); return }
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onAction(item.id, 'hide'); return }
    const delta = nudgeDeltaForKey(event.key, event.shiftKey)
    if (!delta) return
    event.preventDefault()
    onSelect(item.id)
    if (!item.locked) onPatch(item.id, moveOverlayItemBy(item, delta.dx, delta.dy))
  }

  return (
    <>
      {/* The still stage draws the shapes (the Player does it when live). Lottie needs the Player: its box is labelled instead. */}
      {!liveOn && shapes && shapes.length > 0 && (
        <div aria-hidden data-testid="stage-shapes" style={{ position: 'absolute', left: 0, top: 0, width: compW, height: compH, transform: `scale(${factor})`, transformOrigin: '0 0', pointerEvents: 'none' }}>
          {shapes.map((s) => <ShapesLayer key={s.id} shapes={[s]} frame={settledFrame(s)} fps={fps} compW={compW} compH={compH} motionBlur={false} motion={false} maskGuide />)}
        </div>
      )}
      {items.filter((i) => i.visible).map((item) => {
        const isSelected = selectedId === item.id
        const inMulti = multiIds.includes(item.id)
        const w = Math.max(item.w * factor, MIN_HIT_STAGE_PX)
        const h = Math.max(item.h * factor, MIN_HIT_STAGE_PX)
        const kf = keyframeStateFor(item.keyframes, videoFrame)
        const transform = [...keyframeTransformParts(kf, compW * factor, compH * factor), rotateCss(item.rotation)].filter(Boolean).join(' ')
        const left = item.x * compW * factor - w / 2
        const top = item.y * compH * factor - h / 2
        const handles = isSelected && !item.locked ? itemHandles(item) : []
        const toolbarTop = top + h + 8 + 36 > compH * factor ? Math.max(4, top - 44) : top + h + 8
        const actions: { id: ItemToolbarAction; label: string; icon: React.ReactNode; disabled?: boolean; pressed?: boolean }[] = [
          { id: 'forward', label: 'Bring forward', icon: <ArrowUp size={13} />, disabled: !canMove(item.id, 'forward') },
          { id: 'backward', label: 'Send backward', icon: <ArrowDown size={13} />, disabled: !canMove(item.id, 'backward') },
          { id: 'lock', label: item.locked ? 'Unlock position' : 'Lock position', icon: item.locked ? <Unlock size={13} /> : <Lock size={13} />, pressed: item.locked },
          { id: 'hide', label: `Hide ${item.label}`, icon: <EyeOff size={13} /> },
          { id: 'delete', label: `Delete ${item.label}`, icon: <Trash2 size={13} /> },
        ]
        return (
          <Fragment key={item.id}>
            {item.sweep && (isSelected || inMulti) && (
              <div aria-hidden data-testid={`overlay-sweep-${item.id}`} title="Everything this shape covers while it moves along its path" style={{ position: 'absolute', left: item.sweep.left * factor, top: item.sweep.top * factor, width: (item.sweep.right - item.sweep.left) * factor, height: (item.sweep.bottom - item.sweep.top) * factor, outline: `1px dotted ${C.cyan}`, background: 'rgba(0,229,255,.05)', pointerEvents: 'none', zIndex: 2 }} />
            )}
            <div
              role="button"
              tabIndex={0}
              aria-label={`Move ${item.label}`}
              aria-pressed={isSelected || inMulti}
              data-testid={`overlay-item-${item.id}`}
              data-item-locked={item.locked ? 'true' : undefined}
              onPointerDown={(event) => grab(event, item, 'move')}
              onKeyDown={(event) => onKey(event, item)}
              style={{
                position: 'absolute', left, top, width: w, height: h, cursor: item.locked ? 'default' : 'move', userSelect: 'none',
                outline: isSelected || inMulti ? `2px dashed ${C.cyan}` : '1px dashed rgba(255,255,255,.18)', outlineOffset: 2,
                // Behind the text/picture boxes unless drawn in front of them, so a backing panel never blocks grabbing the text on it.
                zIndex: isSelected ? 3 : item.front ? 1 : 0,
                ...(item.source !== 'shape' && !liveOn ? { background: item.source === 'video' && item.posterSrc ? 'rgba(0,0,0,.35)' : 'rgba(0,229,255,.08)', display: 'grid', placeItems: 'center', fontSize: 10, color: C.muted } : {}),
                ...(transform ? { transform, transformOrigin: 'center center' } : {}),
              }}
            >
              {item.source === 'video' && !liveOn && item.posterSrc
                ? <VideoPoster src={item.posterSrc} time={item.posterTime ?? 0} radius={item.posterRadius ?? 0} opacity={item.opacity} fallback={item.label} />
                : item.source !== 'shape' && !liveOn ? <span aria-hidden style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span> : null}
              {handles.map((id) => {
                const h2 = HANDLES.find((x) => x.id === id)!
                return (
                  <span key={id} style={{ position: 'absolute', left: `${h2.left}%`, top: `${h2.top}%`, transform: 'translate(-50%, -50%)', zIndex: 4 }}>
                    <div
                      role="button"
                      tabIndex={0}
                      aria-label={`Resize ${item.label} (${h2.label})`}
                      data-testid={`item-resize-handle-${id}`}
                      onPointerDown={(event) => grab(event, item, 'resize', id)}
                      style={{ width: 12, height: 12, borderRadius: 3, background: C.cyan, border: '2px solid #000000', cursor: cursorForHandle(id, item.rotation), touchAction: 'none' }}
                    />
                  </span>
                )
              })}
              {isSelected && !item.locked && item.rotatable && (
                <span style={{ position: 'absolute', left: '50%', top: -34, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center', zIndex: 4 }}>
                  <div
                    role="slider"
                    tabIndex={0}
                    aria-label={`Rotate ${item.label}`}
                    aria-valuemin={-180}
                    aria-valuemax={180}
                    aria-valuenow={item.rotation}
                    data-testid="item-rotate-handle"
                    onPointerDown={(event) => grab(event, item, 'rotate')}
                    onDoubleClick={(event) => { event.stopPropagation(); onPatch(item.id, { rotation: 0 }) }}
                    style={{ width: 14, height: 14, borderRadius: '50%', background: C.cyan, border: '2px solid #000000', cursor: 'grab', touchAction: 'none' }}
                  />
                  <span aria-hidden style={{ width: 1, height: 16, background: C.cyan }} />
                </span>
              )}
            </div>
            {isSelected && (
              <div
                role="toolbar"
                aria-label={`${item.label} actions`}
                data-testid="item-toolbar"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => event.stopPropagation()}
                style={{ position: 'absolute', left: Math.max(2, left), top: toolbarTop, display: 'flex', gap: 2, padding: 3, background: 'rgba(8,11,15,.92)', border: `1px solid ${C.borderStrong}`, borderRadius: 10, boxShadow: '0 6px 20px rgba(0,0,0,.5)', zIndex: 60 }}
              >
                {actions.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    data-testid={`item-toolbar-${a.id}`}
                    aria-label={a.label}
                    title={a.label}
                    aria-pressed={a.pressed}
                    disabled={a.disabled}
                    onClick={() => onAction(item.id, a.id)}
                    style={{ width: 26, height: 24, display: 'grid', placeItems: 'center', borderRadius: 6, border: 'none', cursor: a.disabled ? 'default' : 'pointer', background: 'transparent', color: a.disabled ? C.muted2 : a.pressed ? C.cyan : C.text, opacity: a.disabled ? 0.5 : 1 }}
                  >
                    {a.icon}
                  </button>
                ))}
              </div>
            )}
          </Fragment>
        )
      })}
    </>
  )
}
