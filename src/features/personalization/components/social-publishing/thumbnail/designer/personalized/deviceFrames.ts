/**
 * Device frames for a website screenshot already in a design: a browser window, a laptop, a phone or a tablet.
 *
 * The frame is a handful of ordinary design layers (a body, a bar, a few dots, an address) placed under the screenshot and grouped with
 * it, so everything moves, scales, hides and is saved together, and each part can still be recoloured or deleted. The screenshot
 * layer itself is only moved and resized into the screen: its picture is never redrawn or altered, and removing the frame hands
 * the screenshot back its full box. A screenshot taller than the screen shows its top (the way a page opens); `zoom` and `focus`
 * on the layer choose any other part.
 *
 * The proportions follow the template library's own mockups (see `compile.ts`), so a frame added here looks like the ones in the templates.
 */
import { makeShapeLayer, makeTextLayer, newId, type DesignProject, type ImageLayer, type Layer, type ShapeLayer, type TextShadow } from '../model'
import { boundsOf } from '../groupOps'

export type DeviceKind = 'browser' | 'laptop' | 'phone' | 'tablet'

export const DEVICES: { kind: DeviceKind; label: string; tip: string }[] = [
  { kind: 'browser', label: 'Browser window', tip: 'A desktop browser window with the web address on top' },
  { kind: 'laptop', label: 'Laptop', tip: 'A laptop with the page on its screen' },
  { kind: 'phone', label: 'Phone', tip: 'A phone showing the top of the page' },
  { kind: 'tablet', label: 'Tablet', tip: 'A tablet showing the page' },
]

/** Every layer that is part of a frame (not the screenshot) starts with this, so a frame can be found and removed again. */
export const FRAME_PREFIX = 'Device frame: '
const GROUP_PREFIX = 'Device: '
const label = (kind: DeviceKind) => DEVICES.find((d) => d.kind === kind)?.label ?? kind

interface R { x: number; y: number; w: number; h: number }
const R_ = (x: number, y: number, w: number, h: number): R => ({ x, y, w, h })

/** The screenshot to frame: the selected one when it is a screenshot, otherwise the first visible screenshot picture. */
export function findScreenshot(p: DesignProject, selectedId?: string | null): ImageLayer | null {
  const shots = p.layers.filter((l): l is ImageLayer => l.kind === 'image' && l.role === 'screenshot' && !l.hidden)
  return shots.find((l) => l.id === selectedId) ?? shots[0] ?? null
}

/** The device a screenshot is framed in now, or null. */
export function deviceOf(p: DesignProject, screenshotId: string): DeviceKind | null {
  const shot = p.layers.find((l) => l.id === screenshotId)
  const name = shot?.groupName ?? ''
  if (!shot?.groupId || !name.startsWith(GROUP_PREFIX)) return null
  return DEVICES.find((d) => `${GROUP_PREFIX}${d.label}` === name)?.kind ?? null
}

const frameLayerIds = (p: DesignProject, groupId: string) => p.layers.filter((l) => l.groupId === groupId && l.name.startsWith(FRAME_PREFIX)).map((l) => l.id)

/** The screen and body rectangles of a device that fits inside `box`. Pure geometry. */
export function deviceGeometry(kind: DeviceKind, box: R): { outer: R; screen: R; bar?: number; bezel?: number; base?: number } {
  const VIEW = 1.6 // browser and laptop screens are 16:10
  if (kind === 'browser') {
    const mk = (w: number) => { const bar = Math.round(w * 0.05), pad = Math.round(w * 0.012); return { bar, pad, h: bar + Math.round((w - pad * 2) / VIEW) + pad } }
    let ww = box.w
    let g = mk(ww)
    if (g.h > box.h) { ww = Math.floor((ww * box.h) / g.h); g = mk(ww) }
    const outer = R_(box.x + (box.w - ww) / 2, box.y + (box.h - g.h) / 2, ww, g.h)
    return { outer, bar: g.bar, screen: R_(outer.x + g.pad, outer.y + g.bar, outer.w - g.pad * 2, outer.h - g.bar - g.pad) }
  }
  if (kind === 'laptop') {
    const baseH = (w: number) => Math.round(w * 0.035)
    const mk = (w: number) => { const bez = Math.round(w * 0.022); return { bez, sh: Math.round((w - bez * 2) / VIEW) + bez * 2 } }
    let ww = box.w
    let g = mk(ww)
    if (g.sh + baseH(ww) > box.h) { ww = Math.floor((ww * box.h) / (g.sh + baseH(ww))); g = mk(ww) }
    const outer = R_(box.x + (box.w - ww) / 2, box.y + (box.h - g.sh - baseH(ww)) / 2, ww, g.sh)
    return { outer, bezel: g.bez, base: baseH(ww), screen: R_(outer.x + g.bez, outer.y + g.bez, outer.w - g.bez * 2, outer.h - g.bez * 2) }
  }
  // phone (always upright) and tablet (upright in a tall box, on its side in a wide one)
  const aspect = kind === 'phone' ? 0.5 : box.w >= box.h ? 4 / 3 : 3 / 4
  const hh = Math.min(box.h, box.w / aspect)
  const ww = hh * aspect
  const outer = R_(box.x + (box.w - ww) / 2, box.y + (box.h - hh) / 2, ww, hh)
  const bez = Math.round(Math.min(ww, hh) * (kind === 'phone' ? 0.12 : 0.05))
  return { outer, bezel: bez, screen: kind === 'phone' ? R_(outer.x + bez / 2, outer.y + bez * 0.75, outer.w - bez, outer.h - bez * 1.5) : R_(outer.x + bez, outer.y + bez, outer.w - bez * 2, outer.h - bez * 2) }
}

/** The box the screenshot filled before it was framed, carried along if the framed group has since been moved or resized. */
function boxBeforeFrame(p: DesignProject, shot: ImageLayer): R | null {
  const cur = boundsOf(p.layers.filter((l) => !!shot.groupId && l.groupId === shot.groupId))
  if (!cur) return null
  const f = shot.frame
  if (!f || !(f.at.w > 0) || !(f.at.h > 0)) return R_(cur.x, cur.y, cur.w, cur.h)
  const sx = cur.w / f.at.w, sy = cur.h / f.at.h
  return R_(cur.x + (f.box.x - f.at.x) * sx, cur.y + (f.box.y - f.at.y) * sy, f.box.w * sx, f.box.h * sy)
}

/** Takes a device frame off a screenshot: the frame layers go, and the screenshot gets back the box it filled before it was framed. */
export function removeDeviceFrame(p: DesignProject, screenshotId: string): DesignProject {
  const shot = p.layers.find((l) => l.id === screenshotId)
  if (!shot || shot.kind !== 'image' || !shot.groupId || !deviceOf(p, screenshotId)) return p
  const box = boxBeforeFrame(p, shot)
  const drop = new Set(frameLayerIds(p, shot.groupId))
  return {
    ...p,
    layers: p.layers.filter((l) => !drop.has(l.id)).map((l) => {
      if (l.id !== screenshotId) return l
      const { groupId: _g, groupName: _n, frame: _f, ...rest } = l as ImageLayer
      return { ...rest, ...(box ? { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) } : {}), mask: 'rect' } as Layer
    }),
  }
}

/** Puts the screenshot inside a device frame (replacing any frame it already has). Returns the project unchanged when the layer is not a screenshot picture. */
export function applyDeviceFrame(project: DesignProject, screenshotId: string, kind: DeviceKind, opts: { domain?: string; dark?: boolean } = {}): DesignProject {
  let p = project
  const first = p.layers.find((l) => l.id === screenshotId)
  if (!first || first.kind !== 'image' || first.role !== 'screenshot') return project
  if (deviceOf(p, screenshotId)) p = removeDeviceFrame(p, screenshotId)
  const shot = p.layers.find((l) => l.id === screenshotId) as ImageLayer
  const g = deviceGeometry(kind, R_(shot.x, shot.y, shot.w, shot.h))
  const { outer, screen } = g
  const dark = !!opts.dark
  const groupId = newId('group')
  const groupName = `${GROUP_PREFIX}${label(kind)}`
  const shadow = (k: number): TextShadow => ({ color: 'rgba(0,0,0,0.45)', blur: Math.round(outer.h * 0.08 * k), offsetX: 0, offsetY: Math.round(outer.h * 0.04 * k) })
  const parts: Layer[] = []
  const rect = (name: string, r: R, patch: Partial<ShapeLayer> = {}, shape: ShapeLayer['shape'] = 'rect') => {
    const l = makeShapeLayer(p, shape)
    parts.push({ ...l, name: `${FRAME_PREFIX}${name}`, x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)), rotation: 0, stroke: 'rgba(0,0,0,0)', strokeWidth: 0, label: '', groupId, groupName, ...patch } as ShapeLayer)
  }

  if (kind === 'browser') {
    const bar = g.bar ?? 0
    const chrome = dark ? '#1e293b' : '#e2e8f0'
    rect('Window', outer, { fill: dark ? '#0f172a' : '#ffffff', radius: 0.02 * (outer.w / outer.h), shadow: shadow(1) })
    rect('Bar', R_(outer.x, outer.y, outer.w, bar), { fill: chrome, radius: 0.5 })
    rect('Bar edge', R_(outer.x, outer.y + bar * 0.5, outer.w, bar * 0.5), { fill: chrome, radius: 0 })
    ;['#ef4444', '#f59e0b', '#22c55e'].forEach((c, i) => rect(`Dot ${i + 1}`, R_(outer.x + bar * (0.5 + i * 0.5) - bar * 0.14, outer.y + bar * 0.36, bar * 0.28, bar * 0.28), { fill: c }, 'circle'))
    const url = R_(outer.x + bar * 2.3, outer.y + bar * 0.18, outer.w * 0.58, bar * 0.64)
    rect('Address bar', url, { fill: dark ? '#0f172a' : '#ffffff', radius: 0.5 })
    if (opts.domain) {
      const t = makeTextLayer(p, 'subtitle', opts.domain.slice(0, 60))
      const fs = Math.max(6, Math.round(bar * 0.34))
      parts.push({ ...t, name: `${FRAME_PREFIX}Address`, x: Math.round(url.x + bar * 0.3), y: Math.round(url.y + url.h * 0.1), w: Math.round(url.w - bar * 0.5), h: Math.round(url.h * 0.8), fontSize: fs, color: dark ? '#94a3b8' : '#475569', fontWeight: 600, align: 'left', shadow: null, box: null, strokeWidth: 0, groupId, groupName })
    }
  } else if (kind === 'laptop') {
    rect('Screen', outer, { fill: '#0b0f19', radius: 0.03 * (outer.w / outer.h), shadow: shadow(1.2) })
    const base = R_(outer.x - outer.w * 0.06, outer.y + outer.h, outer.w * 1.12, g.base ?? 0)
    rect('Base', base, { fill: '#cbd5e1', gradient: { from: '#e2e8f0', to: '#94a3b8', angle: 90 }, radius: 0.5, shadow: shadow(0.6) })
    rect('Notch', R_(outer.x + outer.w * 0.42, base.y, outer.w * 0.16, base.h * 0.45), { fill: '#94a3b8', radius: 0.5 })
  } else if (kind === 'phone') {
    rect('Body', outer, { fill: '#0b0f19', radius: 0.16, shadow: shadow(1), stroke: '#334155', strokeWidth: 2 })
    const b = g.bezel ?? 0
    rect('Speaker', R_(outer.x + outer.w * 0.36, outer.y + b * 0.18, outer.w * 0.28, Math.max(2, b * 0.32)), { fill: '#1f2937', radius: 0.5 })
  } else {
    rect('Body', outer, { fill: '#0b0f19', radius: 0.06, shadow: shadow(1), stroke: '#334155', strokeWidth: 2 })
    const b = g.bezel ?? 0
    const portrait = outer.h > outer.w
    const d = Math.max(3, b * 0.34)
    rect('Camera', portrait ? R_(outer.x + outer.w / 2 - d / 2, outer.y + b * 0.33, d, d) : R_(outer.x + b * 0.33, outer.y + outer.h / 2 - d / 2, d, d), { fill: '#1f2937' }, 'circle')
  }

  const idx = p.layers.findIndex((l) => l.id === screenshotId)
  const origin = R_(shot.x, shot.y, shot.w, shot.h)
  const framed: ImageLayer = {
    ...shot, x: Math.round(screen.x), y: Math.round(screen.y), w: Math.round(screen.w), h: Math.round(screen.h), rotation: 0,
    fit: 'cover', focus: shot.focus ?? { x: 0.5, y: 0 }, zoom: shot.zoom ?? 1, mask: kind === 'phone' || kind === 'tablet' ? 'rounded' : 'rect', groupId, groupName,
  }
  const at = boundsOf([...parts, framed])
  if (at) framed.frame = { box: origin, at: R_(at.x, at.y, at.w, at.h) }
  return { ...p, layers: [...p.layers.slice(0, idx), ...parts, framed, ...p.layers.slice(idx + 1)] }
}
