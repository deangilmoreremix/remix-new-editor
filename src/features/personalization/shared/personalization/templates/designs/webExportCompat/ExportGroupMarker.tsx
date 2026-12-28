/**
 * Makes the web renderer composite an element with `opacity < 1` AS A GROUP, like a browser does.
 *
 * Reproduced (probes `d2-op-*` in docs/remotion-upgrade/harness/fx-probes.tsx): the renderer applies an element's opacity to the element's own
 * paint and every descendant separately, so a card at `opacity: .5` that holds an opaque picture lets the card's own fill show THROUGH the picture
 * (a picture inside a half-faded card came out 7 to 19 RGB levels brighter on average than the preview). Only an element that contains a descendant
 * with a `mix-blend-mode` is drawn as an isolated group (source: `getElementsNeedingIsolation`, `index.mjs` of @remotion/web-renderer), and then its
 * opacity is applied once to the composed group. This marker is that descendant: an empty 1x1 transparent box with `mix-blend-mode: multiply`, which
 * paints nothing and, in the live preview, is not rendered at all (it returns null unless the export-compat mode is on). Place it as the FIRST child
 * of the element that carries the opacity (it must be inside the nearest stacking context, i.e. that element).
 */
import React from 'react'
import { useWebExportCompat } from './compat'

export const ExportGroupMarker: React.FC = () => {
  const exporting = useWebExportCompat()
  if (!exporting) return null
  return <div aria-hidden data-export-group-marker style={{ position: 'absolute', left: 0, top: 0, width: 1, height: 1, mixBlendMode: 'multiply', pointerEvents: 'none' }} />
}
