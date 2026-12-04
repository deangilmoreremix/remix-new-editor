import { PreviewMediaModal } from './PreviewMediaModal.jsx';
import { ensureModalStyles } from './BaseModal.jsx';

/**
 * The same viewer as the media preview modal (one implementation), mounted into any element instead of opening a
 * modal. The host owns its element: unmount() releases the viewer's timers, audio, mini-player and media keys and
 * empties the host, but never removes the host itself.
 */
export class EmbeddedMediaViewer extends PreviewMediaModal {
  constructor(options = {}) {
    super({ ...options, embedded: true, closeOnBackdrop: false, closeOnEscape: false, showActions: false });
  }

  mount(host) {
    ensureModalStyles();
    this.overlay = host;
    this.state = 'open';
    host.innerHTML = this.renderBody();
    this.setupEventListeners();
    return this;
  }

  unmount() {
    this.teardown();
    if (this.overlay) this.overlay.innerHTML = '';
    this.overlay = null;
    this.state = 'closed';
  }

  // There is nothing to close in an embed; the mini-player's close button only stops playback.
  close() { this.media?.pause?.(); }

  destroy() { this.unmount(); }
}

export default EmbeddedMediaViewer;
