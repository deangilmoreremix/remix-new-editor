// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { HelpDrawer, costOf, groupFeatures } from '../HelpDrawer'
import { MODAL_FEATURES } from '../../../help/modalFeatures.js'

afterEach(cleanup)

const open = (props: Partial<React.ComponentProps<typeof HelpDrawer>> = {}) =>
  render(<HelpDrawer open onClose={() => {}} currentStep={1} inAdvanced={false} onShow={() => {}} {...props} />)

describe('HelpDrawer', () => {
  it('renders nothing while closed', () => {
    render(<HelpDrawer open={false} onClose={() => {}} currentStep={1} inAdvanced={false} onShow={() => {}} />)
    expect(screen.queryByTestId('pz-help-drawer')).toBeNull()
  })

  it('lists every feature in the inventory, once, with its name and what it does', () => {
    open()
    const listed = screen.getAllByTestId('pz-help-feature')
    const inSections = (MODAL_FEATURES as { area: string }[]).filter((r) => ['step1', 'step2', 'step3', 'step4', 'result', 'advanced', 'editor', 'header'].includes(r.area))
    expect(listed.length).toBe(inSections.length)
    expect(screen.getByText('Search by name and location')).toBeTruthy()
  })

  it('opens on the section for the step the person is on', () => {
    open({ currentStep: 3 })
    expect(screen.getAllByRole('heading', { level: 3 })[0].textContent).toMatch(/Step 3/)
  })

  it('filters by what is typed and says when nothing matches', () => {
    open()
    const box = screen.getByLabelText('Search features')
    fireEvent.change(box, { target: { value: 'captions' } })
    expect(screen.getAllByTestId('pz-help-feature').length).toBeGreaterThan(0)
    expect(screen.getAllByTestId('pz-help-feature').length).toBeLessThan(MODAL_FEATURES.length)
    fireEvent.change(box, { target: { value: 'zzzz-no-such-feature' } })
    expect(screen.queryAllByTestId('pz-help-feature').length).toBe(0)
    expect(screen.getByText(/Nothing matches/)).toBeTruthy()
  })

  it('jumps to a step or to Advanced Editing with Show me', () => {
    const onShow = vi.fn()
    open({ onShow })
    fireEvent.click(screen.getByTestId('pz-help-show-step2'))
    expect(onShow).toHaveBeenCalledWith({ step: 2, advanced: undefined })
    fireEvent.click(screen.getByTestId('pz-help-show-advanced'))
    expect(onShow).toHaveBeenLastCalledWith({ step: undefined, advanced: true })
  })

  it('closes with Escape and the close button', () => {
    const onClose = vi.fn()
    open({ onClose })
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(screen.getByLabelText('Close help'))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})

describe('help drawer copy', () => {
  it('states cost from the description', () => {
    expect(costOf({ summary: 'Erase logos.', what: 'Uses your account credits.' })).toBe('credits')
    expect(costOf({ summary: 'Runs here.', what: 'Free, on this device.' })).toBe('free')
    expect(costOf({ summary: 'Do a thing.', what: 'Plain.' })).toBeNull()
  })
  it('drops sections with no matching rows', () => {
    const rows = (MODAL_FEATURES as never[])
    expect(groupFeatures(rows, 'remove branding').every((s) => s.rows.length > 0)).toBe(true)
  })
})
