import { describe, it, expect } from 'vitest'
import { createProject, designChecks, makeShapeLayer, makeTextLayer } from '../model'
import { heuristicMeasure } from '../personalized'

/** Text is judged against what is really drawn under it: its own card or panel first, then the page. */
const textOn = (textColor: string, cardFill: string | null, page = '#ffffff') => {
  const p = createProject(1280, 720, { mode: 'solid', color: page })
  if (cardFill) {
    const card = { ...makeShapeLayer(p, 'rect'), x: 100, y: 100, w: 600, h: 300, fill: cardFill }
    p.layers.push(card)
  }
  p.layers.push({ ...makeTextLayer(p, 'headline', 'Hello'), x: 150, y: 150, w: 400, h: 120, color: textColor, strokeWidth: 0 })
  return designChecks(p, heuristicMeasure).filter((w) => w.id === 'low-contrast')
}

describe('contrast is judged against the card under the text', () => {
  it('does not flag dark text on a white card that sits on a dark page', () => {
    expect(textOn('#111827', '#ffffff', '#111827')).toHaveLength(0)
  })
  it('does not flag white text on a dark card that sits on a white page', () => {
    expect(textOn('#ffffff', '#0f172a', '#ffffff')).toHaveLength(0)
  })
  it('still flags text that really is hard to read on its card', () => {
    expect(textOn('#e5e7eb', '#ffffff', '#0f172a')).toHaveLength(1)
  })
  it('reads a nearly opaque rgba panel, ignores a see-through one', () => {
    expect(textOn('#ffffff', 'rgba(255,255,255,0.94)', '#0f172a')).toHaveLength(1)
    expect(textOn('#ffffff', 'rgba(0,0,0,0.3)', '#0f172a')).toHaveLength(0)
  })
  it('falls back to the page colour when nothing is drawn under the text', () => {
    expect(textOn('#e5e7eb', null, '#ffffff')).toHaveLength(1)
    expect(textOn('#111827', null, '#ffffff')).toHaveLength(0)
  })
})
