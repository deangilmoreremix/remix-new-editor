// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ImageEditorModal from '../image-editor/ImageEditorModal'

vi.mock('../image-editor/normalizeImage', () => ({
  normalizeImageDataUrl: async (dataUrl: string) => dataUrl,
  ensureModelSupportedImage: async (dataUrl: string) => dataUrl,
}))
vi.mock('@ohb/shared/api/openaiImage', () => ({ editImage: vi.fn() }))
vi.mock('../image-editor/responsesVisionApi', () => ({
  responsesSmartEditStream: vi.fn(),
  analyzePersonalizationImages: vi.fn(),
  validatePersonalizationImageEdit: vi.fn(),
}))
const editSmartVideoGoImage = vi.hoisted(() => vi.fn())
vi.mock('../image-editor/imageEditApi', () => ({ editSmartVideoGoImage }))

// The vanilla Photo Editor overlay is mocked: its own behaviour is covered by its own tests.
const openPhotoEditor = vi.hoisted(() => vi.fn())
vi.mock('../../../../../components/photo-editor/index.js', () => ({ openPhotoEditor }))

// jsdom has no canvas image pipeline: replace the encoder with a deterministic one.
const encode = vi.hoisted(() => vi.fn())
vi.mock('../image-editor/freeEditorResult', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../image-editor/freeEditorResult')>()),
  encodeFreeEditorResult: encode,
  browserEncodeDeps: () => ({}),
}))

const PNG = 'data:image/png;base64,iVBORw0KGgo='
const asset = { id: 'p1', name: 'Photo', imageUrl: PNG, originalImageUrl: PNG, category: 'product' as const, source: 'discovered' as const, businessName: 'Acme', industry: 'Retail' }

describe('SmartVid Free Editor entry points in the personalization image editor', () => {
  let handle: { close: ReturnType<typeof vi.fn> }
  beforeEach(() => {
    handle = { close: vi.fn() }
    openPhotoEditor.mockReset().mockReturnValue(handle)
    editSmartVideoGoImage.mockReset()
    encode.mockReset().mockResolvedValue({ dataUrl: 'data:image/png;base64,RlJFRQ==', transparent: true, width: 10, height: 10, shrunk: false })
  })
  afterEach(() => cleanup())

  const mount = (extra: Partial<React.ComponentProps<typeof ImageEditorModal>> = {}) => {
    const onClose = vi.fn(); const onApply = vi.fn(async () => {})
    const view = render(<ImageEditorModal open asset={asset} onClose={onClose} onApply={onApply} {...extra} />)
    return { onClose, onApply, ...view }
  }

  it('adds one SmartVid Free Editor button in simple mode and leaves every existing control in place', () => {
    mount()
    expect(screen.getByTestId('image-editor-free-editor-simple').textContent).toMatch(/SmartVid Free Editor/)
    for (const label of ['Advanced Edit', 'Safe Area', 'Use Edited Asset', 'Remove Background', 'Ask SmartVid AI']) expect(screen.getAllByText(label).length, label).toBeGreaterThan(0)
  })

  it('adds one SmartVid Free Editor item to the advanced rail, after the Mask button, without changing the groups', () => {
    mount()
    fireEvent.click(screen.getByText('Advanced Edit'))
    const rail = screen.getByTestId('image-editor-free-editor-rail')
    expect(rail.textContent).toMatch(/SmartVid Free Editor/)
    expect(screen.getByText('Select / Mask Area')).toBeTruthy()
    for (const group of ['Background', 'Objects', 'Smart', 'Effects', 'Transform', 'People', 'Product', 'Brand', 'Text', 'Scene', 'Video']) expect(screen.getAllByText(group).length, group).toBeGreaterThan(0)
  })

  it('opens the Photo Editor on the current image and never calls the paid image-edit API', async () => {
    mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalledTimes(1))
    const opts = openPhotoEditor.mock.calls[0][0]
    expect(opts.title).toBe('SmartVid Photo Editor')
    expect(opts.imageBlob).toBeInstanceOf(Blob)
    expect(opts.imageBlob.type).toBe('image/png')
    expect(editSmartVideoGoImage).not.toHaveBeenCalled()
  })

  it('only opens one SmartVid Free Editor at a time', async () => {
    mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalledTimes(1))
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await act(async () => { await Promise.resolve() })
    expect(openPhotoEditor).toHaveBeenCalledTimes(1)
  })

  it('"Use this image" adds a local version that can be applied, and the host receives model "local"', async () => {
    const { onApply } = mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalled())
    await act(async () => { await openPhotoEditor.mock.calls[0][0].onDone({ blob: new Blob(['x'], { type: 'image/png' }), type: 'image/png', width: 10, height: 10, projectJson: '{}' }) })
    expect(encode).toHaveBeenCalledTimes(1)
    await waitFor(() => expect((screen.getByText('Use Edited Asset').closest('button') as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(screen.getByText('Use Edited Asset'))
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1))
    const result = (onApply.mock.calls[0] as unknown as [any])[0]
    expect(result).toMatchObject({ operation: 'local_adjustments', model: 'local', transparent: true, dataUrl: 'data:image/png;base64,RlJFRQ==' })
    expect(editSmartVideoGoImage).not.toHaveBeenCalled()
  })

  it('cancelling the SmartVid Free Editor adds no version and allows opening it again', async () => {
    mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalledTimes(1))
    act(() => { openPhotoEditor.mock.calls[0][0].onCancel() })
    expect((screen.getByText('Use Edited Asset').closest('button') as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalledTimes(2))
  })

  it('a failed encode shows the message instead of adding a version', async () => {
    encode.mockRejectedValueOnce(new Error('That image is over 10 MB even after shrinking it.'))
    mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalled())
    await act(async () => { await openPhotoEditor.mock.calls[0][0].onDone({ blob: new Blob(['x']), type: 'image/png', width: 1, height: 1, projectJson: '{}' }) })
    await waitFor(() => expect(screen.getByText(/over 10 MB/)).toBeTruthy())
    expect((screen.getByText('Use Edited Asset').closest('button') as HTMLButtonElement).disabled).toBe(true)
  })

  // The dialog's key handler is attached by an effect keyed on `onClose`; a fresh `onClose` re-runs it once the dialog has rendered.
  const mountWithKeys = () => {
    const first = mount()
    const onClose = vi.fn()
    first.rerender(<ImageEditorModal open asset={asset} onClose={onClose} onApply={first.onApply} />)
    return { ...first, onClose }
  }

  it('sanity: Escape closes this dialog when the SmartVid Free Editor is not open', () => {
    const { onClose } = mountWithKeys()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('Escape closes only the SmartVid Free Editor, not this dialog, while it is open', async () => {
    const { onClose } = mountWithKeys()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalled())
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).not.toHaveBeenCalled()
    act(() => { openPhotoEditor.mock.calls[0][0].onCancel() })
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('closing this dialog closes the SmartVid Free Editor too', async () => {
    const { rerender, onClose, onApply } = mount()
    fireEvent.click(screen.getByTestId('image-editor-free-editor-simple'))
    await waitFor(() => expect(openPhotoEditor).toHaveBeenCalled())
    rerender(<ImageEditorModal open={false} asset={asset} onClose={onClose} onApply={onApply} />)
    expect(handle.close).toHaveBeenCalled()
  })
})
