import '../../../src/style.css'
import '../../../src/components/modals/modal-styles.css'
import '../../../src/styles/outline-buttons.css'
// Mounts the PRODUCTION Personalization modal exactly as the app does (mount.jsx -> DemoPersonalizeProvider -> PersonalizationModal).
// Served by the repo's own vite config (real aliases), e.g. http://127.0.0.1:5313/docs/remotion-upgrade/harness/journey.html
import { openPersonalization, buildRemixSource } from '../../../src/features/personalization/mount.jsx'
window.__journeyOpen = (opts = {}) => {
  openPersonalization({ ...opts, source: buildRemixSource({ studioId: 'personalizer', studioName: 'Personalizer', prompt: 'Brand a local business video' }), access: opts.access || 'authenticated' })
}
window.__ready = true
