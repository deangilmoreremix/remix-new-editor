// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

vi.mock('../../../../../cinegen/components/edit/stock-media-popup', () => ({
  StockMediaPopup: ({ onAdd }: any) => (
    <button onClick={() => onAdd({ id: 'o1', source: 'openverse', name: 'Pic', src: 'https://x/p.jpg', mustCopy: true, commercialOk: true, creditLine: '"Pic" by Z', provenance: { provider: 'openverse:flickr', assetId: 'o1', creator: 'Z', license: 'by 2.0', creditLine: '"Pic" by Z', importedAt: '2020-01-01T00:00:00.000Z' } }, 'images')}>pick</button>
  ),
}))
import { StockMediaPicker } from '../StockMediaPicker'

describe('StockMediaPicker provenance and audio', () => {
  it('passes typed provenance (with a fresh import time) to onCredit', async () => {
    vi.stubGlobal('DataTransfer', class { files: File[] = []; items = { add: (f: File) => { this.files.push(f) } } })
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 200, blob: async () => new Blob(['x'], { type: 'image/jpeg' }) }))
    const onCredit = vi.fn()
    render(<StockMediaPicker videos={false} onUrl={vi.fn()} onFiles={vi.fn()} onCredit={onCredit} />)
    fireEvent.click(screen.getByTestId('pz-stock-open'))
    fireEvent.click(screen.getByText('pick'))
    await waitFor(() => expect(onCredit).toHaveBeenCalled())
    const [line, , prov] = onCredit.mock.calls[0]
    expect(line).toBe('"Pic" by Z')
    expect(prov.assetId).toBe('o1')
    expect(prov.importedAt).not.toBe('2020-01-01T00:00:00.000Z')
    vi.unstubAllGlobals()
  })
  it('shows the audio entry only when the host handles audio imports', () => {
    const { rerender } = render(<StockMediaPicker videos={false} onUrl={vi.fn()} onFiles={vi.fn()} />)
    expect(screen.queryByTestId('pz-audio-open')).toBeNull()
    rerender(<StockMediaPicker videos={false} onUrl={vi.fn()} onFiles={vi.fn()} audio onAudio={vi.fn()} />)
    fireEvent.click(screen.getByTestId('pz-audio-open'))
    expect(screen.getByTestId('oa-picker')).toBeTruthy()
  })
})
