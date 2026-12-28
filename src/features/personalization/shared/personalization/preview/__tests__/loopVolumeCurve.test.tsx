// @vitest-environment jsdom
/**
 * A looped audio track must keep ONE fade / volume-point / ducking curve across all repeats. Remotion's <Audio loop> hands the volume
 * callback the frame inside the current loop pass unless loopVolumeCurveBehavior="extend", which made fades and ducking restart on every
 * repeat (measured in the live Player and in the exported MP4: evidence/browsers/live-audio-before-loopfix).
 */
import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { PersonalizationComposition } from '../PersonalizationComposition'
import { createDefaultPreviewSettings } from '../presets'
import { newAudioTrack, trackGainAt } from '../audioMix'
import type { PreviewInputProps } from '../types'

type AudioProps = { src: string; loop?: boolean; loopVolumeCurveBehavior?: string; volume?: (f: number) => number }
const seen: AudioProps[] = []
vi.mock('@remotion/media', () => ({
  Video: () => <div />,
  Audio: (p: AudioProps) => { seen.push(p); return <div data-testid="media-audio" /> },
}))
vi.mock('remotion', async () => ({
  AbsoluteFill: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  Img: ({ src }: { src: string }) => <img src={src} alt="" />,
  Sequence: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  Internals: { SequenceManager: { Provider: ({ children }: { children?: React.ReactNode }) => <>{children}</> } },
  useDelayRender: () => ({ delayRender: () => 1, continueRender: () => undefined }),
  useCurrentFrame: () => 30,
  useVideoConfig: () => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 300 }),
  interpolate: (_i: number, _r: number[], out: number[]) => out[out.length - 1] ?? 1,
  spring: () => 1,
  Easing: (await vi.importActual<typeof import('remotion')>('remotion')).Easing,
}))

function props(loop: boolean): PreviewInputProps {
  const settings = { ...createDefaultPreviewSettings(), fps: 30, durationInFrames: 300 }
  const track = newAudioTrack({ id: 'm', url: 'https://x/music.wav', name: 'm', kind: 'music', volume: 0.8, fadeIn: 1.5, fadeOut: 1.5, loop })
  return { videoUrl: null, posterUrl: null, isImageSource: true, audioUrl: null, settings: { ...settings, audioTracks: [track] }, brand: { businessName: 'A', headline: 'B', offer: '', cta: '', phone: '', website: '', logoUrl: null, productUrl: null, serviceUrl: null } } as unknown as PreviewInputProps
}
function mount(p: PreviewInputProps) {
  seen.length = 0
  const c = document.createElement('div'); document.body.appendChild(c)
  act(() => { createRoot(c).render(<PersonalizationComposition {...p} />) })
}

describe('looped audio track volume curve', () => {
  it('asks Remotion to extend the curve across loop passes, and the callback follows the track timeline', () => {
    const p = props(true)
    mount(p)
    const a = seen.find((x) => x.src.includes('music.wav'))!
    expect(a.loop).toBe(true)
    expect(a.loopVolumeCurveBehavior).toBe('extend')
    const track = p.settings.audioTracks![0]
    // frame 150 (5 s, long after the 4 s file looped) must be the plateau, not a restarted fade-in
    expect(a.volume!(150)).toBeCloseTo(trackGainAt(track, 150, 30, 300), 10)
    expect(a.volume!(150)).toBeCloseTo(0.8, 10)
    expect(a.volume!(0)).toBe(0)
  })
})
