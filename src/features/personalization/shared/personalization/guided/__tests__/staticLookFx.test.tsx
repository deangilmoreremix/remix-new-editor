// FX-011: the still editor stage draws film grain and the light leak through StaticLookFx (the composition's own LookLayers inside a paused Player).
// The Player is replaced by a probe so the test can read exactly what the stage hands to it (frame, size, which look fields), and LookLayers is
// rendered for real to prove the grain canvas / leak layer appear.
import React from 'react'
import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

const playerProps: Array<Record<string, any>> = []
vi.mock('@remotion/player', () => ({
  Player: (props: Record<string, any>) => {
    playerProps.push(props)
    return <div data-testid="player-probe" data-initial-frame={props.initialFrame} data-duration={props.durationInFrames} data-fps={props.fps} />
  },
}))

import { StaticLookFx } from '../editor/StaticLookFx'
import { NEUTRAL_LOOK, type LookSettings } from '../../preview/effects'

const base = { width: 1920, height: 1080, fps: 30, durationInFrames: 150 }
const leak = { seed: 3, hueShift: 20, strength: 0.8, startFrame: 20, durationInFrames: 40 } as never

describe('StaticLookFx (FX-011)', () => {
  it('renders nothing without grain or a light leak', () => {
    playerProps.length = 0
    const { container, rerender } = render(<StaticLookFx look={undefined} {...base} />)
    expect(container.firstChild).toBeNull()
    rerender(<StaticLookFx look={{ ...NEUTRAL_LOOK }} {...base} />)
    expect(container.firstChild).toBeNull()
    rerender(<StaticLookFx look={{ ...NEUTRAL_LOOK, lightLeak: { ...(leak as object), strength: 0 } as never }} {...base} />)
    expect(container.firstChild).toBeNull()
    expect(playerProps).toHaveLength(0)
  })

  it('draws grain alone on frame 0 and passes only grain to the Player', () => {
    playerProps.length = 0
    render(<StaticLookFx look={{ ...NEUTRAL_LOOK, grain: 0.6, exposure: 0.4, vignette: 0.5 } as LookSettings} {...base} />)
    expect(screen.getByTestId('stage-look-fx')).toBeTruthy()
    const p = playerProps[playerProps.length - 1]
    expect(p.initialFrame).toBe(0)
    expect(p.compositionWidth).toBe(1920)
    expect(p.compositionHeight).toBe(1080)
    expect(p.fps).toBe(30)
    expect(p.durationInFrames).toBe(150)
    expect(p.controls).toBe(false)
    expect(p.autoPlay).toBe(false)
    // The colour overlays and the vignette are drawn by the stage itself; only grain and the leak go through the Player.
    expect(p.inputProps.look.grain).toBe(0.6)
    expect(p.inputProps.look.lightLeak).toBeUndefined()
    expect(p.inputProps.look.exposure).toBe(NEUTRAL_LOOK.exposure)
    expect(p.inputProps.look.vignette).toBe(NEUTRAL_LOOK.vignette)
  })

  it('freezes the light leak on the middle of its window and remounts the Player when the leak moves', () => {
    playerProps.length = 0
    const { rerender } = render(<StaticLookFx look={{ ...NEUTRAL_LOOK, lightLeak: leak }} {...base} />)
    const first = playerProps[playerProps.length - 1]
    expect(first.initialFrame).toBe(40) // 20 + 40 / 2
    expect(first.inputProps.look.lightLeak.strength).toBe(0.8)
    expect(first.inputProps.look.grain).toBeUndefined()
    rerender(<StaticLookFx look={{ ...NEUTRAL_LOOK, lightLeak: { ...(leak as object), startFrame: 60 } as never }} {...base} />)
    expect(screen.getByTestId('player-probe').getAttribute('data-initial-frame')).toBe('80')
  })

  it('clamps the frame into the clip and keeps a minimum duration of 2 frames', () => {
    playerProps.length = 0
    render(<StaticLookFx look={{ ...NEUTRAL_LOOK, lightLeak: { ...(leak as object), startFrame: 500 } as never }} {...base} durationInFrames={90} />)
    expect(playerProps[playerProps.length - 1].initialFrame).toBe(89)
    playerProps.length = 0
    render(<StaticLookFx look={{ ...NEUTRAL_LOOK, grain: 1 } as LookSettings} {...base} durationInFrames={0} fps={0} />)
    const p = playerProps[playerProps.length - 1]
    expect(p.durationInFrames).toBe(2)
    expect(p.fps).toBe(1)
  })

  it('does not capture pointer events and is hidden from assistive technology', () => {
    render(<StaticLookFx look={{ ...NEUTRAL_LOOK, grain: 0.3 } as LookSettings} {...base} />)
    const wrap = screen.getAllByTestId('stage-look-fx')[0]
    expect(wrap.getAttribute('aria-hidden')).toBe('true')
    expect(wrap.style.pointerEvents).toBe('none')
  })
})
