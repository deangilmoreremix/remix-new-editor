import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import { TypewriterSubtitle } from '../_upstream/rve-typewriter-subtitle/TypewriterSubtitle'
import { LogoTypewriter } from '../_upstream/rve-logo-typewriter/LogoTypewriter'
import { WaveText, defaultWaveTextProps } from '../_upstream/wave-text/WaveText'
import { BubblePopText } from '../_upstream/rve-bubble-pop-text/BubblePopText'
import { AnimatedText } from '../_upstream/rve-animated-text/AnimatedText'
import { PoppingText } from '../_upstream/rve-popping-text/PoppingText'
import { PulsingText } from '../_upstream/rve-pulsing-text/PulsingText'
import { ScrambleText, defaultScrambleTextProps } from '../_upstream/scramble-text/ScrambleText'
import { SocialReel, defaultSocialReelProps } from '../_upstream/social-reel/SocialReel'
import { truncateText } from '../designs/shared'
import { firstGrapheme, takeGraphemes } from '../../preview/textUnits'

const stage = vi.hoisted(() => ({ frame: 0 }))
vi.mock('remotion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('remotion')>()
  return { ...actual, Sequence: ({ children }: { children?: React.ReactNode }) => <>{children}</>, useCurrentFrame: () => stage.frame, useVideoConfig: () => ({ width: 1920, height: 1080, fps: 30, durationInFrames: 300 }) }
})

const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'
const TEXT = `a${FAMILY}e\u0301\u{1F1EF}\u{1F1F5}\u2764\uFE0Fz`
const GRAPHEMES = ['a', FAMILY, 'e\u0301', '\u{1F1EF}\u{1F1F5}', '\u2764\uFE0F', 'z']

const lone = (s: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s)

describe('grapheme helpers', () => {
  it('firstGrapheme / takeGraphemes never cut a cluster', () => {
    expect(firstGrapheme(`${FAMILY}x`)).toBe(FAMILY)
    expect(firstGrapheme('')).toBe('')
    expect(takeGraphemes(TEXT, 3)).toBe(`a${FAMILY}e\u0301`)
    expect(lone(takeGraphemes('\u{1F600}\u{1F600}', 1))).toBe(false)
  })
  it('truncateText keeps whole emoji and marks', () => {
    const out = truncateText('\u{1F600}\u{1F600}\u{1F600}\u{1F600}\u{1F600}', 3)
    expect(out).toBe('\u{1F600}\u{1F600}…')
    expect(lone(out)).toBe(false)
    expect(truncateText('hello world', 6)).toBe('hello…')
  })
})

describe('upstream typewriters are grapheme aware (final52)', () => {
  it('TypewriterSubtitle: one span per grapheme at every frame, whole text at the end', () => {
    for (let f = 0; f <= 20; f++) {
      stage.frame = f
      const { container, unmount } = render(<TypewriterSubtitle text={TEXT} typingFrames={12} />)
      const spans = Array.from(container.querySelectorAll('div > span')).slice(0, -1).map((s) => s.textContent ?? '')
      expect(spans.some(lone)).toBe(false)
      expect(spans).toEqual(GRAPHEMES.slice(0, spans.length))
      if (f >= 12) expect(spans).toEqual(GRAPHEMES)
      unmount()
    }
  })
  it('LogoTypewriter: the typed text is always a whole-grapheme prefix', () => {
    const seen = new Set<string>()
    for (let f = 0; f <= 80; f++) {
      stage.frame = f
      const { container, unmount } = render(<LogoTypewriter text={TEXT} />)
      const typed = (container.querySelector('span[style*="white-space: pre"]')?.textContent ?? '')
      expect(lone(typed)).toBe(false)
      expect(GRAPHEMES.map((_, n) => GRAPHEMES.slice(0, n).join('')).includes(typed) || typed === TEXT).toBe(true)
      seen.add(typed)
      unmount()
    }
    expect(seen.has(TEXT)).toBe(true)
  })
})

describe('per-character upstream text effects keep emoji whole (final52)', () => {
  const cases: [string, React.ComponentType<{ text?: string }>][] = [
    ['wave-text', (p) => <WaveText {...defaultWaveTextProps} {...p} />], ['bubble-pop-text', BubblePopText], ['animated-text', AnimatedText],
    ['popping-text', PoppingText], ['pulsing-text', PulsingText],
  ]
  it.each(cases)('%s: no lone surrogate, the family emoji is one unit', (_id, Comp) => {
    stage.frame = 60
    const { container } = render(<Comp text={TEXT} />)
    expect(lone(container.textContent ?? '')).toBe(false)
    const units = Array.from(container.querySelectorAll('span, div')).map((e) => e.textContent)
    expect(units).toContain(FAMILY)
  })
  it('scramble-text: resolved text has no lone surrogate at the end', () => {
    stage.frame = 140
    const { container } = render(<ScrambleText {...defaultScrambleTextProps} text={TEXT} />)
    expect(lone(container.textContent ?? '')).toBe(false)
  })
  it('social-reel: the avatar monogram is the first grapheme, never half an emoji', () => {
    stage.frame = 30
    const monogram = (name: string) => {
      const { container, unmount } = render(<SocialReel {...defaultSocialReelProps} brandName={name} />)
      const found = Array.from(container.querySelectorAll('div')).find((d) => d.children.length === 0 && d.textContent !== '' && (d.textContent ?? '') === (d.textContent ?? '').toUpperCase() && [...(d.textContent ?? '')].length <= 7 && d.style.fontSize === '24px')
      const text = found?.textContent ?? ''
      unmount()
      return text
    }
    expect(monogram('Streamly')).toBe('S')
    const family = monogram(`${FAMILY} Studio`)
    expect(family).toBe(FAMILY)
    expect(lone(family)).toBe(false)
    expect(monogram('\u{1F680}Rocket')).toBe('\u{1F680}')
    expect(monogram('e\u0301cole')).toBe('E\u0301')
  })
})
