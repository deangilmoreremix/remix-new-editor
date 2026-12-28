// Mounts the Video response request on its own so a real browser can run it (bundled by tests/e2e/video-response.spec.js).
import { createRoot } from 'react-dom/client';
import { PageContext } from '../../../src/lib/landingPages/editor/context.js';
import { VideoResponseRequest, VIDEO_RESPONSE_DEFAULTS } from '../../../src/lib/landingPages/editor/videoResponse.jsx';

createRoot(document.getElementById('root')).render(
  <PageContext.Provider value={{ page: { id: 'page00001' }, tokens: {}, handlers: {}, preview: false }}>
    <VideoResponseRequest {...VIDEO_RESPONSE_DEFAULTS} maxSeconds={30} />
  </PageContext.Provider>,
);
