// @vitest-environment jsdom
/** The preview layer must not lose an update when the sandboxed frame takes a long time to appear. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { createElement } from 'react'

const update = vi.fn()
const frame = vi.fn()
let openGate: () => void = () => {}
const gate = new Promise<void>((resolve) => { openGate = resolve })
vi.mock('../../../../../../lib/editor/remotion/codePreviewClient.js', async () => {
  await gate
  return { createCodePreview: () => ({ update, frame, destroy: vi.fn() }) }
})
vi.mock('../libraryAnimations', () => ({ libraryPreviewModel: vi.fn(async () => ({ layers: [{ id: 'a' }] })) }))

import { LibraryAnimationsLayer } from '../LibraryAnimationsLayer'

afterEach(() => cleanup())

describe('LibraryAnimationsLayer', () => {
  it('sends the model once the frame exists, however late it appears', async () => {
    render(createElement(LibraryAnimationsLayer, { animations: [], width: 1280, height: 720, fps: 30, frame: 12, durationInFrames: 300 }))
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    expect(update).not.toHaveBeenCalled() // the frame has not loaded yet
    await act(async () => { openGate(); await new Promise((r) => setTimeout(r, 30)) })
    expect(update).toHaveBeenCalledWith({ layers: [{ id: 'a' }] })
    expect(frame).toHaveBeenLastCalledWith(12)
  })
})
