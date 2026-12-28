import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ImageCollage } from '../StyledBusinessImage'
import { ROUNDED_RECT_DEFAULT } from '../imageStyle'

const base = { ...ROUNDED_RECT_DEFAULT, fit: 'cover' as const }
const props = { urls: ['a.png', 'b.png', 'c.png'], boxWidth: 600, boxHeight: 600, compHeight: 1080, brand: { primary: '#000', accent: '#fff' } }

describe('collage tile focal point', () => {
  it('places each tile picture explicitly when its aspect is known (the export ignores object-position)', () => {
    const html = renderToStaticMarkup(<ImageCollage {...props} imageStyle={{ ...base, cropX: 0, cropY: 0.5 }} aspects={[1.5, 1.5, 1.5]} />)
    expect(html).toContain('data-styled-image="tile-placed"')
    expect(html).toContain('left:0%')
    expect(html).not.toContain('object-position')
  })
  it('moves the picture with cropX', () => {
    const left = renderToStaticMarkup(<ImageCollage {...props} imageStyle={{ ...base, cropX: 0, cropY: 0.5 }} aspects={[3, 3, 3]} />)
    const right = renderToStaticMarkup(<ImageCollage {...props} imageStyle={{ ...base, cropX: 1, cropY: 0.5 }} aspects={[3, 3, 3]} />)
    expect(left).not.toEqual(right)
  })
  it('keeps the old object-position path without aspects (saved projects render as before)', () => {
    const html = renderToStaticMarkup(<ImageCollage {...props} imageStyle={{ ...base, cropX: 0.2 }} />)
    expect(html).not.toContain('tile-placed')
    expect(html).toContain('object-position')
  })
})
