// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'
import { ResultView } from '../PersonalizationModal'

const open = vi.fn()
vi.mock('../../../../../components/thumbnail-free/designerDialog.js', () => ({ openThumbnailDesigner: (...a: unknown[]) => open(...a) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }) }))

const props = (url: string) => ({
  result: { type: 'image', url }, resultTab: 'images', setResultTab: vi.fn(), source: { sourceMedia: '' }, promptState: { original: '', personalized: '', edited: '' },
  generateAgain: vi.fn(), returnToEditing: vi.fn(), retryBranding: vi.fn(), outputType: 'image', setOutputType: vi.fn(), download: vi.fn(),
  editInImageStudio: vi.fn(), editInVideoStudio: vi.fn(), publish: vi.fn(), sharedMediaCount: 0, isVideo: false, eligibleModes: [], mode: null, setMode: vi.fn(),
})
afterEach(() => { cleanup(); open.mockReset() })

describe('Personalized image -> thumbnail designer', () => {
  it('opens the designer on the personalized picture and shows the saved thumbnail', async () => {
    open.mockResolvedValue({ url: 'https://cdn.example/thumb.png' })
    render(<ResultView {...props('https://cdn.example/personalized.png')} />)
    fireEvent.click(screen.getByTestId('pz-design-thumbnail'))
    await waitFor(() => expect(screen.getByTestId('pz-design-result')).toBeTruthy())
    expect(open).toHaveBeenCalledWith({ source: 'personalized-image', backgroundImageUrl: 'https://cdn.example/personalized.png' })
    expect(screen.getByTestId('pz-design-result').querySelector('a')?.getAttribute('href')).toBe('https://cdn.example/thumb.png')
  })
  it('hands the business being personalized (profile, approved logo) to the designer', async () => {
    open.mockResolvedValue({ url: 'https://cdn.example/thumb.png' })
    render(<ResultView {...props('https://cdn.example/personalized.png')} thumbnailProfile={{ client: { id: 'c1', businessName: 'Nair Dental', offer: 'Free exam', brandColors: { primary: '#0e7490' } }, assets: { primaryLogo: { url: 'https://cdn.example/logo.png' }, products: [] } }} />)
    fireEvent.click(screen.getByTestId('pz-design-thumbnail'))
    await waitFor(() => expect(open).toHaveBeenCalled())
    expect(open).toHaveBeenCalledWith({ source: 'personalized-image', backgroundImageUrl: 'https://cdn.example/personalized.png', personalization: { businessName: 'Nair Dental', offer: 'Free exam', brandColor: '#0e7490', logoUrl: 'https://cdn.example/logo.png' }, contactId: 'c1' })
  })
  it('shows nothing when the designer is closed without a picture', async () => {
    open.mockResolvedValue(null)
    render(<ResultView {...props('https://cdn.example/p.png')} />)
    fireEvent.click(screen.getByTestId('pz-design-thumbnail'))
    await waitFor(() => expect(open).toHaveBeenCalled())
    expect(screen.queryByTestId('pz-design-result')).toBeNull()
  })
  it('reports an error instead of failing silently', async () => {
    open.mockRejectedValue(new Error('The thumbnail designer could not open.'))
    render(<ResultView {...props('https://cdn.example/p.png')} />)
    fireEvent.click(screen.getByTestId('pz-design-thumbnail'))
    await waitFor(() => expect(screen.getByTestId('pz-design-error').textContent).toMatch(/could not open/))
  })
  it('is not offered for a picture that only exists inside this browser', () => {
    render(<ResultView {...props('data:image/png;base64,AAAA')} />)
    expect(screen.queryByTestId('pz-design-thumbnail')).toBeNull()
  })
})
