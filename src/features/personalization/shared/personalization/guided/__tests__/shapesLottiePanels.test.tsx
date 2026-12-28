// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { createDefaultPreviewSettings } from '../../preview/presets'
import { defaultLottieClip } from '../../preview/lottie'
import { defaultShape } from '../../preview/shapes'
import fixture from '../../preview/__tests__/fixtures/spin-square.json'

vi.mock('../../DemoPersonalizeProvider', () => ({ useDemoPersonalize: vi.fn() }))
import { useDemoPersonalize } from '../../DemoPersonalizeProvider'
import { ShapesPanel } from '../ShapesPanel'
import { LottiePanel } from '../LottiePanel'
import type { PreviewInputProps } from '../../preview/types'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const inputProps = { posterUrl: null } as unknown as PreviewInputProps
const setup = (extra: Record<string, unknown> = {}) => {
  const update = vi.fn()
  vi.mocked(useDemoPersonalize).mockImplementation(() => ({ previewSettings: { ...createDefaultPreviewSettings(), ...extra }, updatePreviewComposition: update }) as unknown as ReturnType<typeof useDemoPersonalize>)
  return update
}
const lastPatch = (update: ReturnType<typeof vi.fn>) => update.mock.calls.at(-1)![0] as Record<string, any>

describe('ShapesPanel', () => {
  it('is collapsed until opened, and adds each kind through updatePreviewComposition', () => {
    const update = setup()
    render(<ShapesPanel inputProps={inputProps} />)
    expect(screen.queryByTestId('shape-add-star')).toBeNull()
    fireEvent.click(screen.getByTestId('shapes-toggle-panel'))
    fireEvent.click(screen.getByTestId('shape-add-star'))
    const p = lastPatch(update)
    expect(p.shapes).toHaveLength(1)
    expect(p.shapes[0]).toMatchObject({ kind: 'star', visible: true, points: 5 })
    fireEvent.click(screen.getByTestId('shape-add-counter'))
    expect(lastPatch(update).shapes[0].kind).toBe('counter')
  })

  it('edits the selected shape: size, rotation, opacity, timing and entrance, and keeps the other shapes', () => {
    const a = defaultShape('rect', 'shape-rect-1')
    const b = defaultShape('star', 'shape-star-1')
    const update = setup({ shapes: [a, b] })
    render(<ShapesPanel inputProps={inputProps} />)
    fireEvent.click(screen.getByTestId('shapes-toggle-panel'))
    fireEvent.click(screen.getByTestId('shape-select-shape-star-1'))
    fireEvent.change(screen.getByTestId('shape-rotation'), { target: { value: '45' } })
    expect(lastPatch(update).shapes).toEqual([a, { ...b, rotation: 45 }])
    fireEvent.change(screen.getByTestId('shape-opacity'), { target: { value: '50' } })
    expect(lastPatch(update).shapes[1].opacity).toBe(0.5)
    fireEvent.change(screen.getByTestId('shape-start'), { target: { value: '1.5' } })
    expect(lastPatch(update).shapes[1].startFrame).toBe(45)
    fireEvent.change(screen.getByTestId('shape-animation'), { target: { value: 'pop' } })
    expect(lastPatch(update).shapes[1].animation).toBe('pop')
    fireEvent.change(screen.getByTestId('shape-points'), { target: { value: '7' } })
    expect(lastPatch(update).shapes[1].points).toBe(7)
  })

  it('shows counter and progress-bar fields only for those kinds, and removes a shape', () => {
    const update = setup({ shapes: [defaultShape('counter', 'shape-counter-1'), defaultShape('progress-bar', 'shape-progress-bar-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    fireEvent.click(screen.getByTestId('shapes-toggle-panel'))
    fireEvent.click(screen.getByTestId('shape-select-shape-counter-1'))
    fireEvent.change(screen.getByTestId('shape-to'), { target: { value: '500' } })
    expect(lastPatch(update).shapes[0].to).toBe(500)
    expect(screen.queryByTestId('shape-value')).toBeNull()
    fireEvent.click(screen.getByTestId('shape-select-shape-progress-bar-1'))
    fireEvent.change(screen.getByTestId('shape-value'), { target: { value: '35' } })
    expect(lastPatch(update).shapes[1].value).toBe(35)
    expect(screen.queryByTestId('shape-to')).toBeNull()
    fireEvent.click(screen.getByTestId('shape-delete'))
    expect(lastPatch(update).shapes).toHaveLength(1)
  })

  it('removing the last shape clears the saved field so the project looks untouched', () => {
    const update = setup({ shapes: [defaultShape('rect', 'shape-rect-1')] })
    render(<ShapesPanel inputProps={inputProps} />)
    fireEvent.click(screen.getByTestId('shapes-toggle-panel'))
    fireEvent.click(screen.getByTestId('shape-select-shape-rect-1'))
    fireEvent.click(screen.getByTestId('shape-delete'))
    expect(lastPatch(update)).toEqual({ shapes: undefined })
  })
})

describe('LottiePanel', () => {
  const file = (text: string, name = 'anim.json') => new File([text], name, { type: 'application/json' })
  const upload = (f: File) => fireEvent.change(screen.getByTestId('lottie-file'), { target: { files: [f] } })

  it('imports a valid animation and saves it as a clip with defaults', async () => {
    const update = setup()
    render(<LottiePanel />)
    fireEvent.click(screen.getByTestId('lottie-toggle-panel'))
    upload(file(JSON.stringify(fixture), 'spin.json'))
    await waitFor(() => expect(update).toHaveBeenCalled())
    const clip = lastPatch(update).lotties[0]
    expect(clip).toMatchObject({ name: 'spin', loop: true, speed: 1, opacity: 1, rotation: 0, startFrame: 0, visible: true })
    expect(clip.data.fr).toBe(30)
    await waitFor(() => expect(screen.getByTestId('lottie-message').textContent).toMatch(/200 x 200, 2s at 30 fps/))
  })

  it.each([
    ['not json', /not valid JSON/],
    [JSON.stringify({ ...fixture, assets: [{ id: 'i', w: 1, h: 1, u: '', p: 'https://evil.example/a.png' }] }), /web/],
    [JSON.stringify({ ...fixture, layers: [{ ...fixture.layers[0], ks: { p: { x: 'eval(1)' } } }] }), /expressions/],
  ])('refuses an unsafe file with a reason and saves nothing (%#)', async (text, reason) => {
    const update = setup()
    render(<LottiePanel />)
    fireEvent.click(screen.getByTestId('lottie-toggle-panel'))
    upload(file(text as string))
    await waitFor(() => expect(screen.getByTestId('lottie-message').textContent).toMatch(reason as RegExp))
    expect(update).not.toHaveBeenCalled()
  })

  it('refuses a file over the size cap before reading it', async () => {
    const update = setup()
    render(<LottiePanel />)
    fireEvent.click(screen.getByTestId('lottie-toggle-panel'))
    const big = file('x')
    Object.defineProperty(big, 'size', { value: 5_000_000 })
    upload(big)
    await waitFor(() => expect(screen.getByTestId('lottie-message').textContent).toMatch(/limit/))
    expect(update).not.toHaveBeenCalled()
  })

  it('edits speed, loop, start and end of an existing clip, and removes it', () => {
    const clip = defaultLottieClip('lottie-1', 'spin', JSON.parse(JSON.stringify(fixture)))
    const update = setup({ lotties: [clip] })
    render(<LottiePanel />)
    fireEvent.click(screen.getByTestId('lottie-toggle-panel'))
    fireEvent.click(screen.getByTestId('lottie-select-lottie-1'))
    fireEvent.change(screen.getByTestId('lottie-speed'), { target: { value: '2' } })
    expect(lastPatch(update).lotties[0].speed).toBe(2)
    fireEvent.click(screen.getByTestId('lottie-loop'))
    expect(lastPatch(update).lotties[0].loop).toBe(false)
    fireEvent.change(screen.getByTestId('lottie-start'), { target: { value: '1' } })
    expect(lastPatch(update).lotties[0].startFrame).toBe(30)
    fireEvent.change(screen.getByTestId('lottie-end'), { target: { value: '3' } })
    expect(lastPatch(update).lotties[0].endFrame).toBe(90)
    fireEvent.click(screen.getByTestId('lottie-remove-lottie-1'))
    expect(lastPatch(update)).toEqual({ lotties: undefined })
  })
})
