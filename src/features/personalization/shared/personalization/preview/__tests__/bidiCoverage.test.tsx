import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import React from 'react'
import { MotionText } from '../MotionText'
import { visualWordOrder } from '../OutlineStrokeUnderlay'
import { placeForOverrides } from '../studioBidi'
import type { FrameWord } from '../../captions/studioLayout'

const PDF = '\u202C', LRO = '\u202D', RLO = '\u202E'
const text = (c: HTMLElement) => c.textContent ?? ''

describe('visualWordOrder: words and spaces in screen order (final27)', () => {
  it('plain words keep their order, an RLO run reverses its words, an RTL paragraph reverses all', () => {
    expect(visualWordOrder(['a', 'b', 'c'], false)).toEqual([0, 1, 2])
    expect(visualWordOrder(['a', `${RLO}b`, `c${PDF}`, 'd'], false)).toEqual([0, 2, 1, 3])
    expect(visualWordOrder(['א', 'ב', 'ג'], true)).toEqual([2, 1, 0])
  })
  it('a line that starts inside an override takes the controls carried from the line before', () => {
    expect(visualWordOrder(['a', 'b', 'c'], false, RLO)).toEqual([2, 1, 0])
    expect(visualWordOrder(['a', 'b', 'c'], false, '')).toEqual([0, 1, 2])
  })
  it('with gaps, the space inside an override moves to the far edge of it', () => {
    const order = visualWordOrder(['x', `${RLO}y`, `z ${PDF}w`.split(' ')[0]], false, '', true)
    expect(order.filter((i) => i >= 0)).toEqual(visualWordOrder(['x', `${RLO}y`, 'z'], false, '', false))
    expect(order.length).toBe(5)
  })
})

describe('placeForOverrides: studio captions place the words themselves (final27)', () => {
  const w = (t: string, cx: number, cy = 50, width = 40): FrameWord => ({ text: t, width, cx, cy, scale: 1, rtl: false, box: null, color: '#fff', wipe: null, outlinePx: 0, outlineColor: null, spacingPx: 0, shadow: null })
  it('is null for a page without a forcing override (layout stays as it was)', () => {
    expect(placeForOverrides([w('one', 20), w('two', 70)], 60)).toBeNull()
    expect(placeForOverrides([w(`${LRO}one`, 20), w('two', 70)], 60)).toBeNull() // an LRO over plain Latin forces nothing
  })
  it('reverses the words of an RLO run, keeps the line edges and marks the forced words', () => {
    const words = [w('a', 20), w(`${RLO}b`, 70), w('c', 120), w(`d${PDF}`, 170), w('e', 220)]
    const p = placeForOverrides(words, 60)!
    expect(p).not.toBeNull()
    const visual = [...p.words.keys()].sort((x, y) => p.words[x].cx - p.words[y].cx).map((i) => p.words[i].text.replace(PDF, '').replace(RLO, ''))
    expect(visual).toEqual(['a', 'd', 'c', 'b', 'e'])
    expect(Math.min(...p.words.map((x) => x.cx - x.width / 2))).toBeCloseTo(0, 5)
    expect(Math.max(...p.words.map((x) => x.cx + x.width / 2))).toBeCloseTo(240, 5)
    expect(p.forcedWord).toEqual([false, true, true, true, false])
  })
  it('handles each wrapped line on its own and carries an open override onto the next line', () => {
    const words = [w(`${RLO}a`, 20, 50), w('b', 70, 50), w('c', 20, 110), w(`d${PDF}`, 70, 110), w('e', 120, 110)]
    const p = placeForOverrides(words, 60)!
    const line2 = [2, 3, 4].sort((x, y) => p.words[x].cx - p.words[y].cx).map((i) => p.words[i].text.replace(PDF, ''))
    // the override closes at "d": c and d are reversed, e stays after them
    expect(line2).toEqual(['d', 'c', 'e'])
    expect(p.words[0].cx).toBeGreaterThan(p.words[1].cx)
  })
})

describe('word / unit entrance keeps a forced direction (final27)', () => {
  const run = (rows: string[], mode: 'word' | 'char' | 'line', plain: boolean) => render(
    <MotionText lines={rows} rows mode={mode} frame={90} startFrame={0} fps={30} fontSizePx={40} plain={plain} animation="fade" />,
  )
  it('a row that starts inside an override begins with the control, in plain units only', () => {
    const rows = [`Save ${RLO}big deal`, 'now and then', `later${PDF} on`]
    const plain = run(rows, 'word', true).container
    const lines = [...plain.querySelectorAll('[data-testid="text-line"]')]
    expect(lines).toHaveLength(3)
    expect(text(lines[1] as HTMLElement).startsWith(RLO)).toBe(true)
    expect(text(lines[2] as HTMLElement).startsWith(RLO)).toBe(true)
    expect(text(lines[0] as HTMLElement).startsWith(RLO)).toBe(false)
    const atomic = run(rows, 'word', false).container
    expect([...atomic.querySelectorAll('[data-testid="text-line"]')].some((l) => text(l as HTMLElement).startsWith(RLO))).toBe(false)
  })
  it('text without an override is drawn exactly as before', () => {
    const rows = ['plain words here', 'and more']
    const a = run(rows, 'word', true).container
    expect(a.textContent).toBe('plain words hereand more')
  })
})
