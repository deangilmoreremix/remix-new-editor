/**
 * Talking photo (basic, experimental): a still photo whose lower face moves with speech.
 *
 * This is 2D photo animation: the mouth opens by shifting the lower face down over a dark mouth cavity, driven by the audio-to-face weights. It is NOT
 * a realistic re-rendering of a person and NOT lip sync of an existing video (those are different capabilities and are never presented as one).
 * Every frame carries a small "AI-generated" label. Only use photos of people who have given permission.
 */
import type { Landmark } from './FaceTrackingEngine'
import { ARKIT_NAMES, weightsAtTime, type FaceAnimation } from './AudioToFaceEngine'

const idx = (n: (typeof ARKIT_NAMES)[number]) => ARKIT_NAMES.indexOf(n)

/**
 * How open the mouth looks (0-1) from the model's weights. The model's jaw channel is small (about 0.18 at most on speech), so it is scaled up and
 * combined with the lower-lip channels, which carry more of the movement.
 */
export function mouthOpenness(w: ArrayLike<number>): number {
  const lower = (w[idx('mouthLowerDownLeft')] + w[idx('mouthLowerDownRight')]) / 2
  const upper = (w[idx('mouthUpperUpLeft')] + w[idx('mouthUpperUpRight')]) / 2
  const open = 2.2 * w[idx('jawOpen')] + 1.1 * lower + 0.5 * upper + 0.35 * w[idx('mouthFunnel')] - 0.8 * w[idx('mouthClose')]
  return Math.min(1, Math.max(0, open))
}

/** Mouth geometry in pixels, from the 478 landmarks. */
export interface MouthGeometry {
  centerX: number
  topY: number // inner upper lip
  leftX: number
  rightX: number
  width: number
  faceHeight: number
  /** Chin (lowest face landmark), pixels. The moving region is a feathered ellipse from the inner upper lip down to here. */
  chinY: number
}

export function mouthGeometry(lm: Landmark[], width: number, height: number): MouthGeometry {
  const p = (i: number): [number, number] => [lm[i].x * width, lm[i].y * height]
  const [lx, ly] = p(61), [rx, ry] = p(291), [, ty] = p(13), [, fy0] = p(10), [, fy1] = p(152)
  return {
    centerX: (lx + rx) / 2, topY: ty, leftX: lx, rightX: rx, width: Math.hypot(rx - lx, ry - ly), faceHeight: Math.abs(fy1 - fy0), chinY: fy1,
  }
}

/** Largest downward shift of the lower face, in pixels. */
export const maxShift = (g: MouthGeometry) => g.faceHeight * 0.05

export const AI_LABEL = 'AI-generated'

let scratch: HTMLCanvasElement | null = null

/** Draw one frame. `open` is 0-1. Pure canvas code, so a screenshot at any `open` is reproducible. */
export function drawTalkingFrame(ctx: CanvasRenderingContext2D, image: CanvasImageSource, g: MouthGeometry, open: number, size: { w: number; h: number }, label = true, time = 0): void {
  const { w, h } = size
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  // a very slight push-in and sway so the picture is not frozen (about 1%); the label below is drawn outside it
  const zoom = 1 + 0.008 + 0.006 * Math.sin(time * 1.3)
  ctx.translate(g.centerX + Math.sin(time * 0.9) * w * 0.002, g.topY)
  ctx.scale(zoom, zoom)
  ctx.translate(-g.centerX, -g.topY)
  ctx.drawImage(image, 0, 0, w, h)
  const shift = open * maxShift(g)
  if (shift > 0.5) {
    // the mouth opening: a soft-edged shape that is darkest at the back, with a tongue once it is open wide
    const cy = g.topY + shift * 0.5
    const rx = g.width * 0.36, ry = shift * 0.62 + 1
    ctx.save()
    ctx.filter = `blur(${Math.max(0.6, g.width * 0.012).toFixed(2)}px)`
    const grad = ctx.createLinearGradient(0, g.topY, 0, g.topY + shift)
    grad.addColorStop(0, '#2a0d11'); grad.addColorStop(0.6, '#3f151b'); grad.addColorStop(1, '#5a2027')
    ctx.fillStyle = grad
    ctx.beginPath(); ctx.ellipse(g.centerX, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill()
    if (open > 0.35) {
      ctx.fillStyle = 'rgba(176,84,92,0.85)'
      ctx.beginPath(); ctx.ellipse(g.centerX, g.topY + shift * 0.82, rx * 0.55, ry * 0.32, 0, 0, Math.PI * 2); ctx.fill()
    }
    ctx.restore()
    // the chin and lower lip, moved down inside a feathered ellipse so no seam runs out into the cheeks
    scratch ??= document.createElement('canvas')
    scratch.width = w; scratch.height = h
    const o = scratch.getContext('2d')!
    o.globalCompositeOperation = 'source-over'
    o.clearRect(0, 0, w, h)
    o.drawImage(image, 0, shift, w, h)
    o.globalCompositeOperation = 'destination-in'
    const ccy = g.topY + (g.chinY - g.topY) * 0.5
    const cry = (g.chinY - g.topY) * 0.72
    const crx = g.width * 0.78
    o.save()
    o.translate(g.centerX, ccy)
    o.scale(1, cry / crx)
    const mask = o.createRadialGradient(0, 0, 0, 0, 0, crx)
    mask.addColorStop(0, 'rgba(0,0,0,1)'); mask.addColorStop(0.62, 'rgba(0,0,0,1)'); mask.addColorStop(1, 'rgba(0,0,0,0)')
    o.fillStyle = mask
    o.fillRect(-crx, -crx, crx * 2, crx * 2)
    o.restore()
    ctx.save()
    ctx.beginPath(); ctx.rect(0, g.topY + shift, w, h); ctx.clip() // keep the upper lip where it is
    ctx.drawImage(scratch, 0, 0)
    ctx.restore()
  }
  ctx.restore()
  if (label) {
    ctx.font = `${Math.max(10, Math.round(h * 0.03))}px sans-serif`
    ctx.fillStyle = 'rgba(0,0,0,.55)'
    const tw = ctx.measureText(AI_LABEL).width
    ctx.fillRect(w - tw - 14, h - Math.round(h * 0.06) - 4, tw + 10, Math.round(h * 0.06))
    ctx.fillStyle = '#fff'
    ctx.fillText(AI_LABEL, w - tw - 9, h - Math.round(h * 0.02) - 4)
  }
}

export interface RecordOptions {
  image: CanvasImageSource
  imageSize: { w: number; h: number }
  geometry: MouthGeometry
  animation: FaceAnimation
  audio: { samples: Float32Array; sampleRate: number }
  canvas: HTMLCanvasElement
  /** Preview only: play through the canvas without recording. */
  preview?: boolean
  signal?: AbortSignal
}

/**
 * Play the animation in real time and record it with the audio (WebM). Takes as long as the audio. Everything stays in the browser.
 */
export async function recordTalkingPhoto(o: RecordOptions): Promise<Blob | null> {
  const ctx = o.canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot draw the animation.')
  o.canvas.width = o.imageSize.w; o.canvas.height = o.imageSize.h
  const actx = new AudioContext()
  const buf = actx.createBuffer(1, o.audio.samples.length, o.audio.sampleRate)
  buf.copyToChannel(o.audio.samples as Float32Array<ArrayBuffer>, 0)
  const src = actx.createBufferSource(); src.buffer = buf
  const dest = actx.createMediaStreamDestination()
  src.connect(dest)
  if (o.preview) src.connect(actx.destination)
  const stream = o.canvas.captureStream(30)
  dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t))
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m))
  if (!mime) throw new Error('This browser cannot record video.')
  const rec = new MediaRecorder(stream, { mimeType: mime })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
  const done = new Promise<void>((res) => { rec.onstop = () => res() })
  const duration = o.audio.samples.length / o.audio.sampleRate
  const w = new Float32Array(o.animation.channels)
  rec.start(250)
  const t0 = actx.currentTime
  src.start()
  await new Promise<void>((resolve) => {
    const tick = () => {
      const t = actx.currentTime - t0
      if (o.signal?.aborted || t > duration + 0.15) { resolve(); return }
      weightsAtTime(o.animation, t, w)
      drawTalkingFrame(ctx, o.image, o.geometry, mouthOpenness(w), o.imageSize, true, t)
      requestAnimationFrame(tick)
    }
    tick()
  })
  rec.stop(); await done
  src.disconnect(); await actx.close()
  return o.signal?.aborted ? null : new Blob(chunks, { type: mime })
}
