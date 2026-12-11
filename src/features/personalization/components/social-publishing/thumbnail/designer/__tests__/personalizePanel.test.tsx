import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import PersonalizePanel from '../PersonalizePanel'
import QualityPanel from '../QualityPanel'
import { compileThumbnail, TEMPLATES, SAMPLE_DATA } from '../personalized'

const measure = (t: string, f: string) => t.length * Number(/(\d+)px/.exec(f)?.[1] ?? 16) * 0.55

describe('Personalize panel', () => {
  it('lists all 30 templates, searches and filters them', () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    expect(screen.getAllByTestId(/^ptemplate-/).length).toBeGreaterThanOrEqual(30)
    fireEvent.change(screen.getByLabelText('Search templates'), { target: { value: 'qr scan' } })
    expect(screen.getByTestId('ptemplate-qr-card')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Search templates'), { target: { value: 'zzzz' } })
    expect(screen.getByText(/No template matches/)).toBeTruthy()
  })
  it('applies a template with the typed name, no tokens, and says what is missing', () => {
    const onApply = vi.fn()
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply} />)
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /First name/ }), { target: { value: 'Priya' } })
    fireEvent.change(screen.getByRole('textbox', { name: /Business name/ }), { target: { value: 'Nair Dental' } })
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    expect(onApply).toHaveBeenCalledTimes(1)
    const [project, info] = onApply.mock.calls[0]
    const texts = project.layers.filter((l: any) => l.kind === 'text').map((l: any) => l.text).join(' | ')
    expect(texts).toContain('Hi Priya!'); expect(texts).toContain('Nair Dental'); expect(texts).not.toMatch(/\{\{|Sample|Alex/)
    expect(project.layers.some((l: any) => /preview/i.test(l.name))).toBe(false)
    expect(info.missing).toContain('presenter')
    expect(screen.getByTestId('personalize-applied').textContent).toMatch(/presenter/)
  })
  it('never applies the sample prospect as if it were real', () => {
    const onApply = vi.fn()
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply} />)
    fireEvent.click(screen.getAllByLabelText('Use Website spotlight')[0])
    const texts = onApply.mock.calls[0][0].layers.filter((l: any) => l.kind === 'text').map((l: any) => l.text).join(' ')
    expect(texts).not.toMatch(/Alex|Sample Business|example\.com/)
  })
  it('applies no sample location or duration when nothing was entered', () => {
    const onApply = vi.fn()
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply} />)
    fireEvent.click(screen.getAllByLabelText('Use Real estate spotlight')[0])
    const [project, info] = onApply.mock.calls[0]
    const texts = project.layers.filter((l: any) => l.kind === 'text').map((l: any) => l.text).join(' | ')
    expect(texts).not.toMatch(/Austin|1:30/)
    expect(info.data.location).toBe('')
    expect(info.data.durationSeconds).toBeNull()
  })
  it('rejects a non-image upload with a clear message', async () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    const input = screen.getByLabelText('Upload website screenshot') as HTMLInputElement
    fireEvent.change(input, { target: { files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] } })
    expect((await screen.findByRole('alert')).textContent).toMatch(/PNG, JPEG or WebP/)
  })
})

describe('Personalize panel tabs', () => {
  it('links each tab to its panel and supports arrow keys, Home and End with a single tab stop', () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    const layouts = screen.getByRole('tab', { name: /Choose a layout/ })
    const details = screen.getByRole('tab', { name: /Contact details/ })
    for (const t of [layouts, details]) {
      const panel = document.getElementById(t.getAttribute('aria-controls') as string)
      expect(panel?.getAttribute('role')).toBe('tabpanel')
      expect(panel?.getAttribute('aria-labelledby')).toBe(t.id)
    }
    expect(layouts.tabIndex).toBe(0); expect(details.tabIndex).toBe(-1)
    fireEvent.keyDown(layouts, { key: 'ArrowRight' })
    expect(details.getAttribute('aria-selected')).toBe('true'); expect(details.tabIndex).toBe(0); expect(layouts.tabIndex).toBe(-1)
    expect(document.activeElement).toBe(details)
    fireEvent.keyDown(details, { key: 'Home' })
    expect(layouts.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(layouts, { key: 'End' })
    expect(details.getAttribute('aria-selected')).toBe('true')
  })
  it('gives two mounted panels different ids', () => {
    render(<><PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} /><PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} /></>)
    const ids = screen.getAllByRole('tab', { name: /Choose a layout/ }).map((t) => t.id)
    expect(new Set(ids).size).toBe(2)
  })
})

describe('Personalize panel focus', () => {
  it('moves focus to the tab it opens when an in-panel button switches views', async () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    const layouts = screen.getByRole('tab', { name: /Choose a layout/ })
    const details = screen.getByRole('tab', { name: /Contact details/ })
    fireEvent.click(screen.getByRole('button', { name: 'Add your contact' }))
    await waitFor(() => expect(document.activeElement).toBe(details))
    fireEvent.click(screen.getByRole('button', { name: 'Back to layouts' }))
    await waitFor(() => expect(document.activeElement).toBe(layouts))
  })
})

describe('Quality panel', () => {
  it('shows the score, unmeasured categories and the no-CTR disclaimer', () => {
    const p = compileThumbnail(TEMPLATES[0], { ...SAMPLE_DATA, isSample: false }, { width: 1280, height: 720, measure }).project
    render(<QualityPanel project={p} measure={measure} />)
    expect(screen.getByLabelText(/Design quality \d+ out of 100/)).toBeTruthy()
    expect(screen.getAllByText('not measured').length).toBeGreaterThan(0)
    expect(screen.getByText(/does not predict opens or clicks/)).toBeTruthy()
  })
  it('opens on the layouts, keeps the contact fields one tab away, and keeps what was typed when switching', () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    expect(screen.getByRole('tab', { name: /Choose a layout/ }).getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('template-scroll')).toBeTruthy()
    expect(screen.getAllByLabelText('Use Website spotlight')[0]).toBeTruthy()
    expect(screen.queryByRole('textbox', { name: /First name/ })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    fireEvent.change(screen.getByRole('textbox', { name: /First name/ }), { target: { value: 'Priya' } })
    fireEvent.click(screen.getByRole('tab', { name: /Choose a layout/ }))
    expect(screen.getByRole('tab', { name: /Contact details/ }).textContent).toMatch(/1 added/)
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    expect((screen.getByRole('textbox', { name: /First name/ }) as HTMLInputElement).value).toBe('Priya')
  })
  it('searching narrows the layouts and says how many match', () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}} />)
    fireEvent.change(screen.getByRole('textbox', { name: /Search/i }), { target: { value: 'restaurant' } })
    expect(screen.getByText(/matching layout/)).toBeTruthy()
    expect(screen.queryByText(/Suggested for this contact/)).toBeNull()
  })
})
