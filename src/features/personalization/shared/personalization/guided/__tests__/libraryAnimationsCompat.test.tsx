// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
// First library card: fail; second: weak; third: verified; every other one: unchecked.
let n = 0
const seen = new Map<string, number>()
vi.mock('../../preview/libraryCompat', () => ({
  libraryCompat: (id: string) => {
    if (!seen.has(id)) seen.set(id, n++)
    const k = seen.get(id)!
    if (k === 0) return { status: 'fail', verified: false, note: 'it did not render.' }
    if (k === 1) return { status: 'weak', verified: false, note: 'edges differ.' }
    if (k === 2) return { status: 'verified', verified: true }
    return { status: 'unchecked', verified: false }
  },
  libraryCompatText: (c: { status: string; note?: string }) => (c.status === 'verified' ? '' : c.status === 'fail' ? `Cannot be added: ${c.note}` : c.status === 'weak' ? `Check the downloaded video: ${c.note}` : 'Not checked in a downloaded video. It may look different once exported.'),
}))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { LibraryAnimationsPanel } from '../LibraryAnimationsPanel'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('LibraryAnimationsPanel export-compatibility marks', () => {
  it('marks failed, weak and unchecked items honestly and blocks adding a failed one', async () => {
    vi.mocked(useDemoPersonalize).mockImplementation(() => ({
      previewSettings: createDefaultPreviewSettings(), addLibraryAnimation: vi.fn(async () => {}), removeLibraryAnimation: vi.fn(), updateLibraryAnimation: vi.fn(),
    }) as unknown as ReturnType<typeof useDemoPersonalize>)
    render(<LibraryAnimationsPanel />)
    await waitFor(() => expect(screen.getAllByTestId('library-card').length).toBeGreaterThan(4))
    const cards = screen.getAllByTestId('library-card')
    const by = (s: string) => cards.filter((c) => c.getAttribute('data-compat') === s)
    expect(by('fail').length).toBeGreaterThan(0)
    expect(by('weak').length).toBeGreaterThan(0)
    expect(by('unchecked').length).toBeGreaterThan(0)
    const failed = by('fail')[0]
    expect(failed.textContent).toMatch(/Cannot be added/)
    for (const b of failed.querySelectorAll('button')) if (/Add|Intro|Outro/i.test(b.textContent ?? '')) expect((b as HTMLButtonElement).disabled).toBe(true)
    expect(by('unchecked')[0].textContent).toMatch(/Not checked in a downloaded video/)
    expect(by('verified').every((c) => !/Not checked|Cannot be added|Check the downloaded/.test(c.textContent ?? ''))).toBe(true)
  })
})
