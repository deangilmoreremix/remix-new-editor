'use client'

import React from 'react'
import { Player } from '@remotion/player'
import { LookLayers } from '../../preview/LookLayers'
import { NEUTRAL_LOOK, type LookSettings } from '../../preview/effects'

const FxComposition: React.FC<{ look: LookSettings }> = ({ look }) => <LookLayers look={look} />

/**
 * The still editor stage (Live off) shows the poster picture and draws the colour look by hand. Film grain and the light leak cannot be
 * drawn by hand, so this paints them with the composition's own LookLayers inside a paused Player, on a frame where they show (the middle of
 * the leak). Only grain and the leak are passed in: the stage already draws the colour overlays and the vignette itself.
 */
export function StaticLookFx({ look, width, height, fps, durationInFrames }: { look: LookSettings | undefined; width: number; height: number; fps: number; durationInFrames: number }): React.JSX.Element | null {
  const leak = look?.lightLeak && look.lightLeak.strength > 0 ? look.lightLeak : undefined
  if (!look || (!look.grain && !leak)) return null
  const total = Math.max(2, Math.round(durationInFrames))
  const frame = leak ? Math.min(total - 1, Math.max(0, Math.round(leak.startFrame + leak.durationInFrames / 2))) : 0
  return (
    <div aria-hidden data-testid="stage-look-fx" style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <Player
        // A new frame (the leak moved) needs a new Player: `initialFrame` is only read on mount.
        key={frame}
        component={FxComposition}
        inputProps={{ look: { ...NEUTRAL_LOOK, grain: look.grain, lightLeak: leak } }}
        compositionWidth={width}
        compositionHeight={height}
        fps={Math.max(1, fps)}
        durationInFrames={total}
        initialFrame={frame}
        controls={false}
        autoPlay={false}
        clickToPlay={false}
        style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
        acknowledgeRemotionLicense
      />
    </div>
  )
}
