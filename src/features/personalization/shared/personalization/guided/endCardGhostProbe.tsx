/**
 * Looks at the exact frames in which the end card can ghost.
 *
 * The end card's fade-in is known to the frame (endCard.ts: its easing and the pieces' springs), so the frames where a card piece and a thing beneath it can both be
 * seen at 30% or more are computed, not guessed (`endCardGhostFrames`): typically a single frame. This renders the REAL composition (no footage) once at each of those
 * frames in a hidden, off-screen Thumbnail and reads what is drawn there (`measureStageItems`), so a ghost that the playing preview would step over is found, with
 * the layers' and the designs' real positions and opacities at that frame.
 *
 * It only draws and reads; it never changes settings, and it removes everything it mounted.
 */
import React from 'react'
import { createRoot } from 'react-dom/client'
import { Thumbnail } from '@remotion/player'
import { PersonalizationComposition } from '../preview/PersonalizationComposition'
import { endCardFrames, endCardGhostFrames } from '../preview/endCard'
import { measureStageItems, type MeasuredItem } from '../preview/placement/designCollision'
import type { PersonalizationPreviewSettings, PreviewInputProps } from '../preview/types'

/** Absolute frames (composition frames) in which the end card can ghost for these settings; empty when there is no end card. */
export function endCardGhostAbsoluteFrames(settings: Pick<PersonalizationPreviewSettings, 'showEndCard' | 'durationInFrames' | 'fps' | 'endCardLogoDelay'>): number[] {
  if (!settings.showEndCard) return []
  const { start } = endCardFrames(settings.durationInFrames)
  return endCardGhostFrames(settings.fps, settings.endCardLogoDelay ?? 0).frames.map((f) => start + f).filter((f) => f >= 0 && f < settings.durationInFrames)
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/** Everything drawn at each of `frames`, measured exactly like the live stage. Resolves with what could be read (a frame that never drew is skipped). */
export async function probeFrames(settings: PersonalizationPreviewSettings, brand: PreviewInputProps['brand'], frames: readonly number[], opts: { widthPx?: number; timeoutMs?: number } = {}): Promise<Array<{ frame: number; items: MeasuredItem[] }>> {
  // No layout (a test environment without it): nothing can be measured.
  if (typeof document === 'undefined' || !frames.length || typeof Range === 'undefined' || typeof Range.prototype.getClientRects !== 'function') return []
  const widthPx = opts.widthPx ?? 480
  const heightPx = Math.round((widthPx * settings.height) / settings.width)
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.setAttribute('data-testid', 'end-card-ghost-probe')
  host.style.cssText = `position:fixed;left:-20000px;top:0;width:${widthPx}px;pointer-events:none;overflow:hidden;`
  document.body.appendChild(host)
  const root = createRoot(host)
  const inputProps: PreviewInputProps = { videoUrl: null, posterUrl: null, isImageSource: false, audioUrl: null, settings, brand }
  const stages: Array<{ frame: number; el: HTMLElement }> = []
  root.render(
    <>
      {frames.map((frame) => (
        <div key={frame} data-probe-frame={frame} style={{ width: widthPx, height: heightPx, position: 'relative' }}>
          <Thumbnail
            component={PersonalizationComposition as unknown as React.ComponentType<Record<string, unknown>>}
            inputProps={inputProps as unknown as Record<string, unknown>}
            compositionWidth={settings.width}
            compositionHeight={settings.height}
            fps={Math.max(1, settings.fps)}
            durationInFrames={Math.max(2, settings.durationInFrames)}
            frameToDisplay={frame}
            style={{ width: widthPx, height: heightPx }}
            acknowledgeRemotionLicense
          />
        </div>
      ))}
    </>,
  )
  try {
    const deadline = Date.now() + (opts.timeoutMs ?? 4000)
    await document.fonts?.ready?.catch(() => undefined)
    // Wait until every requested frame has drawn its end card (or the deadline passes), and its pictures have loaded.
    for (;;) {
      stages.length = 0
      for (const frame of frames) {
        const el = host.querySelector<HTMLElement>(`[data-probe-frame="${frame}"]`)
        if (el) stages.push({ frame, el })
      }
      const ready = stages.length === frames.length && stages.every((s) => s.el.querySelector('[data-pz-end-card]') && [...s.el.querySelectorAll('img')].every((i) => i.complete))
      if (ready || Date.now() > deadline) break
      await sleep(60)
    }
    await sleep(60)
    const out = stages
      .filter((s) => s.el.querySelector('[data-pz-end-card]'))
      .map((s) => ({ frame: s.frame, items: measureStageItems(s.el, settings.width, settings.height) }))
    // A record of what the last probe read (a test seam for the browser journeys: which frames, how many items, how many were end-card pieces).
    ;(globalThis as { __pzGhostProbe?: unknown }).__pzGhostProbe = { at: Date.now(), asked: [...frames], read: out.map((r) => ({ frame: r.frame, items: r.items.length, pieces: r.items.filter((i) => i.endCard).map((i) => [i.text || i.kind, +(i.visibility ?? 0).toFixed(2)]) })) }
    return out
  } finally {
    root.unmount()
    host.remove()
  }
}
