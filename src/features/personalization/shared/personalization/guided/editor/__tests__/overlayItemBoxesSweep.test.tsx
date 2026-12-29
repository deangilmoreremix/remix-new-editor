// @vitest-environment jsdom
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { OverlayItemBoxes } from '../OverlayItemBoxes'
import { defaultShape } from '../../../preview/shapes'
import { listOverlayItems } from '../../../preview/overlayItems'

afterEach(cleanup)
describe('OverlayItemBoxes: shape on a motion path', () => {
  it('shows the area the selected shape covers over its trip, spanning more than its own box', () => {
    const mover = defaultShape('circle', 'shape-circle-1', { x: 0.1, y: 0.2, width: 0.05, height: 0.05, motionPath: { preset: 's-curve', dx: 0.6, dy: 0.4, delay: 0, duration: 60 } })
    const items = listOverlayItems({ shapes: [mover], width: 1920, height: 1080 })
    const props = { items, shapes: [mover], multiIds: [], factor: 0.5, compW: 1920, compH: 1080, fps: 30, stageRef: { current: null }, videoFrame: 0, liveOn: false, snapOn: false, snapOthers: [], canMove: () => false, onSelect: vi.fn(), onPatch: vi.fn(), onAction: vi.fn(), onGuides: vi.fn() }
    render(<OverlayItemBoxes {...props} selectedId="shape-circle-1" />)
    const sweep = screen.getByTestId('overlay-sweep-shape-circle-1')
    expect(parseFloat(sweep.style.width)).toBeGreaterThan(0.6 * 1920 * 0.5)
    const own = screen.getByTestId('overlay-item-shape-circle-1')
    expect(parseFloat(own.style.width)).toBeLessThan(parseFloat(sweep.style.width) / 4)
    cleanup()
    render(<OverlayItemBoxes {...props} selectedId={null} />)
    expect(screen.queryByTestId('overlay-sweep-shape-circle-1')).toBeNull()
  })
})
