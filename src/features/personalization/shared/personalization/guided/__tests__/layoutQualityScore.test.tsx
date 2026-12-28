// @vitest-environment jsdom
import React, { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createRoot } from 'react-dom/client'
import { LayoutQualityPanel } from '../LayoutQualityPanel'
import type { LayoutQualityState } from '../useLayoutQuality'
import type { QualityReport } from '../../preview/placement'
import { createLayer } from '../../preview/presets'

beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true })
const analysis = { protectedZones: 0, frameSamples: 0, subjectVerified: false, contrastVerified: false }
const layers = [{ ...createLayer('headline'), id: 'headline' }]
const issue = { code: 'text-too-small' as const, severity: 'adjust' as const, layerId: 'headline', fixable: false, message: 'Headline is drawn at 12 px.' }
const q = (r: Partial<QualityReport>, extra: Partial<LayoutQualityState> = {}): LayoutQualityState => ({
  report: { status: 'needs-adjustment', issues: [issue], blocksExport: false, notes: [], analysis, score: 90, ...r },
  sampling: 'idle', zones: [], rightsNeedConfirmation: false, profile: {} as never, canFixIssue: () => true, applyIssueFix: vi.fn(() => true),
  show: vi.fn(), applyRecommended: vi.fn(() => 0), restoreRecommended: vi.fn(() => 0), markSubject: vi.fn(), ...extra,
})
const mounted: { root: ReturnType<typeof createRoot>; el: HTMLElement }[] = []
function mount(state: LayoutQualityState, compact = false) {
  const el = document.createElement('div'); document.body.appendChild(el)
  const root = createRoot(el); mounted.push({ root, el })
  act(() => { root.render(<LayoutQualityPanel quality={state} layers={layers} compact={compact} />) })
  return el
}
afterEach(() => { for (const { root, el } of mounted.splice(0)) { act(() => root.unmount()); el.remove() } })

describe('layout quality score and corrections UI', () => {
  it('shows the 0-100 score in the bar and the panel', () => {
    const el = mount(q({}), true)
    expect(el.querySelector('[data-testid="layout-quality-bar-score"]')?.getAttribute('data-score')).toBe('90')
    act(() => { (el.querySelector('[data-testid="layout-quality-toggle"]') as HTMLElement).click() })
    expect(el.querySelector('[data-testid="layout-quality-score"]')?.textContent).toBe('Score 90/100')
  })
  it('shows an explanation and a suggested fix per issue, and Apply correction applies it', () => {
    const state = q({})
    const el = mount(state)
    expect(el.querySelector('[data-testid="layout-quality-help"]')?.textContent).toContain('Suggested fix')
    act(() => { (el.querySelector('[data-testid="layout-quality-fix-issue"]') as HTMLElement).click() })
    expect(state.applyIssueFix).toHaveBeenCalledWith(issue)
  })
  it('Apply all safe corrections calls applyAllSafe, and is absent without it', () => {
    const applyAllSafe = vi.fn(() => 1)
    const el = mount(q({}, { applyAllSafe }))
    act(() => { (el.querySelector('[data-testid="layout-quality-apply-safe"]') as HTMLElement).click() })
    expect(applyAllSafe).toHaveBeenCalledTimes(1)
    const bare = mount(q({}))
    expect(bare.querySelector('[data-testid="layout-quality-apply-safe"]')).toBeNull()
  })
  it('an old report without a score shows no score badge', () => {
    const el = mount(q({ score: undefined }), true)
    expect(el.querySelector('[data-testid="layout-quality-bar-score"]')).toBeNull()
  })
})
