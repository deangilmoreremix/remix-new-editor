/**
 * Export a design as a real MP4 (H.264) preview, in the browser, with no server and no AI credits.
 * Uses the app's existing mediabunny dependency (lazy-loaded) and the same animation frames as the GIF export.
 * An MP4 plays once; the GIF is the one that loops. If this browser cannot encode H.264, nothing is offered
 * (a WebM is never renamed to .mp4).
 */
import { animationFrames, type Compiled } from './compile'
import { MAX_GIF_FRAMES } from './exportMedia'
import type { DesignProject } from '../model'
import { ensureTemplateFonts } from './templateFonts'
import { renderProject, type RenderAssets } from '../render'

export interface Mp4Settings { width: number; height: number; seconds: number; fps: number }
export interface Mp4Plan extends Mp4Settings { frames: number; frameSeconds: number }
export interface Mp4Result { mp4: Blob; plan: Mp4Plan; bytes: number }
export interface Mp4Options { seconds?: number; fps?: number; width?: number; backgrounds?: string[]; signal?: AbortSignal; onProgress?: (message: string) => void }

export const MP4_MAX_WIDTH = 1920
export const MP4_MIN_WIDTH = 240
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2)
const aborted = () => Object.assign(new Error('Cancelled'), { name: 'AbortError' })

/** H.264 needs even sides. Frames are capped at what the animation renderer really draws, and the length follows the frame count so timing stays honest. */
export function mp4Plan(p: Pick<DesignProject, 'width' | 'height'>, o: Pick<Mp4Options, 'seconds' | 'fps' | 'width'> = {}): Mp4Plan {
  const seconds = Math.max(1, Math.min(10, o.seconds ?? 3))
  const fps = Math.max(4, Math.min(30, o.fps ?? 20))
  const width = even(Math.max(MP4_MIN_WIDTH, Math.min(MP4_MAX_WIDTH, o.width ?? Math.min(p.width, 1280))))
  const height = even((width * p.height) / p.width)
  const frames = Math.max(2, Math.min(MAX_GIF_FRAMES, Math.round(seconds * fps)))
  const frameSeconds = seconds / frames
  return { width, height, seconds: frameSeconds * frames, fps: 1 / frameSeconds, frames, frameSeconds }
}

/** True when this browser can make an H.264 MP4 (needs WebCodecs in a secure context). */
export async function canExportMp4(): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false
  try { const mb = await import('mediabunny'); return await mb.canEncodeVideo('avc') } catch { return false }
}

export async function exportMp4(c: Compiled, assets: RenderAssets, o: Mp4Options = {}): Promise<Mp4Result> {
  if (o.signal?.aborted) throw aborted()
  if (!(await canExportMp4())) throw new Error('This browser cannot make an MP4. Use the GIF instead, or try Chrome or Edge.')
  await ensureTemplateFonts().catch(() => undefined)
  const plan = mp4Plan(c.project, o)
  const mb = await import('mediabunny')
  const canvas = document.createElement('canvas')
  canvas.width = plan.width; canvas.height = plan.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Drawing is not supported in this browser.')
  const output = new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() })
  const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: mb.QUALITY_HIGH })
  output.addVideoTrack(source, { frameRate: plan.fps })
  await output.start()
  const frames = animationFrames(c, plan.frames, { backgrounds: o.backgrounds })
  for (let i = 0; i < frames.length; i++) {
    if (o.signal?.aborted) { await output.cancel().catch(() => undefined); throw aborted() }
    o.onProgress?.(`Making the MP4 (frame ${i + 1} of ${frames.length})…`)
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, plan.width, plan.height)
    ctx.scale(plan.width / frames[i].width, plan.height / frames[i].height)
    renderProject(ctx, frames[i], assets)
    await source.add(i * plan.frameSeconds, plan.frameSeconds)
  }
  source.close()
  await output.finalize()
  const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer
  if (!buf) throw new Error('The MP4 could not be made.')
  const mp4 = new Blob([buf], { type: 'video/mp4' })
  return { mp4, plan, bytes: mp4.size }
}
