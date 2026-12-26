import { describe, it, expect } from 'vitest'
import '../../templates/catalog'
import { listRemotionDesignTemplates } from '../../templates/registry'
import { designFitsSlot } from '../DesignGallery'
import { DESIGN_CATEGORY_LABELS } from '../layerChanges'

describe('design selector rule (the audit "appears in the correct selector" check)', () => {
  const all = listRemotionDesignTemplates()
  it('the overlay selector lists every design except the full-screen scenes', () => {
    const shown = all.filter((d) => designFitsSlot(d, 'overlay'))
    expect(shown.every((d) => d.role !== 'scene')).toBe(true)
    expect(shown.length).toBe(all.filter((d) => d.role !== 'scene').length)
  })
  it('the intro and outro selectors list every design', () => {
    expect(all.filter((d) => designFitsSlot(d, 'intro')).length).toBe(all.length)
    expect(all.filter((d) => designFitsSlot(d, 'outro')).length).toBe(all.length)
  })
  it('every design category has a selector label', () => {
    for (const d of all) expect(DESIGN_CATEGORY_LABELS[d.category]).toBeTruthy()
  })
})
