import '../../../src/style.css'
import '../../../src/components/modals/modal-styles.css'
import '../../../src/styles/outline-buttons.css'
// Mounts the PRODUCTION Personalization modal exactly as the app does (mount.jsx -> DemoPersonalizeProvider -> PersonalizationModal).
// Served by the repo's own vite config (real aliases), e.g. http://127.0.0.1:5313/docs/remotion-upgrade/harness/journey.html
import { openPersonalization, buildRemixSource } from '../../../src/features/personalization/mount.jsx'
window.__journeyOpen = (opts = {}) => {
  openPersonalization({ ...opts, source: buildRemixSource({ studioId: 'personalizer', studioName: 'Personalizer', prompt: 'Brand a local business video', ...(opts.mediaUrl ? { mediaUrl: opts.mediaUrl, mediaType: 'video' } : {}) }), access: opts.access || 'authenticated' })
}
window.__ready = true
// Test seam for the journey scripts: drive the live preview the way its transport controls do (seek / play / pause).
import * as PreviewControls from '../../../src/features/personalization/shared/personalization/preview/PreviewControls'
window.__pz = { seek: PreviewControls.seekPreviewTo, play: PreviewControls.togglePreviewPlay, pause: PreviewControls.pausePreview, player: () => PreviewControls.previewPlayerRef.current }
