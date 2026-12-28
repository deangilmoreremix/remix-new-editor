// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { FoundContentTabs } from '../guided/FoundContentTabs'
import { FoundBusinessCard } from '../guided/FoundBusinessCard'
import { DiscoveredAssetGrid, simpleTileFacts } from '../DiscoveredAssetGrid'
import { isAutoEligible, SIMPLE_AUTO_CATEGORIES } from '../backgroundRemoval/useAutoCutout'
import { requestFullscreenOnce, rememberFullscreenDeclined, resetFullscreenAsk, useFullscreenRequest } from '../modalFullscreen'
import { resetPlanSelection, getPlanSelection } from '../planUiStore'
import type { BeamBusinessProfile } from '../beamProfileContent'
import type { DiscoveredAsset } from '../types'

vi.mock('@bg0/browser', () => ({ removeBackground: vi.fn(), getBrowserCapabilities: vi.fn() }))

afterEach(() => { cleanup(); resetPlanSelection(); resetFullscreenAsk() })

const S = 'https://tea.example/'
const profile: BeamBusinessProfile = {
  name: 'Riverside Tea', about_text: 'A small tea shop.', about_source_url: 'https://tea.example/about',
  phone: { value: '555 0100', source_url: 'https://tea.example/contact' },
  products: [{ name: 'Green tea', price: '$5', source_url: S }],
  services: [{ name: 'Tea tasting', source_url: S }],
  offers: [{ text: '10% off', source_url: S, valid_until: '2099-01-01' }, { text: 'Old sale', source_url: S, valid_until: '2001-01-01' }],
  ctas: [{ text: 'Book now', url: 'https://tea.example/book?utm=1', source_url: S, intent: 'booking' }],
  testimonials: [{ text: 'Lovely', author: 'Sam', source_url: S }],
  faqs: [{ question: 'Open Sundays?', answer: 'Yes.', source_url: S }],
  brand: { primary_color: '#8B272D', palette: ['#DFBF87'], heading_font: 'Playfair Display', heading_weight: 700, slogan: 'Steeped in care', tone_of_voice: 'warm' },
}
const photos = <div data-testid="photos-slot">photos</div>
const asset = (o: Partial<DiscoveredAsset>): DiscoveredAsset => ({ id: 'a', previewUrl: 'https://x/a.jpg', sourceUrl: 'https://x/a.jpg', sourceType: 'WEBSITE', category: 'product', selected: false, recommended: false, rejected: false, ...o } as DiscoveredAsset)

describe('FoundContentTabs', () => {
  it('shows only the tabs that have content, with counts, and opens on Photos', () => {
    render(<FoundContentTabs profile={{}} photos={photos} photoCount={4} onApply={vi.fn()} />)
    const tabs = screen.getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['Photos 4'])
    expect(screen.getByTestId('photos-slot')).toBeTruthy()
  })

  it('offers each fact with its source and a Use button that applies exactly that fact', () => {
    const onApply = vi.fn()
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={onApply} />)
    // No photos: opens on the first tab with content.
    const panel = screen.getByRole('tabpanel')
    expect(within(panel).getByText('Green tea — $5')).toBeTruthy()
    expect(within(panel).getAllByText(/Found on tea\.example/).length).toBeGreaterThan(0)
    fireEvent.click(screen.getByRole('button', { name: 'Use: 10% off' }))
    expect(onApply).toHaveBeenCalledWith({ kind: 'offer', fact: profile.offers![0] })
    expect(screen.getByRole('button', { name: 'Use: 10% off' }).textContent).toBe('Used')
  })

  it('hides expired offers until asked, and marks an offer with no end date', () => {
    render(<FoundContentTabs profile={{ ...profile, offers: [...profile.offers!, { text: 'Open ended', source_url: S }] }} photos={photos} photoCount={0} onApply={vi.fn()} />)
    expect(screen.queryByText('Old sale')).toBeNull()
    expect(screen.getByText(/validity unknown/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Show 1 expired/ }))
    expect(screen.getByText('Old sale')).toBeTruthy()
  })

  it('shows a product’s listed features and a service’s benefits beside it', () => {
    const p = { ...profile, products: [{ name: 'Kettle', features: ['Capacity: 1.7 L', 'Auto shut-off'], source_url: S }], services: [{ name: 'Drain cleaning', benefits: ['Same day'], source_url: S }] } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} />)
    expect(screen.getByText(/Capacity: 1\.7 L · Auto shut-off/)).toBeTruthy()
    expect(screen.getByText(/Same day/)).toBeTruthy()
  })

  it('shows a product’s benefits after its features, as the page worded them', () => {
    const p = { ...profile, products: [{ name: 'Green tea', features: ['Origin: Uji'], benefits: ['Low caffeine', 'Sourced from one farm'], source_url: S }], services: [] } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} />)
    expect(screen.getByText(/Origin: Uji · Low caffeine · Sourced from one farm/)).toBeTruthy()
  })

  it('says when an item’s own page publishes a demo video, and names the season an offer’s words state', () => {
    const p = { ...profile, products: [{ name: 'Green tea', video_urls: ['https://tea.example/demo.mp4'], source_url: S }], services: [{ name: 'Tasting', video_urls: ['https://www.youtube.com/embed/x'], source_url: S }],
      offers: [{ text: 'Winter warm-up: 10% off', season: 'winter', source_url: S, valid_until: '2099-01-01' }] } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} />)
    expect(screen.getAllByText(/demo video on its page/).length).toBe(2)
    expect(screen.getByText(/winter;/)).toBeTruthy()
  })

  it('shows the page background colour with the other brand colours', () => {
    const p = { ...profile, brand: { ...profile.brand, background_color: '#faf7f0' } } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} initialTab="brand" />)
    expect(screen.getByText(/Their page background is #faf7f0/)).toBeTruthy()
  })

  it('tells the person when the website may be a different business, and stays quiet when it cannot tell', () => {
    const { rerender } = render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} identity={{ verdict: 'mismatch', signals: [], summary: 'The website may be a different business: name do not match.' }} />)
    expect(screen.getByTestId('identity-check').getAttribute('data-verdict')).toBe('mismatch')
    rerender(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} identity={{ verdict: 'unknown', signals: [], summary: 'x' }} />)
    expect(screen.queryByTestId('identity-check')).toBeNull()
  })

  it('lets the customer correct a found fact by hand and saves it against the website\u2019s own wording', () => {
    const onEdit = vi.fn()
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} onEdit={onEdit} />)
    fireEvent.click(screen.getAllByTestId('found-row-edit')[0])
    const input = screen.getByTestId('found-row-edit-input') as HTMLInputElement
    expect(input.value).toBe('Green tea')
    fireEvent.change(input, { target: { value: 'Sencha' } })
    fireEvent.click(screen.getByTestId('found-row-edit-save'))
    expect(onEdit).toHaveBeenCalledWith({ kind: 'product', original: 'Green tea', value: 'Sencha' })
  })

  it('says a row was edited by hand, and offers no Edit when the step does not allow it', () => {
    const edited = { ...profile, products: [{ name: 'Sencha', edited: true, edited_from: 'Green tea', source_url: S }] } as BeamBusinessProfile
    const { rerender } = render(<FoundContentTabs profile={edited} photos={photos} photoCount={0} onApply={vi.fn()} onEdit={vi.fn()} />)
    expect(screen.getByText(/edited by you/)).toBeTruthy()
    fireEvent.click(screen.getAllByTestId('found-row-edit')[0])
    fireEvent.change(screen.getByTestId('found-row-edit-input'), { target: { value: 'Gyokuro' } })
    fireEvent.keyDown(screen.getByTestId('found-row-edit-input'), { key: 'Enter' })
    rerender(<FoundContentTabs profile={edited} photos={photos} photoCount={0} onApply={vi.fn()} />)
    expect(screen.queryByTestId('found-row-edit')).toBeNull()
  })

  it('lists the people and the story the business publishes, with their source, and never offers to place a person', () => {
    const p = { ...profile, people: [{ name: 'Maria Lopez', role: 'Head Chef', image_url: 'https://tea.example/m.jpg', source_url: 'https://tea.example/team' }],
      history: [{ text: 'Founded in 1987', year: 1987, source_url: 'https://tea.example/about' }] } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} initialTab="contact" />)
    expect(screen.getByText('Maria Lopez')).toBeTruthy()
    expect(screen.getByText(/Head Chef · photo on the page · shown for reference/)).toBeTruthy()
    expect(screen.getByText('Founded in 1987')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Use: Maria/ })).toBeNull()
  })

  it('describes their look from colours and fonts, labelled as our reading', () => {
    const p = { ...profile, brand: { ...profile.brand, background_color: '#101010', primary_color: '#d62828', heading_font: 'Playfair Display' } } as BeamBusinessProfile
    render(<FoundContentTabs profile={p} photos={photos} photoCount={0} onApply={vi.fn()} initialTab="brand" />)
    expect(screen.getByText('Their look (our reading)')).toBeTruthy()
    expect(screen.getByText(/Warm and dark, with classic \(serif\) type/)).toBeTruthy()
    expect(screen.getByText(/read from their colours and fonts, not stated by the site/)).toBeTruthy()
  })

  it('features a product or service in the video through the shared selection', () => {
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Feature Green tea' }))
    expect(getPlanSelection().products).toEqual(['Green tea'])
    expect(screen.getByRole('button', { name: 'Feature Green tea' }).textContent).toBe('Featured')
  })

  it('shows brand colors, fonts and tone (as a guess), reviews and questions on their own tabs', () => {
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={2} onApply={vi.fn()} />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent?.replace(/\s*\d+$/, ''))).toEqual(['Photos', 'Overview', 'Services & offers', 'Brand', 'Contact & hours', 'Reviews & questions'])
    fireEvent.click(screen.getByRole('tab', { name: /Brand/ }))
    expect(screen.getByTitle('#8B272D')).toBeTruthy()
    expect(screen.getByText('Headings: Playfair Display 700')).toBeTruthy()
    expect(screen.getByText(/our guess/)).toBeTruthy()
    fireEvent.click(screen.getByRole('tab', { name: /Reviews/ }))
    expect(screen.getByText(/get permission before using a quote/)).toBeTruthy()
    expect(screen.getByText('Open Sundays?')).toBeTruthy()
  })

  it('keeps facts away from visitors who are not signed in (photos only)', () => {
    render(<FoundContentTabs profile={null} photos={photos} photoCount={3} />)
    expect(screen.getAllByRole('tab')).toHaveLength(1)
    expect(screen.queryByTestId('business-profile-panel')).toBeNull()
  })

  it('says plainly what was not published, and offers the export', () => {
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={2} assets={[asset({})]} onApply={vi.fn()} />)
    expect(screen.getByTestId('discovery-completeness').textContent).toMatch(/Not found:/)
    expect(screen.getByTestId('profile-export-csv')).toBeTruthy()
    expect(screen.getByTestId('profile-export-json')).toBeTruthy()
  })
})

describe('FoundBusinessCard', () => {
  const ready = [{ label: 'Logos', count: 2, none: 'No logo found yet' }, { label: 'Photos', count: 0, none: 'No photos found yet' }]
  it('shows the website as host only (no tracking), a calm checklist and the save button', () => {
    const onSave = vi.fn()
    render(<FoundBusinessCard name="Kreindler & Kreindler LLP" website="https://www.kreindler.com/?gad_source=1&gclid=abc" found discovering={false} ready={ready} onSave={onSave} />)
    const link = screen.getByRole('link')
    expect(link.textContent).toBe('kreindler.com')
    expect(link.getAttribute('title')).toContain('gclid=abc')
    expect(screen.getByText('Logos 2')).toBeTruthy()
    expect(screen.getByText('No photos found yet')).toBeTruthy()
    expect(screen.getByText('Found on the website')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Save this business' }))
    expect(onSave).toHaveBeenCalled()
  })
})

describe('DiscoveredAssetGrid simple variant', () => {
  const handlers = () => ({ onToggle: vi.fn(), onRemove: vi.fn(), onCategoryChange: vi.fn(), onEdit: vi.fn() })
  it('puts a photo\'s actions in one menu and calls the same handlers', () => {
    const h = handlers()
    render(<DiscoveredAssetGrid variant="simple" assets={[asset({ id: 'p1', category: 'person' })]} {...h} />)
    // No permanent overlays: no AUTO / WEBSITE tags, no always-visible category select.
    expect(screen.queryByLabelText('Change category')).toBeNull()
    expect(screen.queryByText('website')).toBeNull()
    fireEvent.click(screen.getByLabelText('More actions'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit discovered image' }))
    expect(h.onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
    fireEvent.click(screen.getByLabelText('More actions'))
    fireEvent.click(screen.getByRole('menuitem', { name: 'Remove' }))
    expect(h.onRemove).toHaveBeenCalledWith('p1')
    fireEvent.click(screen.getByLabelText('Select'))
    expect(h.onToggle).toHaveBeenCalledWith('p1')
  })

  it('groups photos as Logos / People / Products & services / Places with counts', () => {
    render(<DiscoveredAssetGrid variant="simple" assets={[asset({ id: '1', category: 'logo' }), asset({ id: '2', category: 'person' }), asset({ id: '3', category: 'service' }), asset({ id: '4', category: 'storefront' })]} {...handlers()} />)
    const labels = Array.from(document.querySelectorAll('[data-group]')).map((n) => n.getAttribute('data-group'))
    expect(labels).toEqual(['logos', 'people', 'products', 'places'])
    expect(screen.getByText('Products & services')).toBeTruthy()
  })

  it('keeps one calm status line and a Background tools menu instead of four controls', () => {
    const cutout = {
      autoEnabled: true, setAutoEnabled: vi.fn(), consent: 'granted', grantConsent: vi.fn(), declineConsent: vi.fn(), needsConsent: false, halted: false,
      willAutoCutOut: true, supported: true, stats: { total: 12, finished: 9, running: 1, queued: 2, failed: 0, active: true }, modelMB: 192,
      requestRemoval: vi.fn(), retry: vi.fn(), toggleOriginal: vi.fn(), cancelAll: vi.fn(),
    }
    render(<DiscoveredAssetGrid variant="simple" assets={[asset({ id: 'p1', category: 'person', selected: true })]} {...handlers()} cutout={cutout as never} />)
    expect(screen.getByRole('status', { name: '' }).textContent).toMatch(/Removing backgrounds 9 of 12/)
    fireEvent.click(screen.getByRole('button', { name: /Background tools/ }))
    fireEvent.click(screen.getByRole('menuitemcheckbox'))
    expect(cutout.setAutoEnabled).toHaveBeenCalledWith(false)
    fireEvent.click(screen.getByRole('menuitem', { name: 'Cancel removal' }))
    expect(cutout.cancelAll).toHaveBeenCalled()
  })

  it('turns the four drop boxes into one chips line that still accepts a drop', () => {
    const onDropToSection = vi.fn()
    render(<DiscoveredAssetGrid variant="simple" assets={[asset({ id: 'p1', category: 'person' })]} {...handlers()} dropZones={[{ section: 'logo', label: 'Logo' }, { section: 'person', label: 'Person' }]} onDropToSection={onDropToSection} />)
    expect(screen.getByTestId('drop-chips').textContent).toMatch(/Drag a photo onto a section/)
    const store: Record<string, string> = {}
    const dataTransfer = { setData: (k: string, v: string) => { store[k] = v }, getData: (k: string) => store[k] || '', effectAllowed: '', dropEffect: '' }
    const card = screen.getByLabelText(/^View /)
    const zone = document.querySelector('[data-drop-section="logo"]') as HTMLElement
    fireEvent.dragStart(card, { dataTransfer })
    expect(screen.getByTestId('drop-chips').textContent).toMatch(/Drop on a section/)
    fireEvent.drop(zone, { dataTransfer })
    expect(onDropToSection).toHaveBeenCalledWith('p1', 'logo')
  })
})

describe('auto background removal keeps to people, logos and products in the guided view', () => {
  it('skips a storefront or an interior but still takes a logo, a person and a product', () => {
    for (const c of ['person', 'team', 'logo', 'product']) expect(isAutoEligible(asset({ category: c as never }), SIMPLE_AUTO_CATEGORIES)).toBe(true)
    for (const c of ['storefront', 'office', 'branded_vehicle', 'brand', 'service']) expect(isAutoEligible(asset({ category: c as never }), SIMPLE_AUTO_CATEGORIES)).toBe(false)
  })
  it('leaves Advanced Editing unchanged: with no category list every photo is eligible', () => {
    expect(isAutoEligible(asset({ category: 'storefront' }))).toBe(true)
    expect(isAutoEligible(asset({ category: 'storefront' }), null)).toBe(true)
  })
})

describe('modal full-screen request', () => {
  beforeEach(() => { resetFullscreenAsk(); Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true }) })
  function Listener({ onRequest }: { onRequest: () => void }) { useFullscreenRequest(onRequest); return null }
  it('asks once per session, on a wide screen', () => {
    const on = vi.fn()
    render(<Listener onRequest={on} />)
    act(() => { expect(requestFullscreenOnce()).toBe(true) })
    act(() => { expect(requestFullscreenOnce()).toBe(false) })
    expect(on).toHaveBeenCalledTimes(1)
  })
  it('never asks on a small screen, and never again after the person leaves full screen', () => {
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true })
    expect(requestFullscreenOnce()).toBe(false)
    Object.defineProperty(window, 'innerWidth', { value: 1440, configurable: true })
    rememberFullscreenDeclined()
    expect(requestFullscreenOnce()).toBe(false)
  })
})


describe('what the redesign had dropped, put back', () => {
  const people = [asset({ id: 'p1', category: 'person', previewUrl: 'https://x/p.jpg' })]

  it('adds an Overview tab for a signed-in visitor, without taking over the opening tab', () => {
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} assets={people} client={{}} onApplyClient={vi.fn()} />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toContain('Overview')
    // Opens on the content it summarizes, as before.
    expect(screen.getByRole('tabpanel').getAttribute('id')).toBe('found-panel-offers')
    fireEvent.click(screen.getByRole('tab', { name: 'Overview' }))
    const panel = screen.getByTestId('business-overview')
    expect(within(panel).getByText(/Needs your approval/)).toBeTruthy()
    expect(within(panel).getByText(/a person’s consent/)).toBeTruthy()
  })

  it('has no Overview for a visitor who is not signed in', () => {
    render(<FoundContentTabs profile={null} photos={photos} photoCount={3} />)
    expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Photos 3'])
  })

  it('applies every detail that replaces nothing with one press, and leaves a replacement alone', () => {
    const onApplyClient = vi.fn()
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} assets={people} client={{ businessName: 'Old name' }} onApplyClient={onApplyClient} initialTab="overview" />)
    fireEvent.click(screen.getByTestId('overview-apply'))
    expect(onApplyClient).toHaveBeenCalledTimes(1)
    const patch = onApplyClient.mock.calls[0][0] as Record<string, string>
    expect(patch.phone).toBe('555 0100')
    expect(patch.businessName).toBeUndefined()
  })

  it('lists every category we looked for, with its status', () => {
    render(<FoundContentTabs profile={profile} photos={photos} photoCount={0} onApply={vi.fn()} assets={people} client={{}} onApplyClient={vi.fn()} initialTab="overview" />)
    const list = screen.getByTestId('overview-completeness')
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(3)
  })

  it('gives a tile one pill, a failed cutout first, then an edit, a section, then Auto', () => {
    const base = asset({ id: 'z' })
    expect(simpleTileFacts({ ...base, bgRemoval: { status: 'error', message: 'x' } as never, edited: true, assignedSection: 'logo', autoAssigned: true }, true).pill?.text).toBe('Retry')
    expect(simpleTileFacts({ ...base, edited: true, assignedSection: 'logo', autoAssigned: true }, true).pill?.text).toBe('Edited')
    expect(simpleTileFacts({ ...base, assignedSection: 'logo', autoAssigned: true }, true).pill?.text).toBe('In: Logo')
    expect(simpleTileFacts({ ...base, autoAssigned: true }, true).pill?.text).toBe('Auto')
    expect(simpleTileFacts(base, true).pill).toBeUndefined()
  })

  it('shows the pill on the tile and the source and image check in its menu', () => {
    const a = asset({ id: 'v', assignedSection: 'person', visionAnalysis: { confidence: 91.4, summary: 'a smiling person' } as never })
    render(<DiscoveredAssetGrid variant="simple" assets={[a]} onToggle={vi.fn()} onRemove={vi.fn()} onCategoryChange={vi.fn()} />)
    expect(screen.getByTestId('tile-pill').textContent).toBe('In: Person')
    fireEvent.click(screen.getByRole('button', { name: 'More actions' }))
    expect(screen.getByTestId('tile-detail').textContent).toMatch(/91% sure/)
  })

  it('points to Advanced Editing when no logo was found, and puts Cancel inside the card while a deep crawl runs', () => {
    const add = vi.fn(); const cancel = vi.fn()
    render(<FoundBusinessCard name="Tea" found discovering ready={[{ label: 'Logos', count: 0, none: 'No logo found yet', action: { label: 'Add one in Advanced Editing', onClick: add } }]} onSave={vi.fn()} onCancel={cancel} pagesScanned={7} />)
    fireEvent.click(screen.getByTestId('ready-action'))
    expect(add).toHaveBeenCalled()
    expect(screen.getByTestId('card-cancel').textContent).toBe('Cancel (7 pages scanned)')
    fireEvent.click(screen.getByTestId('card-cancel'))
    expect(cancel).toHaveBeenCalled()
  })
})

describe('product and service rows say what the page published about each', () => {
  it('shows stock, options, featured, features, buy and booking links and demo videos as plain notes', () => {
    const rich: BeamBusinessProfile = {
      name: 'Acme', products: [{ name: 'Copper pipe', price: 'USD 24.50', availability: 'in_stock', variants: ['3 m · USD 24.50', '5 m · USD 39.00'], featured: true, features: ['Material: Copper'], benefits: ['Lasts for decades'], purchase_url: 'https://shop.example/buy', video_urls: ['https://shop.example/v.mp4'], source_url: S }],
      services: [{ name: 'Drain cleaning', category: 'Plumbing', price: 'USD 99', featured: true, features: ['Response: Same day'], benefits: ['Clear drains'], booking_url: 'https://shop.example/book', source_url: S }],
    }
    render(<FoundContentTabs profile={rich} photos={photos} photoCount={1} onApply={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: /Services & offers/ }))
    expect(screen.getByText(/in stock · 2 options · featured on their site · Material: Copper · Lasts for decades · buy link found · demo video on its page/)).toBeTruthy()
    expect(screen.getByText(/Plumbing · price as published · featured on their site · Response: Same day · Clear drains · booking link found/)).toBeTruthy()
  })
})
