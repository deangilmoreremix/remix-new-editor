// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { FoundBusinessRow } from '../guided/FoundBusinessRow'

afterEach(cleanup)

describe('FoundBusinessRow', () => {
  it('shows the name, kind and place, the phone and website host, and one Use this button', () => {
    const onUse = vi.fn()
    render(<ul><FoundBusinessRow name="Riverside Tea" category="Cafe" place="Leeds, England" phone="0113 496 0000" website="https://www.riverside-tea.example/menu?x=1" ownership="independent" active={false} onUse={onUse} /></ul>)
    const row = screen.getByTestId('business-result')
    expect(within(row).getByText('Riverside Tea')).toBeTruthy()
    expect(within(row).getByText('Cafe · Leeds, England')).toBeTruthy()
    expect(within(row).getByText('0113 496 0000')).toBeTruthy()
    expect(within(row).getByText('riverside-tea.example')).toBeTruthy()
    expect(within(row).getAllByRole('button')).toHaveLength(1)
    fireEvent.click(within(row).getByRole('button', { name: 'Use this' }))
    expect(onUse).toHaveBeenCalledTimes(1)
  })

  it('says Selected for the chosen business and keeps the social-page note', () => {
    render(<ul><FoundBusinessRow name="Pop-up Bakes" socialOnly active onUse={vi.fn()} /></ul>)
    expect(screen.getByRole('button', { name: 'Selected' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText(/Social page only/)).toBeTruthy()
    expect(screen.getByText('PB')).toBeTruthy()
  })
})
