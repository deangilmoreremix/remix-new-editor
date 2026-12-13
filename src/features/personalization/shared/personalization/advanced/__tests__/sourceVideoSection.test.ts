import { describe, expect, it } from 'vitest'
import { ADVANCED_SECTIONS, SECTION_LOCATION, SECTION_TAB } from '../AdvancedWorkspace'

describe('Advanced mode: Source video section', () => {
  it('is a pill of the Create tab, before Overlays', () => {
    const ids = ADVANCED_SECTIONS.create.map((s) => s.id)
    expect(ids.slice(0, 2)).toEqual(['video', 'overlays'])
    expect(ADVANCED_SECTIONS.create[0].label).toBe('Source video')
  })
  it('can be jumped to by id', () => {
    expect(SECTION_LOCATION['pz-source-video']).toEqual({ tab: 'create', section: 'video' })
    expect(SECTION_TAB['pz-source-video']).toBe('create')
  })
  it('keeps every other Create section', () => {
    expect(ADVANCED_SECTIONS.create.map((s) => s.id)).toEqual(['video', 'overlays', 'prompt', 'output'])
  })
})
