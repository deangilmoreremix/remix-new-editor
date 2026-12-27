import React from 'react'
import type { TransitionPresentation } from '@remotion/transitions'
import { fade } from '@remotion/transitions/fade'
import { slide } from '@remotion/transitions/slide'
import { wipe } from '@remotion/transitions/wipe'
import { clockWipe } from '@remotion/transitions/clock-wipe'
import { iris } from '@remotion/transitions/iris'
import { sceneTransitionFrames, sceneTransitionProgress, twoDTransitionStyle, type SceneTransition, type SceneTransitionId } from './sceneTransition'

const noop = () => {}

function presentationFor(id: SceneTransitionId, width: number, height: number): TransitionPresentation<Record<string, unknown>> {
  switch (id) {
    case 'slide': return slide() as unknown as TransitionPresentation<Record<string, unknown>>
    case 'wipe': return wipe() as unknown as TransitionPresentation<Record<string, unknown>>
    case 'clock-wipe': return clockWipe({ width, height }) as unknown as TransitionPresentation<Record<string, unknown>>
    case 'iris': return iris({ width, height }) as unknown as TransitionPresentation<Record<string, unknown>>
    case 'fade':
    default: return fade() as unknown as TransitionPresentation<Record<string, unknown>>
  }
}

interface Props {
  id: SceneTransitionId
  direction: 'entering' | 'exiting'
  progress: number
  durationFrames: number
  width: number
  height: number
  children: React.ReactNode
}

/** One side of a scene transition: draws `children` the way the presentation shows the entering / exiting scene at `progress`. */
export function SceneTransitionSide({ id, direction, progress, durationFrames, width, height, children }: Props): React.JSX.Element {
  const presentation = React.useMemo(() => presentationFor(id, width, height), [id, width, height])
  if (id === 'flip-2d' || id === 'cube-2d') {
    // The shade sits above every overlay (their zIndex runs into the thousands): the preview honours z-index and the web renderer paints
    // in tree order, so without an explicit top zIndex the preview left logo and text unshaded while the export darkened them.
    // 2D look only (scaleX + skew + a dark overlay): no CSS perspective, so the web renderer draws what the preview draws.
    const st = twoDTransitionStyle(id, direction, progress)
    return (
      <div data-scene-transition={id} style={{ position: 'absolute', inset: 0, overflow: 'hidden', opacity: st.visible ? 1 : 0 }}>
        <div style={{ position: 'absolute', inset: 0, transformOrigin: `${st.originX} 50%`, transform: `scaleX(${st.scaleX}) skewY(${st.skewYDeg}deg)` }}>
          {children}
          <div style={{ position: 'absolute', inset: 0, background: '#000', opacity: st.shade, pointerEvents: 'none', zIndex: 1000000 }} />
        </div>
      </div>
    )
  }
  const Component = presentation.component as React.ComponentType<Record<string, unknown>>
  return (
    <Component
      presentationProgress={progress}
      presentationDirection={direction}
      passedProps={presentation.props}
      presentationDurationInFrames={durationFrames}
      onElementImage={noop}
      onUnmount={noop}
      bothEnteringAndExiting={false}
    >
      {children}
    </Component>
  )
}

interface MainProps {
  transition: SceneTransition | undefined
  /** Lengths of the opening / closing scenes and of the video, in frames. */
  intro: number
  outro: number
  mainLen: number
  compFrame: number
  fps: number
  width: number
  height: number
  children: React.ReactNode
}

/**
 * Wraps the video's content so a scene transition can reveal it (entering after the opening scene, exiting into the closing one).
 * With no transition, or no scene on that side, it adds nothing: the video is drawn exactly as before.
 */
export function MainTransitionWrap({ transition, intro, outro, mainLen, compFrame, fps, width, height, children }: MainProps): React.JSX.Element {
  const frames = sceneTransitionFrames(transition, { intro, outro }, mainLen)
  if (!transition || (frames.intro === 0 && frames.outro === 0)) return <>{children}</>
  let node = children
  if (frames.outro > 0) {
    const p = sceneTransitionProgress(transition, frames.outro, compFrame - (intro + mainLen - frames.outro), fps)
    node = <SceneTransitionSide id={transition.id} direction="exiting" progress={p} durationFrames={frames.outro} width={width} height={height}>{node}</SceneTransitionSide>
  }
  if (frames.intro > 0) {
    const p = sceneTransitionProgress(transition, frames.intro, compFrame - intro, fps)
    node = <SceneTransitionSide id={transition.id} direction="entering" progress={p} durationFrames={frames.intro} width={width} height={height}>{node}</SceneTransitionSide>
  }
  return <>{node}</>
}
