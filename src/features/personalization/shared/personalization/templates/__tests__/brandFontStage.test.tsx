// @vitest-environment jsdom
import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'

vi.mock('remotion', async (importOriginal) => {
  const actual = await importOriginal<Record<string, unknown>>()
  const AbsoluteFill = ({ children, style, ...rest }: { children?: React.ReactNode; style?: React.CSSProperties }) => <div style={style} {...rest}>{children}</div>
  return { ...actual, AbsoluteFill }
})

import { DesignStage } from '../designs/shared'
import { DESIGN_FONT_STACK } from '../typography'

const props = (fontFamily?: string) => ({
  colors: {}, media: {}, box: { leftPx: 0, topPx: 0, widthPx: 1080, heightPx: 1920 }, width: 1080, height: 1920, frame: 0, fps: 30, opacity: 1, color: '#fff', fontFamily,
}) as never

describe('a Remotion design stage and the brand font', () => {
  it('hands the design the brand font through a CSS variable, with the bundled face as the fallback', () => {
    const { container } = render(<DesignStage designId="demo" props={props('brand:Oswald')}>x</DesignStage>)
    const stage = container.querySelector('[data-remotion-design]') as HTMLElement
    const stack = stage.style.getPropertyValue('--design-font-stack')
    expect(stack).toContain('Capite Oswald')
    expect(stack.endsWith(DESIGN_FONT_STACK)).toBe(true)
  })
  it('sets nothing for a design with no brand font, or a font the editor does not embed', () => {
    for (const f of [undefined, 'georgia', 'brand:Papyrus']) {
      const { container, unmount } = render(<DesignStage designId="demo" props={props(f)}>x</DesignStage>)
      expect((container.querySelector('[data-remotion-design]') as HTMLElement).style.getPropertyValue('--design-font-stack')).toBe('')
      unmount()
    }
  })
})
