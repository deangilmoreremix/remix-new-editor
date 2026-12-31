/**
 * Slice masonry2: the Scale of the export that is running (the export Scale setting: 0.5 for a smaller file, 2 for a larger one).
 *
 * The web renderer lays the page out at the composition size and draws every element onto its output canvas multiplied by this scale. A `<canvas>` element
 * is drawn with `drawImage`, so a bitmap made at 1x is resampled by the scale (blurred at 2, aliased at 0.5): `MasonryCardsCanvasExport` makes its bitmap
 * at this scale instead. The preview (Player) never sets it, so it stays 1.
 */
let current = 1

/** The scale of the render in progress (1 outside an export). */
export function getExportRenderScale(): number {
  return current
}

/** Runs `render` with the export scale set (restored afterwards, also when it throws). A non-finite or non-positive scale means 1. */
export async function withExportRenderScale<T>(scale: number | undefined, render: () => Promise<T>): Promise<T> {
  const before = current
  current = typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1
  try {
    return await render()
  } finally {
    current = before
  }
}
