/**
 * Blink's dashed / dotted border rule, measured in Chromium (slice final38, `docs/remotion-upgrade/harness/q38-*.mjs`) and reproduced for the masonry
 * canvas path. A plain (rounded) box with one uniform dashed / dotted border is stroked along the centre line of the border as ONE closed path:
 *  - dashed: dash = 3 x width and gap = 2 x width for widths under 3 px, dash = 2 x width and gap = width from 3 px up;
 *  - dotted: round dots of the border width, pitch 2 x width (4 px and up); a dotted border of 3 px or less is square dashes of one width and one gap;
 *  - the length is truncated to a whole number, the centre line sits `floor(width / 2)` inside the border box (not width / 2), and the stroke (2.2 x the
 *    width) is clipped to the border ring;
 *  - the gap is refitted so that the pattern closes (`SelectBestDashGap`, closed path), from the path length as Skia MEASURES it (curves are summed
 *    from chords, not the exact arc length), which is a little shorter than the true length;
 *  - the pattern starts at the end of the top-left corner (the canvas `roundRect` start point), running clockwise;
 *  - a box WITHOUT rounded corners is different: every side is its own line (dashes at both ends, the gap refitted to the side's whole length, open path),
 *    clipped to the mitred quarter of the ring; round dots run from half a width in from each corner.
 * Dotted rule (final50): the dot count is the closed fit of the INTEGER length (`floor(Skia length)`), and the pitch is that length / count minus 0.01 px
 * (Blink's `kEpsilon`; the earlier "floor(length) - 1" was this epsilon times about a hundred dots). On a square box the bottom and left sides are drawn
 * in reading order, so the epsilon accumulates from the other corner.
 * Measured agreement (per box, pixels differing by more than 40 summed RGB): dashed worst 40 (rounded) and 84 (square); dotted rounded 4 to 12 px wide:
 * 0 to 10 (even widths), about 100 (odd widths: the top row of each dot differs by 14 levels), square 40 to 116. Dotted of 3 px or less on a square
 * box (pixel-snapped dashes with a length-dependent phase) and fractional box sizes are not exact.
 */

type P = [number, number]

function conicPoint(p0: P, p1: P, p2: P, w: number, t: number): P {
  const a = (1 - t) * (1 - t)
  const b = 2 * w * t * (1 - t)
  const c = t * t
  const d = a + b + c
  return [(a * p0[0] + b * p1[0] + c * p2[0]) / d, (a * p0[1] + b * p1[1] + c * p2[1]) / d]
}

/** Length of one quarter-circle corner (a conic of weight sqrt(2)/2) the way SkContourMeasure sums it: chords, split while the mid point is further than `tol` (0.5) from the chord. */
export function skiaQuarterLength(r: number, tol = 0.5): number {
  if (!(r > 0)) return 0
  const p0: P = [0, r]
  const p1: P = [0, 0]
  const p2: P = [r, 0]
  const w = Math.SQRT1_2
  const ONE = 1 << 30
  const rec = (mint: number, minPt: P, maxt: number, maxPt: P): number => {
    const half = (mint + maxt) >> 1
    const hp = conicPoint(p0, p1, p2, w, half / ONE)
    const big = ((maxt - mint) >> 10) !== 0
    const dist = Math.max(Math.abs((minPt[0] + maxPt[0]) / 2 - hp[0]), Math.abs((minPt[1] + maxPt[1]) / 2 - hp[1]))
    if (big && dist > tol) return rec(mint, minPt, half, hp) + rec(half, hp, maxt, maxPt)
    return Math.hypot(minPt[0] - maxPt[0], minPt[1] - maxPt[1])
  }
  return rec(0, p0, ONE, p2)
}

/** Length Skia measures for a closed rounded rectangle of size (w, h) and uniform corner radius r. */
export function skiaRRectLength(w: number, h: number, r: number): number {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2))
  return 2 * (w - 2 * rr) + 2 * (h - 2 * rr) + 4 * skiaQuarterLength(rr)
}

/** Blink subtracts this from the dot pitch (`kEpsilon`, 1.0e-2f). */
export const DOT_PITCH_EPSILON = 0.01

export type DashKind = 'dashed' | 'dotted'

/** Blink's `SelectBestDashGap` (closed path: dashes and gaps alternate all the way round; open path: both ends are dashes). */
export function selectBestDashGap(length: number, dash: number, gap: number, closed: boolean): number {
  const available = closed ? length : length + gap
  const minN = Math.floor(available / (dash + gap))
  const maxN = minN + 1
  if (minN <= 0) return gap
  const minGaps = closed ? minN : minN - 1
  const maxGaps = closed ? maxN : maxN - 1
  const minGap = minGaps > 0 ? (length - minN * dash) / minGaps : gap
  const maxGap = maxGaps > 0 ? (length - maxN * dash) / maxGaps : -1
  return maxGap <= 0 || Math.abs(minGap - gap) < Math.abs(maxGap - gap) ? minGap : maxGap
}

/** Blink's dash length and gap for a border of this width before the gap is refitted. */
export function baseDash(kind: DashKind, width: number): { dash: number; gap: number } {
  if (kind === 'dotted') return { dash: width, gap: width }
  return width >= 3 ? { dash: width * 2, gap: width } : { dash: width * 3, gap: width * 2 }
}

export interface DashPattern {
  dash: number
  gap: number
  /** canvas `setLineDash` intervals */
  intervals: [number, number]
  round: boolean
}

/** The pattern of a closed path of the given measured length. */
export function dashPattern(kind: DashKind, width: number, length: number, closed = true): DashPattern {
  const base = baseDash(kind, width)
  // a dotted border of 3 px or less is drawn as square dashes of one width and one gap, with no refitting
  if (kind === 'dotted' && width <= 3) return { dash: width, gap: width, intervals: [width, width], round: false }
  // the path length reaches the browser's dash code as an integer
  const gap = selectBestDashGap(Math.floor(length), base.dash, base.gap, closed)
  // Blink spaces dots one epsilon (0.01 px) closer than the fitted pitch (measured: the DOM pitch is a constant 0.0096 to 0.0114 px below length / count)
  if (kind === 'dotted') return { dash: 0, gap: base.dash + gap - DOT_PITCH_EPSILON, intervals: [0, base.dash + gap - DOT_PITCH_EPSILON], round: true }
  return { dash: base.dash, gap, intervals: [base.dash, gap], round: false }
}

/**
 * Start offsets (whole pixels, from the side's first corner in reading order) of the dashes of a thin (<= 3 px) dotted side, measured over 1170 side
 * lengths in Chromium (`q53-thinrule.mjs`, 0 mismatches). Blink fits the dash count N like a normal dashed side (`selectBestDashGap`, open path), but the
 * dashes themselves are pixel-snapped on a grid of EXACTLY 2 x width: the first dash sits at 0, the last at length - width, and the remainder
 * R = (length - width) - (N - 1) x 2 x width moves the first interior dash by one pixel (R > 0: +1, R < 0: -1). At R = -width (width 3 only) both ends carry one extra
 * dash (starts 1 and length - width - 1).
 */
export function thinDashStarts(length: number, width: number): number[] {
  const len = Math.floor(length)
  const pitch = 2 * width
  if (!(width > 0) || len <= pitch) return [0]
  const gap = selectBestDashGap(len, width, width, false)
  const count = Math.max(2, Math.round((len - width) / (width + gap) + 1))
  const r = len - width - (count - 1) * pitch
  const first = pitch + (r > 0 ? 1 : r < 0 ? -1 : 0)
  const out = [0]
  if (r <= -width && width >= 3) {
    out.push(1)
    for (let j = 0; j < count - 3; j++) out.push(pitch + 1 + pitch * j)
    out.push(len - width - 1, len - width)
    return out
  }
  for (let j = 0; j < count - 2; j++) out.push(first + pitch * j)
  out.push(len - width)
  return out
}

export interface DashBox {
  left: number
  top: number
  width: number
  height: number
}

/** Corner radius of the centre-line path: the box's radius shrunk by the (whole pixel) inset. */
export function centerlineInset(width: number): number {
  return Math.floor(width / 2)
}

/**
 * Strokes a uniform dashed / dotted border of `width` on the border box with the given corner radius (all in the canvas's current units).
 * The pattern is drawn on its own bitmap and masked with an anti-aliased ring (border box minus padding box), which is what the browser's clip does.
 */
export function strokeDashedBorder(ctx: CanvasRenderingContext2D, box: DashBox, radius: number, width: number, kind: DashKind, color: string): void {
  const outer = Math.max(0, Math.min(radius, box.width / 2, box.height / 2))
  // no inner rounding (radius <= width, or none at all): the sides are separate lines, the outer corner is trimmed by the rounded box
  if (!(outer > width)) { strokeSquareBorder(ctx, box, width, kind, color, outer); return }
  const inset = centerlineInset(width)
  const cw = box.width - 2 * inset
  const ch = box.height - 2 * inset
  if (!(cw > 0) || !(ch > 0) || !(width > 0)) return
  const outerR = Math.max(0, Math.min(radius, box.width / 2, box.height / 2))
  const cr = Math.max(0, outerR - inset)
  const pat = dashPattern(kind, width, skiaRRectLength(cw, ch, cr))
  const tmp = document.createElement('canvas')
  tmp.width = ctx.canvas.width
  tmp.height = ctx.canvas.height
  const t = tmp.getContext('2d')
  if (!t) return
  t.setTransform(ctx.getTransform())
  t.beginPath()
  if (cr > 0) t.roundRect(box.left + inset, box.top + inset, cw, ch, cr)
  else t.rect(box.left + inset, box.top + inset, cw, ch)
  // dots are exactly one border wide; dashes are drawn wider and trimmed by the ring mask
  t.lineWidth = kind === 'dotted' && width > 3 ? width : width * 2.2
  t.strokeStyle = color
  t.lineCap = pat.round ? 'round' : 'butt'
  t.setLineDash(pat.intervals)
  t.stroke()
  // ring mask
  t.globalCompositeOperation = 'destination-in'
  t.fillStyle = '#000'
  t.beginPath()
  if (outerR > 0) t.roundRect(box.left, box.top, box.width, box.height, outerR)
  else t.rect(box.left, box.top, box.width, box.height)
  const iw = box.width - 2 * width
  const ih = box.height - 2 * width
  if (iw > 0 && ih > 0) {
    const ir = Math.max(0, outerR - width)
    if (ir > 0) t.roundRect(box.left + width, box.top + width, iw, ih, ir)
    else t.rect(box.left + width, box.top + width, iw, ih)
  }
  t.fill('evenodd')
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(tmp, 0, 0)
  ctx.restore()
}

/**
 * A box without rounded corners: each side is its own line from corner to corner (dashes at both ends, the gap refitted to the side length, `closed = false`),
 * clipped to its own mitred quarter of the border ring.
 */
export function strokeSquareBorder(ctx: CanvasRenderingContext2D, box: DashBox, width: number, kind: DashKind, color: string, outerRadius = 0): void {
  if (!(width > 0) || box.width <= 0 || box.height <= 0) return
  const { left, top, width: w, height: h } = box
  const bw = Math.min(width, w / 2, h / 2)
  const half = centerlineInset(width)
  const thin = kind === 'dotted' && width <= 3
  const round = kind === 'dotted' && !thin
  const sides: { len: number; x0: number; y0: number; dx: number; dy: number; poly: [number, number][] }[] = [
    { len: w, x0: left, y0: top + (round ? width / 2 : half), dx: 1, dy: 0, poly: [[left, top], [left + w, top], [left + w - bw, top + bw], [left + bw, top + bw]] },
    { len: h, x0: left + w - (round ? width / 2 : half), y0: top, dx: 0, dy: 1, poly: [[left + w, top], [left + w, top + h], [left + w - bw, top + h - bw], [left + w - bw, top + bw]] },
    { len: w, x0: left + w, y0: top + h - (round ? width / 2 : half), dx: -1, dy: 0, poly: [[left + w, top + h], [left, top + h], [left + bw, top + h - bw], [left + w - bw, top + h - bw]] },
    { len: h, x0: left + (round ? width / 2 : half), y0: top + h, dx: 0, dy: -1, poly: [[left, top + h], [left, top], [left + bw, top + bw], [left + bw, top + h - bw]] },
  ]
  const out = document.createElement('canvas')
  out.width = ctx.canvas.width
  out.height = ctx.canvas.height
  const o = out.getContext('2d')
  if (!o) return
  const tr = ctx.getTransform()
  for (const side of sides) {
    const layer = document.createElement('canvas')
    layer.width = out.width
    layer.height = out.height
    const t = layer.getContext('2d')
    if (!t) return
    t.setTransform(tr)
    const base = thin ? { dash: width, gap: width } : baseDash(kind, width)
    let sx = side.x0
    let sy = side.y0
    let len = Math.floor(side.len)
    let gap: number
    if (round) {
      // dots sit on the border's centre line, from half a width in from each corner: dash 0, gap 2 x width, both ends dotted
      sx += side.dx * (width / 2)
      sy += side.dy * (width / 2)
      len = Math.floor(side.len - width)
      gap = selectBestDashGap(len, 0, 2 * width, false)
    } else gap = thin ? base.gap : selectBestDashGap(len, base.dash, base.gap, false)
    const span = round ? side.len - width : side.len
    let ex = sx + side.dx * span
    let ey = sy + side.dy * span
    // Blink draws dots on the bottom and left side in reading order (left to right, top to bottom), so the 0.01 px pitch epsilon accumulates from the other corner
    if (round && (side.dx < 0 || side.dy < 0)) { [sx, ex] = [ex, sx]; [sy, ey] = [ey, sy] }
    if (thin) {
      // pixel-snapped dashes in reading order (see `thinDashStarts`), drawn row by row so the mitre between two sides is a pixel staircase
      // (the diagonal pixel belongs to both sides), which is how the browser fills it; a polygon mask would anti-alias the diagonal
      t.fillStyle = color
      const horizontal = side.dy === 0
      const rows = Math.max(1, Math.round(width))
      const starts = thinDashStarts(side.len, width)
      for (let d = 0; d < rows; d++) {
        for (const st of starts) {
          if (horizontal) {
            const x0 = Math.max(left + st, left + d)
            const x1 = Math.min(left + st + width, left + w - d)
            if (x1 > x0) t.fillRect(x0, side.dx > 0 ? top + d : top + h - 1 - d, x1 - x0, 1)
          } else {
            const y0 = Math.max(top + st, top + d)
            const y1 = Math.min(top + st + width, top + h - d)
            if (y1 > y0) t.fillRect(side.dy > 0 ? left + w - 1 - d : left + d, y0, 1, y1 - y0)
          }
        }
      }
      o.drawImage(layer, 0, 0)
      continue
    } else {
      t.beginPath()
      t.moveTo(sx, sy)
      t.lineTo(ex, ey)
      t.lineWidth = round ? width : width * 2.2
      t.strokeStyle = color
      t.lineCap = round ? 'round' : 'butt'
      t.setLineDash(round ? [0, gap - DOT_PITCH_EPSILON] : [base.dash, gap])
      t.stroke()
    }
    // round dots lie wholly inside the ring: the browser does not trim them to the mitre, and the corner dot is drawn by both sides (its edge coverage doubles)
    if (!round) {
      t.globalCompositeOperation = 'destination-in'
      t.fillStyle = '#000'
      t.beginPath()
      side.poly.forEach(([x, y], i) => (i ? t.lineTo(x, y) : t.moveTo(x, y)))
      t.closePath()
      t.fill()
    }
    o.drawImage(layer, 0, 0)
  }
  if (outerRadius > 0) {
    o.globalCompositeOperation = 'destination-in'
    o.setTransform(tr)
    o.fillStyle = '#000'
    o.beginPath()
    o.roundRect(left, top, w, h, outerRadius)
    o.fill()
  }
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(out, 0, 0)
  ctx.restore()
}
