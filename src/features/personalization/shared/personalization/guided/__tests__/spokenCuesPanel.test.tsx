// @vitest-environment jsdom
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { SpokenCuesPanel } from '../SpokenCuesPanel'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { defaultShape } from '../../preview/shapes'
import { defaultVideoLayer } from '../../preview/videoLayers'
import type { PreviewSettings } from '../../preview/types'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
afterEach(cleanup)

const WORDS = ['Welcome', 'to', 'our', 'clinic', 'The', 'plan', 'costs', 'forty', 'nine', 'dollars', 'see', 'the', 'live', 'demo'].map((word, i) => ({ word, startSec: 0.3 + i * 0.2, endSec: 0.8 + i * 0.2 }))
let latest: PreviewSettings

function Harness({ withSpeech = true }: { withSpeech?: boolean }): React.JSX.Element {
  const [s, setS] = useState<PreviewSettings>(() => ({
    ...createDefaultPreviewSettings(),
    shapes: [defaultShape('rect', 'shape-1')],
    videoLayers: [defaultVideoLayer('video-1', 'Demo', '/demo.mp4')],
    audioTracks: withSpeech ? [{ id: 't1', url: 'blob:x', name: 'Voice', kind: 'voiceover', volume: 1, fadeIn: 0, fadeOut: 0, start: 0, trimStart: 0, muted: false, speech: { language: 'en', script: '', source: 'native', verified: true, confidence: 0.9, words: WORDS } }] : [],
  } as PreviewSettings))
  latest = s
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({
    previewSettings: s,
    updatePreviewComposition: (p: Partial<PreviewSettings>) => setS((x) => ({ ...x, ...p })),
    updatePreviewLayer: (id: string, patch: object) => setS((x) => ({ ...x, layers: x.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),
  }) as unknown as ReturnType<typeof useDemoPersonalize>)
  return <SpokenCuesPanel />
}

describe('Show when spoken panel', () => {
  it('adds a price cue, shows its time and the offset, and writes the layer start frame', () => {
    render(<Harness />)
    fireEvent.change(screen.getByTestId('spoken-cue-phrase'), { target: { value: 'forty nine' } })
    act(() => { fireEvent.click(screen.getByTestId('spoken-cue-add')) })
    const row = screen.getByTestId('spoken-cue-row')
    expect(within(row).getByTestId('spoken-cue-time').textContent).toMatch(/appears at/)
    const target = latest.spokenCues?.[0].targetId
    expect(latest.spokenCues).toHaveLength(1)
    expect(latest.layers.find((l) => l.id === target)?.startFrame).toBeGreaterThan(0)
  })

  it('adds a clip cue and a shape cue, nudges one by 400 ms, and removes one', () => {
    render(<Harness />)
    const add = (kind: string, phrase: string) => {
      fireEvent.change(screen.getByTestId('spoken-cue-kind'), { target: { value: kind } })
      fireEvent.change(screen.getByTestId('spoken-cue-phrase'), { target: { value: phrase } })
      act(() => { fireEvent.click(screen.getByTestId('spoken-cue-add')) })
    }
    add('productDemo', 'live demo')
    add('motionGraphic', 'costs')
    expect(screen.getAllByTestId('spoken-cue-row')).toHaveLength(2)
    const before = latest.videoLayers?.[0].startFrame ?? 0
    expect(before).toBeGreaterThan(0)
    const rows = screen.getAllByTestId('spoken-cue-row')
    act(() => { const o = within(rows[0]).getByTestId('spoken-cue-offset'); fireEvent.change(o, { target: { value: '400' } }); fireEvent.blur(o) })
    const after = latest.videoLayers?.[0].startFrame
    expect(after).toBeGreaterThan(before)
    act(() => { fireEvent.click(within(screen.getAllByTestId('spoken-cue-row')[1]).getByTestId('spoken-cue-remove')) })
    expect(screen.getAllByTestId('spoken-cue-row')).toHaveLength(1)
  })

  it('asks for a voiceover first when the video has none', () => {
    render(<Harness withSpeech={false} />)
    fireEvent.change(screen.getByTestId('spoken-cue-phrase'), { target: { value: 'forty nine' } })
    act(() => { fireEvent.click(screen.getByTestId('spoken-cue-add')) })
    expect(screen.getByTestId('spoken-cue-note').textContent).toMatch(/voiceover/i)
  })
})
