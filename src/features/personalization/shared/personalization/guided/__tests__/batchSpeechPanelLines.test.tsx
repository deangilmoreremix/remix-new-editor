// @vitest-environment jsdom
/**
 * The batch speech panel offers the lines the saved contacts can actually speak, with how many can. Choosing a line fills the script box.
 * (In this app the records are the saved Lead Finder / Personalizer contacts, each with its own variables.)
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

const contacts = [
  { id: 'a', name: 'Zoe Zed', variables: { firstName: 'Zoe', businessName: 'Zed Plumbing', offer: '10% off first visit' } },
  { id: 'b', name: 'Pat Pine', variables: { firstName: 'Pat', businessName: 'Pine Dental' } },
]
const Z = 'https://zedplumbing.example/'
const businesses = [
  { id: 'b1', businessName: 'Pine Dental', name: 'Pat Pine', website: 'https://pinedental.example',
    savedProfile: { schemaVersion: 1, host: 'pinedental.example', savedAt: '2026-12-10T00:00:00Z', profile: { offers: [{ text: 'Free whitening', source_url: Z }], services: [{ name: 'Whitening', source_url: Z }], locations: [{ city: 'Denver', source_url: Z }] } } },
]
vi.mock('../../../../../../lib/contactStore.js', () => ({ listProfiles: () => contacts }))
vi.mock('../../clientProfile', () => ({ loadClients: () => businesses }))
vi.mock('../../localAI/voice/useLocalVoice', () => ({ useLocalVoice: () => ({ engine: null, state: { consent: true }, ensure: vi.fn() }) }))

import { BatchSpeechPanel } from '../BatchSpeechPanel'

let root: Root | null = null
let container: HTMLDivElement | null = null
afterEach(() => { act(() => root?.unmount()); container?.remove(); root = null; container = null })

async function render() {
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container)
  await act(async () => { root!.render(<BatchSpeechPanel defaultOpen />) })
  return container
}

describe('BatchSpeechPanel lines from saved contacts', () => {
  it('lists the lines the saved businesses can speak with how many can, and fills the script when one is chosen', async () => {
    const view = await render()
    expect(view.querySelector('[data-testid="batch-count"]')?.textContent).toMatch(/3 saved contacts/)
    const offer = view.querySelector('[data-testid="batch-line-offer"]') as HTMLButtonElement
    expect(offer.textContent).toMatch(/Offer · 2 of 3/)
    expect(view.querySelector('[data-testid="batch-line-intro"]')?.textContent).toMatch(/Introduction · 3 of 3/)
    expect(view.querySelector('[data-testid="batch-line-service"]')?.textContent).toMatch(/Service · 1 of 3/)
    await act(async () => { offer.click() })
    expect((view.querySelector('[data-testid="batch-script"]') as HTMLTextAreaElement).value).toBe('{{business_name}} is offering {{offer}}.')
    expect(view.querySelector('[data-testid="batch-count"]')?.textContent).toMatch(/1 lack a value this line uses and will fail/)
  })
})
