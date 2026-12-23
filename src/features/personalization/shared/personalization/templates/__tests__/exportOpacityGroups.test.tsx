import React from 'react'
import { describe, expect, it, afterEach } from 'vitest'
import { markFadedElements, GROUP_MARKER_ATTRIBUTE, OPACITY_GROUPS_OPT_OUT } from '../designs/webExportCompat/ExportOpacityGroups'

let host: HTMLElement | null = null
afterEach(() => { host?.remove(); host = null })
const mount = (html: string) => { host = document.createElement('div'); host.innerHTML = html; document.body.appendChild(host); return host }

describe('ExportOpacityGroups.markFadedElements (export-only group compositing)', () => {
  it('appends one multiply marker to every element whose opacity is below 1, and none to opaque ones', () => {
    const root = mount('<div style="opacity:0.5"><span style="opacity:0.8">a</span><b style="opacity:1">b</b><p>c</p></div>')
    const n = markFadedElements(root)
    expect(n).toBe(2)
    expect(root.querySelectorAll(`[${GROUP_MARKER_ATTRIBUTE}]`)).toHaveLength(2)
    const m = root.querySelector(`[${GROUP_MARKER_ATTRIBUTE}]`) as HTMLElement
    expect(m.tagName).toBe('I')
    expect(m.style.mixBlendMode).toBe('multiply')
    expect(m.style.width).toBe('1px')
  })
  it('is idempotent and respects an explicit ExportGroupMarker', () => {
    const root = mount('<div style="opacity:0.4"></div><div style="opacity:0.4"><div data-export-group-marker></div></div>')
    expect(markFadedElements(root)).toBe(1)
    expect(markFadedElements(root)).toBe(0)
  })
  it('does not mark replaced / graphic elements and counts the root itself', () => {
    const root = mount('<svg style="opacity:.5"><rect style="opacity:.5"/></svg><img style="opacity:.5"/><canvas style="opacity:.5"></canvas>')
    expect(markFadedElements(root)).toBe(0)
    const faded = document.createElement('div'); faded.style.opacity = '0.3'; document.body.appendChild(faded)
    expect(markFadedElements(faded)).toBe(1)
    faded.remove()
  })
  it('lists the designs that keep the renderer opacity (measured regressions)', () => {
    expect([...OPACITY_GROUPS_OPT_OUT].sort()).toEqual(['lower-third', 'promo-cta'])
  })
})
