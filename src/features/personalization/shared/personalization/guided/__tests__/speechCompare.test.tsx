// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { SpeechCompare } from '../SpeechCompare'
import type { CompareWindow } from '../../localAI/audio/personalizeSoundtrack'

const W: CompareWindow[] = [
  { variable: 'firstName', originalStart: 1, originalEnd: 2, personalizedStart: 1, personalizedEnd: 2.5 },
  { variable: 'businessName', originalStart: 5, originalEnd: 6, personalizedStart: 5.5, personalizedEnd: 7.5 },
]

const played: string[] = []
beforeEach(() => {
  played.length = 0
  const times = new WeakMap<HTMLMediaElement, number>()
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { configurable: true, get() { return times.get(this) ?? 0 }, set(v: number) { times.set(this, v) } })
  HTMLMediaElement.prototype.play = vi.fn(async function (this: HTMLMediaElement) { played.push(`play:${this.dataset.testid}@${this.currentTime.toFixed(2)}`) }) as never
  HTMLMediaElement.prototype.pause = vi.fn(function (this: HTMLMediaElement) { played.push(`pause:${this.dataset.testid}`) }) as never
})
afterEach(() => { cleanup(); vi.useRealTimers() })

const setup = () => {
  render(<SpeechCompare originalUrl="blob:a" personalizedUrl="blob:b" windows={W} labels={['John → Samantha', 'ABC → Zed Plumbing']} />)
  const a = screen.getByTestId('compare-original') as HTMLAudioElement, b = screen.getByTestId('compare-personalized') as HTMLAudioElement
  return { a, b }
}

describe('SpeechCompare', () => {
  it('starts on A (original) and shows both choices', () => {
    setup()
    expect(screen.getByTestId('compare-a').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('compare-b').getAttribute('aria-pressed')).toBe('false')
  })

  it('switching A/B keeps you on the same words: constant shift between replacements, proportional inside one', () => {
    const { a, b } = setup()
    a.currentTime = 3
    fireEvent.click(screen.getByTestId('compare-b'))
    expect(b.currentTime).toBeCloseTo(3.5)
    fireEvent.click(screen.getByTestId('compare-a'))
    expect(a.currentTime).toBeCloseTo(3)
    a.currentTime = 1.5 // halfway through the old name
    fireEvent.click(screen.getByTestId('compare-b'))
    expect(b.currentTime).toBeCloseTo(1.75) // halfway through the new one
  })

  it('keeps playing across a switch, pausing the other track', async () => {
    const { a } = setup()
    await act(async () => { fireEvent.click(screen.getByTestId('compare-play')) })
    a.currentTime = 3
    played.length = 0
    fireEvent.click(screen.getByTestId('compare-b'))
    expect(played).toEqual(['pause:compare-original', 'play:compare-personalized@3.50'])
    expect(screen.getByTestId('compare-play').textContent).toBe('Pause')
  })

  it('plays one replaced part: the original wording first, then the new one, with a little context', async () => {
    vi.useFakeTimers()
    setup()
    fireEvent.click(screen.getAllByTestId('compare-segment')[0])
    expect(played).toContain('play:compare-original@0.65') // 1.0 s minus 0.35 s of lead-in
    expect(screen.getByTestId('compare-status').textContent).toMatch(/John → Samantha/)
    expect(screen.getByTestId('compare-a').getAttribute('aria-pressed')).toBe('true')
    await act(async () => { await vi.advanceTimersByTimeAsync(1700) }) // original clip: 0.65 -> 2.35
    expect(played).toContain('pause:compare-original')
    await act(async () => { await vi.advanceTimersByTimeAsync(250) }) // a short gap
    expect(played).toContain('play:compare-personalized@0.65')
    expect(screen.getByTestId('compare-b').getAttribute('aria-pressed')).toBe('true')
    await act(async () => { await vi.advanceTimersByTimeAsync(2200) }) // personalized clip: 0.65 -> 2.85
    expect(played.at(-1)).toBe('pause:compare-personalized')
    expect(screen.queryByTestId('compare-status')).toBeNull()
  })

  it('shows the second replacement at its own place in each track', () => {
    vi.useFakeTimers()
    setup()
    fireEvent.click(screen.getAllByTestId('compare-segment')[1])
    expect(played).toContain('play:compare-original@4.65')
  })

  it('stops a running comparison', async () => {
    vi.useFakeTimers()
    setup()
    fireEvent.click(screen.getAllByTestId('compare-segment')[0])
    await act(async () => { fireEvent.click(screen.getByTestId('compare-stop')) })
    expect(screen.queryByTestId('compare-status')).toBeNull()
    expect(played.filter((x) => x.startsWith('pause')).length).toBeGreaterThanOrEqual(2)
  })

  it('says how much longer B is, and that switching keeps the same words', () => {
    setup()
    expect(screen.getByTestId('compare-drift').textContent).toMatch(/1\.50 s longer/)
    cleanup()
    render(<SpeechCompare originalUrl="a" personalizedUrl="b" windows={[{ variable: 'x', originalStart: 1, originalEnd: 2, personalizedStart: 1, personalizedEnd: 2 }]} />)
    expect(screen.queryByTestId('compare-drift')).toBeNull()
  })

  it('reads each track length when its metadata loads, and shows it (no crash from a deferred read of the event)', () => {
    const { a, b } = setup()
    Object.defineProperty(a, 'duration', { configurable: true, value: 5.22 })
    Object.defineProperty(b, 'duration', { configurable: true, value: 5.25 })
    fireEvent.loadedMetadata(a); fireEvent.loadedMetadata(b)
    expect(screen.getByTestId('compare-time').textContent).toMatch(/\/ 0:05\.2/)
    fireEvent.click(screen.getByTestId('compare-b'))
    expect(screen.getByTestId('compare-time').textContent).toMatch(/\/ 0:05\.2/)
  })

  it('scrubbing moves the active track', () => {
    const { a } = setup()
    fireEvent.change(screen.getByTestId('compare-scrub'), { target: { value: '2.5' } })
    expect(a.currentTime).toBeCloseTo(2.5)
  })
})
