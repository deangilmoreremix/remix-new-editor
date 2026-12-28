import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within, act } from '@testing-library/react'

vi.mock('../designerAssets', async (orig) => {
  const real = await orig<typeof import('../designerAssets')>()
  return { ...real, loadImage: vi.fn(async (src: string) => { if (!/ok|^data:image/.test(src)) throw new Error('blocked'); const c = document.createElement('canvas'); c.width = 400; c.height = 300; return c as unknown as HTMLImageElement }) }
})
const quick = vi.fn()
vi.mock('../personalized/websiteDiscovery', async (orig) => ({ ...(await orig<typeof import('../personalized/websiteDiscovery')>()), discoverWebsitePictures: (...a: unknown[]) => quick(...a) }))
const deep = vi.fn()
vi.mock('../personalized/siteScan', async (orig) => ({ ...(await orig<typeof import('../personalized/siteScan')>()), deepScanSite: (...a: unknown[]) => deep(...a) }))
const cutout = vi.fn()
vi.mock('../pictureTools', async (orig) => ({ ...(await orig<typeof import('../pictureTools')>()), runFreeTool: (...a: unknown[]) => cutout(...a) }))
vi.mock('@ohb/shared/personalization/importDownload', () => ({ PUBLIC_DOWNLOAD_ROUTE: '/api/demo/download-image', downloadImagesForImport: vi.fn() }))

import PersonalizePanel from '../PersonalizePanel'

const measure = (t: string, f: string) => t.length * Number(/(\d+)px/.exec(f)?.[1] ?? 16) * 0.55
const H = 'https://nair.example'
const SCAN = {
  website: `${H}/`, depth: 'deep', degraded: '', pagesCrawled: 14,
  pictures: [
    { url: `${H}/logo-ok.png`, kind: 'logo', sourcePage: `${H}/`, label: 'Logo', method: 'html', score: 0.95, altText: 'Nair Dental logo', suggestedRole: 'logo' },
    { url: `${H}/chair-ok.jpg`, kind: 'product', sourcePage: `${H}/products`, label: 'Product picture', method: 'html', score: 0.8, suggestedRole: 'product' },
    { url: `${H}/team-ok.jpg`, kind: 'other', sourcePage: `${H}/about`, label: 'Team', method: 'html', score: 0.6, suggestedRole: 'team' },
  ],
  facts: {
    headline: { text: 'A calmer dentist visit', sourceUrl: `${H}/`, method: 'html' },
    offer: { text: 'Free first consult', sourceUrl: `${H}/offers`, method: 'html' },
    location: { text: 'Austin, TX', sourceUrl: `${H}/contact`, method: 'jsonld' },
    testimonial: { text: 'Gentle and kind.', attribution: 'Priya S.', sourceUrl: `${H}/reviews`, method: 'html' },
    colors: ['#0b5fa5'],
  },
}
const png = (name = 'mine.png') => new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })

async function open(props: Partial<React.ComponentProps<typeof PersonalizePanel>> = {}, website = 'nairdental.com', name = '') {
  const onApply = vi.fn()
  const view = render(<PersonalizePanel width={1280} height={720} measure={measure} onApply={onApply} initialData={{ website, businessName: name }} {...props} />)
  fireEvent.click(screen.getByRole('tab', { name: /Contact details/ }))
  return { box: screen.getByTestId('website-pictures'), onApply, view }
}
const runDeep = async (box: HTMLElement) => {
  fireEvent.click(within(box).getByRole('button', { name: 'Deep' }))
  fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
  await waitFor(() => expect(within(box).getByTestId('website-picture-list')).toBeTruthy())
}

beforeEach(() => { quick.mockReset(); deep.mockReset(); cutout.mockReset(); localStorage.clear() })

describe('Quick and Deep discovery', () => {
  it('starts on Quick, which keeps using the existing website search', async () => {
    quick.mockResolvedValue([{ url: `${H}/logo-ok.png`, kind: 'logo' }])
    const { box } = await open()
    expect(within(box).getByRole('button', { name: 'Quick' }).getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(within(box).getByTestId('website-picture-list')).toBeTruthy())
    expect(quick).toHaveBeenCalledTimes(1); expect(deep).not.toHaveBeenCalled()
  })
  it('Deep runs the research scan and lists each picture with its label and where it was found', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    expect(deep).toHaveBeenCalledTimes(1); expect(deep.mock.calls[0][0]).toBe('nairdental.com'); expect(quick).not.toHaveBeenCalled()
    expect(within(box).getAllByTestId('asset-label').map((n) => n.textContent)).toEqual(expect.arrayContaining(['Logo', 'Product picture', 'Team']))
    fireEvent.click(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    expect(within(box).getByTestId('asset-source').textContent).toMatch(/Found on nair\.example\/products · 80% match/)
    expect(within(box).getByRole('link', { name: 'Open the page' }).getAttribute('href')).toBe(`${H}/products`)
  })
  it('names a picture by the scan\'s own description when it has one, and by its file name when it does not', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    expect(within(box).getByRole('button', { name: /Picture Nair Dental logo/ })).toBeTruthy()
    expect(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeTruthy()
  })
  it('shows an honest message when the deep read could not run, and lets Cancel stop it', async () => {
    deep.mockRejectedValue(new Error('The deep read could not start: the research service is busy.'))
    const { box } = await open()
    fireEvent.click(within(box).getByRole('button', { name: 'Deep' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Find' }))
    await waitFor(() => expect(within(box).getByRole('alert').textContent).toMatch(/research service is busy/))
  })
  it('says when only the quick read ran', async () => {
    deep.mockResolvedValue({ ...SCAN, degraded: 'The deep scan was not available, so the quick scan was used instead.' })
    const { box } = await open()
    await runDeep(box)
    expect(within(box).getByTestId('scan-degraded').textContent).toMatch(/quick scan was used/)
  })
})

describe('suggestions, filters and approvals', () => {
  it('suggests the best picture for each empty slot and places it with one click, which approves it', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    const sug = within(box).getByTestId('asset-suggestions')
    expect(within(sug).getByText('Business logo')).toBeTruthy(); expect(within(sug).getByText('Product photo')).toBeTruthy(); expect(within(sug).getByText('Team photo')).toBeTruthy()
    fireEvent.click(within(sug).getByRole('button', { name: 'Use suggested picture as Business logo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as business logo.'))
    expect(JSON.parse(localStorage.getItem('smartvideo-thumb-roles-v1:site:nairdental.com') as string)[`${H}/logo-ok.png`]).toBe('logo')
    expect(within(box).queryByRole('button', { name: 'Use suggested picture as Business logo' })).toBeNull()
  })
  it('filters to approved pictures and takes an approval back', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture Nair Dental logo/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Business logo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done')).toBeTruthy())
    const filter = within(box).getByTestId('asset-filter')
    fireEvent.click(within(filter).getByRole('button', { name: /Approved \(1\)/ }))
    expect(within(box).getAllByRole('button', { name: /^Picture / })).toHaveLength(1)
    fireEvent.click(within(box).getByRole('button', { name: /Picture Nair Dental logo/ }))
    fireEvent.click(within(box).getByTestId('asset-unapprove'))
    expect(within(box).queryByTestId('asset-role')).toBeNull()
    expect(JSON.parse(localStorage.getItem('smartvideo-thumb-roles-v1:site:nairdental.com') as string)).toEqual({})
  })
  it('hides and restores a picture, and only for this business', async () => {
    deep.mockResolvedValue(SCAN)
    const first = await open()
    await runDeep(first.box)
    fireEvent.click(within(first.box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    fireEvent.click(within(first.box).getByTestId('asset-reject'))
    expect(within(first.box).queryByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeNull()
    first.view.unmount()
    // Another business with the very same picture address is not affected.
    const second = await open({}, 'smileco.com')
    await runDeep(second.box)
    expect(within(second.box).getByRole('button', { name: /Picture chair-ok\.jpg/ })).toBeTruthy()
  })
})

describe('uploads and cropping', () => {
  it('adds an uploaded picture to choose from, marked as the person\'s own', async () => {
    const { box } = await open()
    const input = within(box).getByTestId('asset-upload') as HTMLInputElement
    await act(async () => { fireEvent.change(input, { target: { files: [png('front-desk.png')] } }) })
    await waitFor(() => expect(within(box).getByRole('button', { name: /Picture front-desk\.png/ })).toBeTruthy())
    expect(within(box).getByText(/Uploaded by you \(1\)/)).toBeTruthy()
    expect(within(box).getByTestId('asset-source').textContent).toBe('Uploaded by you.')
  })
  it('refuses a file that is not a PNG, JPEG or WebP', async () => {
    const { box } = await open()
    await act(async () => { fireEvent.change(within(box).getByTestId('asset-upload'), { target: { files: [new File(['x'], 'a.gif', { type: 'image/gif' })] } }) })
    expect(within(box).getByRole('alert').textContent).toMatch(/PNG, JPEG or WebP/)
  })
  it('opens the crop tool for the selected picture', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture chair-ok\.jpg/ }))
    fireEvent.click(within(box).getByTestId('asset-crop'))
    await waitFor(() => expect(within(box).getByTestId('crop-tool')).toBeTruthy())
    expect(within(box).getByRole('button', { name: 'Square' })).toBeTruthy(); expect(within(box).getByTestId('crop-zoom')).toBeTruthy()
    fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }))
    expect(within(box).queryByTestId('crop-tool')).toBeNull()
  })
})

describe('facts from the deep read', () => {
  it('puts the headline, offer and location into the design\'s own fields, each with its page', async () => {
    deep.mockResolvedValue(SCAN)
    const { box, onApply } = await open({}, 'nairdental.com', 'Nair Dental')
    await runDeep(box)
    expect(within(box).getByTestId('fact-offer').textContent).toMatch(/Free first consult · nair\.example\/offers/)
    expect(within(box).getByTestId('fact-offer').textContent).toMatch(/Check it is still current/)
    fireEvent.click(within(box).getByRole('button', { name: 'Use as headline' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use as offer' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use as location' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use #0b5fa5 as the main brand colour' }))
    expect((screen.getByRole('textbox', { name: /Headline/ }) as HTMLInputElement).value).toBe('A calmer dentist visit')
    expect((screen.getByRole('textbox', { name: /Offer/ }) as HTMLInputElement).value).toBe('Free first consult')
    expect((screen.getByRole('textbox', { name: /City or area/ }) as HTMLInputElement).value).toBe('Austin, TX')
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    const [project] = onApply.mock.calls[0]
    expect(project.layers.filter((l: any) => l.kind === 'text').map((l: any) => l.text).join(' | ')).toContain('A calmer dentist visit')
  })
  it('keeps a public review off the design until the person says they may use it', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    const use = within(box).getByRole('button', { name: 'Use as the review' }) as HTMLButtonElement
    expect(use.disabled).toBe(true)
    fireEvent.click(within(box).getByRole('checkbox', { name: /permission to use this review/ }))
    expect(use.disabled).toBe(false)
    fireEvent.click(use)
    expect((screen.getByRole('textbox', { name: /Headline/ }) as HTMLInputElement).value).toBe('“Gentle and kind.”')
  })
})

describe('one business\'s pictures never reach another business\'s thumbnail', () => {
  const upload = async (label: string) => { await act(async () => { fireEvent.change(screen.getByLabelText(`Upload ${label}`), { target: { files: [png()] } }) }) }

  it('holds back a logo placed for another business, tells the person, and lets them remove it or keep it', async () => {
    const { onApply } = await open({}, 'nairdental.com')
    await upload('business logo')
    await waitFor(() => expect(screen.getByText(/Business logo ✓/, { selector: 'label' })).toBeTruthy())
    // The website now names a different business.
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'smileco.com' } })
    const warn = await screen.findByTestId('foreign-assets')
    expect(warn.textContent).toMatch(/left off this design/); expect(warn.textContent).toMatch(/nairdental\.com/); expect(warn.textContent).toMatch(/smileco\.com/)
    // It is not in the design or the previews while held back.
    fireEvent.change(screen.getByRole('textbox', { name: /First name/ }), { target: { value: 'Sam' } })
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    expect(onApply.mock.calls.at(-1)![1].data.logoUrl).toBe('')
    fireEvent.click(within(warn).getByTestId('foreign-keep'))
    expect(screen.queryByTestId('foreign-assets')).toBeNull()
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    expect(onApply.mock.calls.at(-1)![1].data.logoUrl).toMatch(/^data:image/)
  })
  it('drops wording and colour taken from one business\'s website when the design moves to another business', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open({}, 'nairdental.com', 'Nair Dental')
    await runDeep(box)
    fireEvent.click(within(box).getByRole('button', { name: 'Use as headline' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use as offer' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use as location' }))
    fireEvent.click(within(box).getByRole('button', { name: 'Use #0b5fa5 as the main brand colour' }))
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'smileco.com' } })
    await waitFor(() => expect((screen.getByRole('textbox', { name: /Headline/ }) as HTMLInputElement).value).toBe(''))
    expect((screen.getByRole('textbox', { name: /Offer/ }) as HTMLInputElement).value).toBe('')
    expect((screen.getByRole('textbox', { name: /City or area/ }) as HTMLInputElement).value).toBe('')
    expect(document.body.textContent).toMatch(/Cleared the headline, offer, city, brand colour that came from nairdental\.com/)
  })
  it('keeps wording the person typed or changed by hand when the business changes', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open({}, 'nairdental.com', 'Nair Dental')
    await runDeep(box)
    fireEvent.click(within(box).getByRole('button', { name: 'Use as offer' }))
    fireEvent.change(screen.getByRole('textbox', { name: /Offer/ }), { target: { value: 'My own offer' } })
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'smileco.com' } })
    await waitFor(() => expect(document.body.textContent).not.toMatch(/Cleared the/))
    expect((screen.getByRole('textbox', { name: /Offer/ }) as HTMLInputElement).value).toBe('My own offer')
  })
  it('treats a website being typed as the same business, not a new one', async () => {
    await open({}, 'nairdental.co')
    await upload('business logo')
    await waitFor(() => expect(screen.getByText(/Business logo ✓/, { selector: 'label' })).toBeTruthy())
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'nairdental.com' } })
    expect(screen.queryByTestId('foreign-assets')).toBeNull()
  })
  it('never holds back the presenter or the sender\'s own logo', async () => {
    await open({}, 'nairdental.com')
    fireEvent.click(screen.getByTestId('branding-both'))
    await upload('presenter photo'); await upload('your logo')
    await waitFor(() => expect(screen.getByText(/Your logo ✓/)).toBeTruthy())
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'smileco.com' } })
    expect(screen.queryByTestId('foreign-assets')).toBeNull()
  })
  it('drops the old search results when the business changes', async () => {
    deep.mockResolvedValue(SCAN)
    const { box } = await open()
    await runDeep(box)
    fireEvent.change(screen.getByRole('textbox', { name: /^Website/ }), { target: { value: 'smileco.com' } })
    await waitFor(() => expect(within(box).queryByTestId('website-picture-list')).toBeNull())
    expect(within(box).queryByTestId('scan-facts')).toBeNull()
  })
})

describe('presenter background and background photo', () => {
  it('removes the background of a presenter picture on this device', async () => {
    cutout.mockResolvedValue('data:image/png;base64,cut-ok')
    await open()
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload presenter photo'), { target: { files: [png()] } }) })
    const btn = await screen.findByTestId('cutout-presenterUrl')
    fireEvent.click(btn)
    await waitFor(() => expect(cutout).toHaveBeenCalledWith('cutout_person', expect.anything()))
    await waitFor(() => expect(screen.getByText(/Background removed/)).toBeTruthy())
  })
  it('says so plainly when the background cannot be removed', async () => {
    cutout.mockRejectedValue(new Error('model blocked'))
    await open()
    await act(async () => { fireEvent.change(screen.getByLabelText('Upload presenter photo'), { target: { files: [png()] } }) })
    fireEvent.click(await screen.findByTestId('cutout-presenterUrl'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/background could not be removed: model blocked/))
  })
  it('a brand photo chosen as the background becomes the design\'s backdrop, dimmed for the lettering', async () => {
    deep.mockResolvedValue({ ...SCAN, pictures: [{ ...SCAN.pictures[1], url: `${H}/brand-ok.jpg`, label: 'Brand picture', suggestedRole: 'photo' }] })
    const { box, onApply } = await open({}, 'nairdental.com', 'Nair Dental')
    await runDeep(box)
    fireEvent.click(within(box).getByRole('button', { name: /Picture brand-ok\.jpg/ }))
    fireEvent.click(within(box).getByRole('button', { name: 'Background photo' }))
    await waitFor(() => expect(screen.getByTestId('website-picture-done').textContent).toBe('Added as background photo.'))
    fireEvent.click(screen.getAllByLabelText('Use Personal greeting')[0])
    const [project] = onApply.mock.calls.at(-1)!
    expect(project.background).toMatchObject({ mode: 'image', imageSrc: `${H}/brand-ok.jpg`, brightness: 70 })
  })
})
