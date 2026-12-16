// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { FoundBusinessRow, hoursLabel } from '../guided/FoundBusinessRow'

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

  it('shows address, email, hours and profile links when the listing has them, and nothing extra when it does not', () => {
    const { rerender } = render(
      <ul>
        <FoundBusinessRow
          name="Riverside Tea" address="12 Mill Lane" email="hello@riverside-tea.example" openingHours="Mo-Fr 09:00-17:00; Sa 10:00-14:00"
          socialLinks={{ instagram: 'https://www.instagram.com/riversidetea', facebook: 'https://www.facebook.com/sharer/sharer.php?u=x' }}
          active={false} onUse={vi.fn()}
        />
      </ul>,
    )
    const row = screen.getByTestId('business-result')
    expect(within(row).getByTestId('business-address').textContent).toBe('12 Mill Lane')
    expect(within(row).getByText('hello@riverside-tea.example')).toBeTruthy()
    expect(within(row).getByTestId('business-hours').getAttribute('title')).toBe('Mo-Fr 09:00-17:00; Sa 10:00-14:00')
    // only a real profile address is drawn: the Instagram page, not the Facebook share link
    expect(row.querySelectorAll('a[href*="instagram.com"]')).toHaveLength(1)
    expect(row.querySelectorAll('a[href*="facebook.com"]')).toHaveLength(0)
    rerender(<ul><FoundBusinessRow name="Plain Co" active={false} onUse={vi.fn()} /></ul>)
    const plain = screen.getByTestId('business-result')
    expect(within(plain).queryByTestId('business-address')).toBeNull()
    expect(within(plain).queryByTestId('business-hours')).toBeNull()
    expect(plain.querySelectorAll('a')).toHaveLength(0)
  })

  it('writes hours as listed, with 24/7 in words and long text cut', () => {
    expect(hoursLabel('24/7')).toBe('Open 24/7')
    expect(hoursLabel('  Mo-Fr 09:00-17:00 ')).toBe('Mo-Fr 09:00-17:00')
    expect(hoursLabel('Mo-Fr 09:00-12:00,13:00-17:00; Sa 09:00-12:00; Su off')?.endsWith('…')).toBe(true)
    expect(hoursLabel('')).toBeUndefined()
  })
})
