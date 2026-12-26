// @vitest-environment jsdom
import React, { act } from 'react'
import { describe, it, expect, vi, afterEach, beforeAll } from 'vitest'
import { createRoot } from 'react-dom/client'
import { SevereExportWarning, issueHasSafeFix } from '../SevereExportWarning'
import type { QualityIssue } from '../../preview/placement'

beforeAll(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true })
const mounted: { root: ReturnType<typeof createRoot>; el: HTMLElement }[] = []
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

const fixable: QualityIssue = { code: 'low-contrast', severity: 'adjust', layerId: 'headline', fixable: true, message: 'Headline is hard to read.' }
const unfixable: QualityIssue = { code: 'missing-glyphs', severity: 'adjust', layerId: 'headline', fixable: false, message: 'Text has 3 characters the font cannot draw.' }

function mount(severe: QualityIssue[], applyAllSafe = vi.fn(), canFix: (i: QualityIssue) => boolean = () => false) {
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  const anyway = vi.fn()
  act(() => { root.render(<SevereExportWarning testIdPrefix="t" severe={severe} quality={{ applyAllSafe, canFixIssue: canFix }} onRenderAnyway={anyway} />) })
  return { el, applyAllSafe, anyway, root }
}
const q = (el: HTMLElement, id: string) => el.querySelector(`[data-testid="t-${id}"]`) as HTMLElement | null

describe('SevereExportWarning', () => {
  it('Apply all stays open and names the unfixable severe issue', () => {
    const { el, applyAllSafe } = mount([fixable, unfixable])
    expect(q(el, 'severe-unfixable')).toBeNull()
    act(() => q(el, 'severe-fix')!.click())
    expect(applyAllSafe).toHaveBeenCalledTimes(1)
    expect(q(el, 'severe-warning')).not.toBeNull()
    const note = q(el, 'severe-unfixable')!
    expect(note.textContent).toContain('1 of 2 could not be fixed automatically')
    expect(note.textContent).toContain('3 characters the font cannot draw')
    expect(note.textContent).not.toContain('hard to read')
  })

  it('marks which listed issues have no safe correction, and keeps Render anyway', () => {
    const { el, anyway } = mount([fixable, unfixable])
    const rows = Array.from(el.querySelectorAll('[data-testid="t-severe-issue"]'))
    expect(rows.map((r) => r.getAttribute('data-unfixable'))).toEqual([null, 'true'])
    act(() => q(el, 'severe-anyway')!.click())
    expect(anyway).toHaveBeenCalledTimes(1)
  })

  it('does not show the unfixable note when everything had a safe correction', () => {
    const { el } = mount([fixable])
    act(() => q(el, 'severe-fix')!.click())
    expect(q(el, 'severe-unfixable')).toBeNull()
  })

  it('issueHasSafeFix needs a layer and either fixable or canFixIssue', () => {
    expect(issueHasSafeFix({ ...fixable, layerId: undefined }, { canFixIssue: () => true })).toBe(false)
    expect(issueHasSafeFix(unfixable, { canFixIssue: () => true })).toBe(true)
    expect(issueHasSafeFix(unfixable, { canFixIssue: () => false })).toBe(false)
  })
})
