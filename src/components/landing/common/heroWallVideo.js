// The go.smartvid.app "video wall" background: personalized business videos drifting in columns.
//
// Decorative only. The poster paints first; the sources are added after the page has
// loaded and gone idle so the loop never competes with the headline, form or scripts.
// Visitors who ask for reduced motion keep the still poster. Phones get the smaller file.

const SOURCES = [
  ['/landing/hero-bg-sm.mp4', '(max-width: 767px)'],
  ['/landing/hero-bg.mp4', ''],
];

/** @returns {{ el: HTMLVideoElement, cleanup: () => void }} */
export function createHeroWallVideo() {
  const video = document.createElement('video');
  video.className = 'h-full w-full object-cover opacity-55';
  video.muted = true;
  video.defaultMuted = true;
  video.loop = true;
  video.autoplay = true;
  video.playsInline = true;
  video.preload = 'none';
  video.poster = '/landing/hero-bg-poster.jpg';
  video.tabIndex = -1;
  video.setAttribute('muted', '');
  video.setAttribute('playsinline', '');
  video.setAttribute('aria-hidden', 'true');

  const motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  let sourcesAdded = false;
  let idleId = 0;
  let loadHandler = null;
  const idle = window.requestIdleCallback || ((cb) => window.setTimeout(cb, 200));
  const cancelIdle = window.cancelIdleCallback || window.clearTimeout;

  const addSources = () => {
    idleId = 0;
    if (sourcesAdded || motionQuery?.matches) return;
    sourcesAdded = true;
    SOURCES.forEach(([src, media]) => {
      const source = document.createElement('source');
      source.src = src;
      source.type = 'video/mp4';
      if (media) source.media = media;
      video.appendChild(source);
    });
    video.load();
    video.play?.()?.catch?.(() => {});
  };
  const scheduleSources = () => {
    if (sourcesAdded || idleId || motionQuery?.matches) return;
    idleId = idle(addSources, { timeout: 1500 });
  };
  const start = () => {
    if (document.readyState === 'complete') scheduleSources();
    else {
      loadHandler = () => scheduleSources();
      window.addEventListener('load', loadHandler, { once: true });
    }
  };
  const onMotionChange = () => {
    if (motionQuery.matches) video.pause();
    else if (sourcesAdded) video.play?.()?.catch?.(() => {});
    else start();
  };
  motionQuery?.addEventListener?.('change', onMotionChange);
  start();

  const cleanup = () => {
    if (loadHandler) window.removeEventListener('load', loadHandler);
    if (idleId) cancelIdle(idleId);
    motionQuery?.removeEventListener?.('change', onMotionChange);
    video.pause();
  };

  return { el: video, cleanup };
}
