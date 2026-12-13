// @vitest-environment jsdom
import { describe, it, expect, vi, beforeAll } from 'vitest'
import React, { act, useContext } from 'react'
import { createRoot } from 'react-dom/client'
import { SocialPublishProvider, SocialPublishContext } from '../SocialPublishProvider'

const nav = vi.hoisted(() => ({ goTo: vi.fn() }))
vi.mock('../../../../lib/routeUrl.js', async () => ({ ...(await vi.importActual<any>('../../../../lib/routeUrl.js')), goTo: nav.goTo }))

beforeAll(() => {
  ;(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true
})

// DemoPersonalizeProvider.publish() hands a finished video to this context exactly like the probe below.
function Probe() {
  const ctx = useContext(SocialPublishContext)
  return (
    <button
      onClick={() =>
        ctx?.openPublish({ mediaUrl: 'https://cdn.example.com/result.mp4', mediaType: 'video', title: 'Personalized content', caption: 'caption' })
      }
    >
      open
    </button>
  )
}

function mount(apiKey: string | null, onRequestApiKey = vi.fn()) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  act(() => {
    root.render(
      <SocialPublishProvider apiKey={apiKey} onRequestApiKey={onRequestApiKey}>
        <Probe />
      </SocialPublishProvider>,
    )
  })
  return { host, root, onRequestApiKey }
}

describe('SocialPublishProvider as wired into the personalization modal', () => {
  it('opens the multi-step publisher listing all eight networks for a finished video', () => {
    const { host } = mount('key')
    act(() => host.querySelector('button')!.click())
    const text = document.body.textContent || ''
    expect(text).toContain('Publish to social')
    for (const n of ['YouTube', 'Instagram', 'TikTok', 'Facebook', 'LinkedIn', 'Pinterest', 'Threads', 'X']) {
      expect(text).toContain(n)
    }
    for (const step of ['Write', 'Thumbnail', 'Destinations', 'Review & Publish']) expect(text).toContain(step)
    expect(text).toContain('https://cdn.example.com/result.mp4')
  })

  it('links to the scheduling calendar: closes the window and opens the Smart Video Scheduler', () => {
    document.body.innerHTML = ''
    nav.goTo.mockClear()
    const { host } = mount('key')
    act(() => host.querySelector('button')!.click())
    expect(document.body.textContent).toContain('Publish to social')
    const link = document.querySelector('button[data-action="open-calendar"]') as HTMLButtonElement
    expect(link).toBeTruthy()
    expect(link.textContent).toContain('Scheduled posts')
    act(() => link.click())
    expect(nav.goTo).toHaveBeenCalledWith('smart-video-scheduler')
    expect(document.body.textContent).not.toContain('Publish to social')
  })

  it('still opens without an API key (publishing itself is blocked later in Review)', () => {
    const { host } = mount(null)
    act(() => host.querySelector('button')!.click())
    expect(document.body.textContent).toContain('Publish to social')
  })

  it('carries the business from the Personalization Modal into the thumbnail designer\'s Personalize tab', async () => {
    document.body.innerHTML = '' // earlier tests leave their publishers mounted
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)
    function WithBusiness() {
      const ctx = useContext(SocialPublishContext)
      return <button data-testid="open-biz" onClick={() => ctx?.openPublish({ mediaUrl: 'https://cdn.example.com/result.png', mediaType: 'image', personalization: { businessName: 'Nair Dental', offer: 'Free first consult', cta: 'Book a call', website: 'https://nairdental.com', logoUrl: 'javascript:alert(1)' } })}>open</button>
    }
    act(() => { root.render(<SocialPublishProvider apiKey="key" onRequestApiKey={vi.fn()}><WithBusiness /></SocialPublishProvider>) })
    act(() => (document.querySelector('[data-testid="open-biz"]') as HTMLButtonElement).click())
    const next = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Continue')
    await act(async () => { next!.click() })
    const design = [...document.querySelectorAll('button')].find((b) => /Design this thumbnail/.test(b.textContent || ''))
    expect(design).toBeTruthy()
    await act(async () => { design!.click() })
    const tab = [...document.querySelectorAll('button')].find((b) => (b.textContent || '').trim() === 'Personalize')
    await act(async () => { tab!.click() })
    const biz = [...document.querySelectorAll('input')].find((i) => /Business name/i.test(i.closest('label')?.textContent || '')) as HTMLInputElement
    expect(biz.value).toBe('Nair Dental')
    const offer = [...document.querySelectorAll('input')].find((i) => /^Offer/i.test((i.closest('label')?.textContent || '').trim())) as HTMLInputElement
    expect(offer.value).toBe('Free first consult')
  })
})
