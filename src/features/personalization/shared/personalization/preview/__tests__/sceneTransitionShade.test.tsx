import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { SceneTransitionSide } from '../SceneTransition'

// Found in the real modal (final27): overlays carry zIndex up to the thousands. The preview honours it, the web renderer paints in tree
// order, so a shade without a top zIndex left logo and text unshaded in the preview but darkened them in the exported MP4.
describe('2D transition shade sits above every overlay', () => {
  for (const id of ['flip-2d', 'cube-2d'] as const) {
    it(`${id}: the shade has a zIndex above the highest overlay (layerZIndex tops out below 10000 plus the end card)`, () => {
      const html = renderToStaticMarkup(
        <SceneTransitionSide id={id} direction="entering" progress={0.8} durationFrames={15} width={1920} height={1080}>
          <div style={{ zIndex: 6599 }}>overlay</div>
        </SceneTransitionSide>,
      )
      const m = html.match(/background:#000;opacity:([\d.]+);pointer-events:none;z-index:(\d+)/)
      expect(m).not.toBeNull()
      expect(Number(m![2])).toBeGreaterThan(10000)
      expect(Number(m![1])).toBeGreaterThan(0)
    })
  }
})
