// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

// The real popup searches Pexels/Pixabay; here it just offers one result of each kind so the add logic is what is tested.
vi.mock('../../../../../cinegen/components/edit/stock-media-popup', () => ({
  StockMediaPopup: ({ onAdd, kinds }: any) => {
    const [err, setErr] = (require('react') as typeof import('react')).useState('')
    const add = (item: any, kind: string) => Promise.resolve(onAdd(item, kind)).catch((e: Error) => setErr(e.message))
    return (
      <div data-testid="popup" data-kinds={(kinds || []).join(',')}>
        <button onClick={() => add({ id: 'p1', source: 'pexels', name: 'Pexels photo', src: 'https://images.pexels.com/p.jpeg' }, 'images')}>pexels-image</button>
        <button onClick={() => add({ id: 'p2', source: 'pexels', name: 'Pexels vid', src: 'https://videos.pexels.com/v.mp4' }, 'videos')}>pexels-video</button>
        <button onClick={() => add({ id: 'x1', source: 'pixabay', name: 'tree', src: 'https://cdn.pixabay.com/photo/t.jpg', mustCopy: true }, 'images')}>pixabay-image</button>
        <button onClick={() => add({ id: 'x2', source: 'pixabay', name: 'sea', src: 'https://cdn.pixabay.com/video/s.mp4' }, 'videos')}>pixabay-video</button>
        {err && <div role="alert">{err}</div>}
      </div>
    )
  },
}))

import { StockMediaPicker } from '../StockMediaPicker'

const okBlob = (type: string) => ({ ok: true, status: 200, blob: async () => new Blob(['x'], { type }) })

describe('StockMediaPicker', () => {
  const onUrl = vi.fn()
  const onFiles = vi.fn()
  let fetchMock: ReturnType<typeof vi.fn>
  beforeEach(() => {
    // jsdom has no DataTransfer (browsers do): a minimal stand-in that keeps the added files.
    vi.stubGlobal('DataTransfer', class { files: File[] = []; items = { add: (f: File) => { this.files.push(f) } } })
    onUrl.mockClear(); onFiles.mockClear(); fetchMock = vi.fn(); vi.stubGlobal('fetch', fetchMock) })
  afterEach(() => vi.unstubAllGlobals())

  const open = (videos = true) => { render(<StockMediaPicker videos={videos} onUrl={onUrl} onFiles={onFiles} />); fireEvent.click(screen.getByTestId('pz-stock-open')) }

  it('offers photos only when the zone does not accept video', () => {
    open(false)
    expect(screen.getByTestId('popup').getAttribute('data-kinds')).toBe('images')
  })
  it('offers photos and videos when the zone accepts video', () => {
    open(true)
    expect(screen.getByTestId('popup').getAttribute('data-kinds')).toBe('images,videos')
  })
  it('Pexels photo becomes a real image file and closes the popup', async () => {
    fetchMock.mockResolvedValue(okBlob('image/jpeg'))
    open()
    fireEvent.click(screen.getByText('pexels-image'))
    await waitFor(() => expect(onFiles).toHaveBeenCalled())
    const files = onFiles.mock.calls[0][0] as FileList
    expect(files[0].type).toBe('image/jpeg')
    expect(onUrl).not.toHaveBeenCalled()
    await waitFor(() => expect(screen.queryByTestId('popup')).toBeNull())
  })
  it('Pexels photo falls back to the link when the file cannot be fetched', async () => {
    fetchMock.mockRejectedValue(new Error('cors'))
    open()
    fireEvent.click(screen.getByText('pexels-image'))
    await waitFor(() => expect(onUrl).toHaveBeenCalledWith('https://images.pexels.com/p.jpeg'))
    expect(onFiles).not.toHaveBeenCalled()
  })
  it('Pexels photo download has a timeout and falls back to the link when it fires', async () => {
    fetchMock.mockImplementation((_u: string, opts: { signal: AbortSignal }) => {
      expect(opts.signal).toBeInstanceOf(AbortSignal)
      return Promise.reject(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))
    })
    open()
    fireEvent.click(screen.getByText('pexels-image'))
    await waitFor(() => expect(onUrl).toHaveBeenCalledWith('https://images.pexels.com/p.jpeg'))
    expect(onFiles).not.toHaveBeenCalled()
  })
  it('Pexels video is added by link', async () => {
    open()
    fireEvent.click(screen.getByText('pexels-video'))
    await waitFor(() => expect(onUrl).toHaveBeenCalledWith('https://videos.pexels.com/v.mp4'))
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('Pixabay photo and video are downloaded directly and added as files', async () => {
    fetchMock.mockResolvedValueOnce(okBlob('image/jpeg')).mockResolvedValueOnce(okBlob('binary/octet-stream'))
    open()
    fireEvent.click(screen.getByText('pixabay-image'))
    await waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[0][0]).toBe('https://cdn.pixabay.com/photo/t.jpg') // direct: no size limit
    expect((onFiles.mock.calls[0][0] as FileList)[0].type).toBe('image/jpeg')
    fireEvent.click(screen.getByTestId('pz-stock-open'))
    fireEvent.click(screen.getByText('pixabay-video'))
    await waitFor(() => expect(onFiles).toHaveBeenCalledTimes(2))
    expect((onFiles.mock.calls[1][0] as FileList)[0].type).toBe('video/mp4') // octet-stream is corrected
    expect(onUrl).not.toHaveBeenCalled() // never hotlinked
  })
  it('Pixabay falls back to the proxy when the direct download is blocked', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('blocked')).mockResolvedValueOnce(okBlob('image/jpeg'))
    open()
    fireEvent.click(screen.getByText('pixabay-image'))
    await waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1))
    expect(fetchMock.mock.calls[1][0]).toBe(`/api/pixabay/download?url=${encodeURIComponent('https://cdn.pixabay.com/photo/t.jpg')}`)
  })
  it('every Pixabay download request carries a timeout signal', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('blocked')).mockResolvedValueOnce(okBlob('image/jpeg'))
    open()
    fireEvent.click(screen.getByText('pixabay-image'))
    await waitFor(() => expect(onFiles).toHaveBeenCalledTimes(1))
    for (const call of fetchMock.mock.calls) expect(call[1]?.signal).toBeInstanceOf(AbortSignal)
  })
  it('Pixabay copy failure shows an error and adds nothing', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('blocked')).mockResolvedValue({ ok: false, status: 413, json: async () => ({ error: { message: 'too large' } }) })
    open()
    fireEvent.click(screen.getByText('pixabay-video'))
    expect((await screen.findByRole('alert')).textContent).toMatch(/too large/)
    expect(onFiles).not.toHaveBeenCalled()
    expect(onUrl).not.toHaveBeenCalled()
    expect(screen.getByTestId('popup')).toBeTruthy()
  })
})
