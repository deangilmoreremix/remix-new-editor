// @vitest-environment jsdom
/**
 * The exported video ignores a `perspective` set on a parent element, so the community-chat tilt came out
 * flatter than the preview. `InlinePerspective` moves the perspective into the tilted child's own transform.
 */
import React from 'react'
import { afterEach, describe, it, expect, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'

const clock = vi.hoisted(() => ({ frame: 0 }))
vi.mock('remotion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('remotion')>()
  return { ...actual, useCurrentFrame: () => clock.frame }
})

import { InlinePerspective } from '../designs/batch3a/batch3aShared'

const Upstream = () => {
  // Same shape as the frozen community-chat: root with a parent perspective, first child carries the tilt.
  const deg = 8 - clock.frame
  return (
    <div data-testid="root" style={{ perspective: 1500 }}>
      <div data-testid="tilted" style={{ transform: `rotateX(6deg) rotateY(${deg}deg)` }} />
    </div>
  )
}

describe('InlinePerspective', () => {
  afterEach(cleanup)

  it('moves the parent perspective into the tilted child and keeps its rotation', () => {
    clock.frame = 0
    const { getByTestId } = render(<InlinePerspective perspectivePx={1500}><Upstream /></InlinePerspective>)
    expect(getByTestId('root').style.perspective).toBe('none')
    expect(getByTestId('tilted').style.transform).toBe('perspective(1500px) rotateX(6deg) rotateY(8deg)')
  })

  it('re-applies it after the upstream rewrites the transform on a later frame, without doubling it', () => {
    clock.frame = 0
    const { getByTestId, rerender } = render(<InlinePerspective perspectivePx={1500}><Upstream /></InlinePerspective>)
    for (const frame of [1, 2, 40]) {
      clock.frame = frame
      rerender(<InlinePerspective perspectivePx={1500}><Upstream /></InlinePerspective>)
      const t = getByTestId('tilted').style.transform
      expect(t).toBe(`perspective(1500px) rotateX(6deg) rotateY(${8 - frame}deg)`)
      expect(t.match(/perspective\(/g)).toHaveLength(1)
    }
  })
})
