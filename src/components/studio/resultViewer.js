/**
 * The shared media viewer as a studio's finished-video preview.
 *
 *   const handle = mountResultViewer(box, { url });
 *   if (!handle) { ...keep the plain <video> the studio already builds... }
 *   handle.media            // the viewer's real <video class="media-el"> (use it wherever the studio read its own <video>)
 *   releaseResultViewer(handle)   // before a new result replaces it, and when the studio is torn down
 *
 * Never throws and never leaves a blank result: on any failure it returns null with `box` untouched, so the caller keeps
 * its existing plain video. The viewer's element is a real <video> (src attribute set on creation), so existing
 * querySelector('video') / getAttribute('src') code keeps working.
 */
import { EmbeddedMediaViewer } from '../modals/EmbeddedMediaViewer.jsx';

/**
 * @param {HTMLElement} box   the element that holds the result (its children are NOT removed until the viewer is up)
 * @param {{ url: string, autoplay?: boolean, loop?: boolean, compact?: boolean, maxHeight?: string, mediaClass?: string,
 *           label?: string, replace?: boolean }} o
 *   replace (default true): remove the box's existing children once the viewer is mounted (the plain video)
 * @returns {{ viewer: EmbeddedMediaViewer, host: HTMLElement, media: HTMLVideoElement|null, unmount: () => void } | null}
 */
export function mountResultViewer(box, o = {}) {
  if (!box || !o.url || typeof document === 'undefined') return null;
  const host = document.createElement('div');
  host.className = 'result-shared-viewer';
  host.setAttribute('role', 'region');
  host.setAttribute('aria-label', o.label || 'Video viewer');
  if (o.maxHeight) host.style.setProperty('--pm-max-h', o.maxHeight);
  host.style.width = '100%';
  host.style.minWidth = '0';
  try {
    const viewer = new EmbeddedMediaViewer({
      mediaUrl: o.url, mediaType: 'video', autoplay: o.autoplay !== false, loop: o.loop !== false, compact: o.compact !== false,
      remember: false, mediaClass: o.mediaClass || '',
    });
    viewer.mount(host);
    const media = host.querySelector('video.media-el');
    if (!media) { try { viewer.unmount(); } catch { /* nothing to release */ } return null; }
    if (o.replace !== false) {
      box.querySelectorAll('video').forEach((v) => { try { v.pause?.(); } catch { /* ignore */ } });
      while (box.firstChild) box.removeChild(box.firstChild);
    }
    box.appendChild(host);
    return { viewer, host, media, unmount: () => releaseResultViewer({ viewer, host }) };
  } catch {
    try { host.remove(); } catch { /* not attached */ }
    return null;
  }
}

/** Releases the viewer's timers, audio and media keys and removes its host. Safe to call twice or with null. */
export function releaseResultViewer(handle) {
  if (!handle) return;
  try { handle.viewer?.unmount?.(); } catch { /* already released */ }
  try { handle.host?.remove?.(); } catch { /* already gone */ }
}

/**
 * Upgrades a studio's existing plain result <video> in place: wraps it in a holder (same place in the layout), then mounts the
 * viewer in the holder. If the viewer cannot start the plain video simply stays. Replaces nothing outside the holder.
 * @param {HTMLVideoElement|null} plain
 * @param {Parameters<typeof mountResultViewer>[1]} opts   (url defaults to plain.src)
 */
export function upgradeResultVideo(plain, opts = {}) {
  if (!plain || !plain.parentNode || typeof document === 'undefined') return null;
  const url = opts.url || plain.getAttribute('src') || plain.src;
  if (!url) return null;
  const holder = document.createElement('div');
  holder.className = opts.holderClass || 'result-viewer-holder';
  plain.parentNode.replaceChild(holder, plain);
  holder.appendChild(plain);
  const handle = mountResultViewer(holder, { ...opts, url });
  return handle;
}
