import React from 'react'
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// Real decoding needs a browser; here a picture "loads" when its address contains "ok" and fails otherwise.
vi.mock('../designerAssets', async (orig) => {
  const real = await orig<typeof import('../designerAssets')>()
  return {
    ...real,
    loadImage: vi.fn(async (src: string) => { if (!/ok/.test(src)) throw new Error('blocked'); const c = document.createElement('canvas'); c.width = 400; c.height = 300; return c as unknown as HTMLImageElement }),
  }
})
import PersonalizePanel from '../PersonalizePanel'
import { brandToThumbData } from '../personalized'

const measure = (t: string, f: string) => t.length * Number(/(\d+)px/.exec(f)?.[1] ?? 16) * 0.55

describe('brandToThumbData (Personalization Modal brand block)', () => {
  it('maps what is there and nothing else', () => {
    const d = brandToThumbData({ businessName: ' Nair Dental ', headline: 'Smile more', offer: 'Free consult', cta: 'Book now', website: 'https://www.nairdental.com/x', logoUrl: 'https://cdn.example/logo-ok.png', productUrl: null, serviceUrl: 'https://cdn.example/svc-ok.jpg' })
    expect(d).toMatchObject({ businessName: 'Nair Dental', headline: 'Smile more', offer: 'Free consult', cta: 'Book now', domain: 'nairdental.com', logoUrl: 'https://cdn.example/logo-ok.png', serviceUrls: ['https://cdn.example/svc-ok.jpg'] })
    expect(d.productUrls).toBeUndefined()
    expect(d.firstName).toBeUndefined()
  })
  it('drops unsafe picture addresses and a headline that is just the button text; empty in, empty out', () => {
    const d = brandToThumbData({ headline: 'Book now', cta: 'Book now', logoUrl: 'javascript:alert(1)', productUrl: 'http://insecure.example/p.jpg', websiteShotUrl: 'file:///etc/passwd' })
    expect(d.logoUrl).toBeUndefined(); expect(d.productUrls).toBeUndefined(); expect(d.screenshotUrl).toBeUndefined(); expect(d.headline).toBeUndefined()
    expect(brandToThumbData(null)).toEqual({}); expect(brandToThumbData({})).toEqual({})
  })
})

describe('Personalize panel starts from the business', () => {
  it('fills the fields and loads the business pictures; one that cannot load is named', async () => {
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={() => {}}
      initialData={{ businessName: 'Nair Dental', website: 'https://nairdental.com', offer: 'Free consult', logoUrl: 'https://cdn.example/logo-ok.png', screenshotUrl: 'https://cdn.example/site-blocked.png', serviceUrls: ['https://cdn.example/svc-ok.jpg'] }} />)
    fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
    expect((screen.getByRole('textbox', { name: /Business name/ }) as HTMLInputElement).value).toBe('Nair Dental')
    expect((screen.getByRole('textbox', { name: /Offer/ }) as HTMLInputElement).value).toBe('Free consult')
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/website screenshot could not be loaded/))
    expect(screen.getByRole('alert').textContent).not.toMatch(/logo|business photo/)
  })
  it('applies a template with the business logo that came with it', async () => {
    const onApply = vi.fn()
    render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply}
      initialData={{ firstName: 'Priya', businessName: 'Nair Dental', logoUrl: 'https://cdn.example/logo-ok.png' }} />)
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    await new Promise((r) => setTimeout(r, 30))
    fireEvent.click(screen.getAllByLabelText('Use Brand spotlight')[0])
    const [project] = onApply.mock.calls[0]
    expect(project.layers.some((l: any) => l.kind === 'image' && l.src === 'https://cdn.example/logo-ok.png')).toBe(true)
  })
})
