import { PreviewMediaModal } from './PreviewMediaModal.jsx';

/**
 * Plays a single clip. It is the same viewer as the media preview (one
 * implementation, so every viewing enhancement is available here too), without
 * the Add / Use actions, and it starts muted like before.
 */
export class VideoPlayerModal extends PreviewMediaModal {
  constructor(options = {}) {
    super({
      ...options,
      title: options.title || 'Video Player',
      size: 'large',
      mediaUrl: options.url || options.mediaUrl || '',
      mediaType: options.mediaType || 'video',
      showActions: false,
      autoplay: options.autoplay !== false,
    });
    this.url = this.mediaUrl;
    this.videoTitle = options.title || '';
  }
}

export default VideoPlayerModal;
