/**
 * Designs taken from the Timeline Editor's Animations library and redrawn natively, so they work in the free in-browser personalization
 * preview and export (the originals are HyperFrames HTML blocks that only run in a sandboxed frame).
 *
 * Kept apart from `catalog.ts` (the synced, MIT-only catalog): these follow heygen-com/hyperframes, which is Apache-2.0, so their source
 * block and licence are recorded on each entry and in `LIBRARY_DESIGN_ATTRIBUTION`.
 */
import { registerRemotionDesignTemplates } from './registry'
import type { RemotionDesignTemplate } from './types'
import { LIBRARY_LOWER_THIRD_SPECS, makeLibraryLowerThird } from './designs/libraryLowerThirds'

export const LIBRARY_DESIGN_REPOSITORY = 'heygen-com/hyperframes'
export const LIBRARY_DESIGN_REPOSITORY_URL = 'https://github.com/heygen-com/hyperframes'
export const LIBRARY_DESIGN_LICENSE = 'Apache-2.0'
export const LIBRARY_DESIGN_ATTRIBUTION = 'Lower-third designs follow the HyperFrames library blocks (heygen-com/hyperframes, Apache-2.0).'

const lowerThirds: RemotionDesignTemplate[] = LIBRARY_LOWER_THIRD_SPECS.map((spec) => ({
  id: spec.id,
  name: spec.name,
  description: spec.description,
  category: 'lower-third',
  source: {
    repository: LIBRARY_DESIGN_REPOSITORY,
    repositoryUrl: LIBRARY_DESIGN_REPOSITORY_URL,
    sourcePath: `blocks/${spec.block}`,
    license: LIBRARY_DESIGN_LICENSE,
    attribution: LIBRARY_DESIGN_ATTRIBUTION,
  },
  component: makeLibraryLowerThird(spec),
  textSlots: [
    { key: 'businessName', field: 'businessName', label: 'Name', primary: true },
    { key: 'offer', field: 'offer', label: 'Title' },
  ],
  colors: [{ role: 'accent', label: 'Accent colour' }, { role: 'text', label: 'Text colour' }],
  media: [],
  animation: { durationInFrames: 36, delayInFrames: 0, easing: 'ease-out' },
  placement: { x: 0.5, y: 0.5, scale: 1, opacity: 1, animation: 'none' },
  aspectRatios: ['16:9', '9:16', '1:1', '4:5'],
  requiredMedia: [],
  capabilities: {
    preview: true,
    browserExport: true,
    notes: 'Plain DOM and CSS driven by the Remotion frame, like the other designs. Redrawn from the HyperFrames block, so it needs no sandbox.',
  },
  previewCompatible: true,
}))

export const LIBRARY_DESIGN_TEMPLATES: RemotionDesignTemplate[] = [...lowerThirds]

registerRemotionDesignTemplates(LIBRARY_DESIGN_TEMPLATES)
