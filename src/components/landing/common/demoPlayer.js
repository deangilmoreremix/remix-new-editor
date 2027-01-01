// Click-to-play demo player for the landing page.
//
// Shows a poster and a play button. Nothing is downloaded until the visitor
// clicks (no preload, no autoplay), then a real <video controls> replaces the
// poster and plays with sound controls available. Used by the Product Demo and
// Studio Demos sections.
import GUIDE_VIDEOS from '../../../data/guideVideos.json';
import PROMOS from '../../../data/promoVideos.json';
import { isShowable } from './demoQuality.js';


export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Tour video URLs for a studio slug, or null when it has no tour. */
// Guides renamed after their tour video was recorded: guide slug -> tour key.
// (Video Agent became Animation Agent; the tour files still live under video-agent.)
const TOUR_ALIASES = { 'animation-agent': 'video-agent' };

export function tourFor(slug) {
  const key = GUIDE_VIDEOS.studios?.[slug] ? slug : TOUR_ALIASES[slug];
  const t = GUIDE_VIDEOS.studios?.[key];
  if (!t) return null;
  // A studio can host its own tour (e.g. base '/guides'), the same rule the guide pages use.
  const base = `${t.base || GUIDE_VIDEOS.base}/${key}`;
  return { seconds: t.seconds, mp4: `${base}/tour.mp4`, poster: `${base}/poster.webp`, captions: `${base}/captions.vtt` };
}

/** The step-by-step reel for a studio slug (src/data/guideVideos.json, `reel`), or null when it has none. */
export function reelFor(slug) {
  const key = GUIDE_VIDEOS.studios?.[slug] ? slug : TOUR_ALIASES[slug];
  const r = GUIDE_VIDEOS.studios?.[key]?.reel;
  if (!r) return null;
  return { seconds: r.seconds, mp4: r.src, poster: r.poster };
}

/**
 * True when the Studio Demos picker has something to play for a studio: a tour or a reel that was not reviewed as broken.
 * The header's All studios menu uses it, so it never links to a demo the picker leaves out.
 */
export function hasWatchableDemo(slug) {
  return (Boolean(tourFor(slug)) && isShowable(slug, 'tour')) || (Boolean(reelFor(slug)) && isShowable(slug, 'reel'));
}

/** The narrated promo video for a studio slug (src/data/promoVideos.json), or null when it has none. */
export function promoFor(slug) {
  const p = PROMOS.studios?.[slug];
  if (!p) return null;
  return { name: p.name, seconds: p.seconds, mp4: p.src, poster: p.poster, captions: p.captions };
}

/**
 * Every narrated promo video (SmartWarmupAI, Video Outreach, Viral Video), for the demo detail views.
 * An entry without a video or poster is skipped instead of rendering a dead player.
 */
export function allPromos(promos = PROMOS) {
  return Object.entries(promos?.studios || {})
    .filter(([, p]) => p?.src && p?.poster)
    .map(([slug, p]) => ({ slug, name: p.name, seconds: p.seconds, mp4: p.src, poster: p.poster, captions: p.captions }));
}

/**
 * The Personalization chapter of the platform tour (0:30 to 3:31), for the demo detail views.
 * The captions file covers the whole tour, so its cue times stay valid for the chapter.
 */
export function personalizeTourFor(promos = PROMOS) {
  const p = promos.platform;
  const c = p?.chapters?.personalization;
  // Malformed data hides the walkthrough instead of rendering a dead player.
  if (!p?.src || !Number.isFinite(c?.start) || !Number.isFinite(c?.end) || c.end <= c.start) return null;
  return {
    name: 'How personalizing a demo works',
    seconds: c.end - c.start,
    start: c.start,
    end: c.end,
    mp4: `${p.src}#t=${c.start},${c.end}`,
    poster: p.poster,
    captions: p.captions,
  };
}

/**
 * Keep a video inside a chapter: when playback reaches `end`, pause and go back to `start`.
 * Media-fragment end times are not honoured everywhere (notably Safari). Returns the cleanup.
 */
export function clampToChapter(video, start, end) {
  const onTime = () => {
    if (video.currentTime >= end) {
      video.pause();
      video.currentTime = start;
    }
  };
  video.addEventListener('timeupdate', onTime);
  return () => video.removeEventListener('timeupdate', onTime);
}

const PLAY_ICON ='<svg class="w-8 h-8 ml-1" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';

/**
 * @param {object} o
 * @param {string} o.label       accessible name of the video
 * @param {string} o.poster      poster image URL
 * @param {string} [o.fallbackPoster] used if the poster fails to load
 * @param {string} o.src         mp4 URL
 * @param {string} [o.captions]  WebVTT URL (adds a default captions track)
 * @param {number} [o.start]   with `end`: play only this chapter (seconds); pauses and resets at `end`
 * @param {number} [o.end]
 * @param {string} [o.className] extra classes for the frame
 * @param {string} [o.onPlay]    called once when the visitor starts the video
 */
export function createDemoPlayer({ label, poster, fallbackPoster, src, captions, start: chapterStart, end: chapterEnd, className = '', onPlay }) {
  const frame = document.createElement('div');
  frame.className = `demo-player relative overflow-hidden bg-black aspect-video ${className}`.trim();
  frame.setAttribute('data-demo-player', '');

  const img = document.createElement('img');
  img.src = poster;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.className = 'absolute inset-0 w-full h-full object-cover';
  if (fallbackPoster) {
    img.addEventListener('error', () => { if (!img.src.endsWith(fallbackPoster)) img.src = fallbackPoster; }, { once: true });
  }
  frame.appendChild(img);

  const btn = document.createElement('button');
  btn.type = 'button';
  // The app's outline-buttons rule blurs and unfills every button; this overlay is a picture tile, so opt out.
  btn.setAttribute('data-keep-fill', '');
  btn.style.backdropFilter = 'none';
  btn.style.webkitBackdropFilter = 'none';
  btn.setAttribute('aria-label', `Play video: ${label}`);
  btn.className = 'absolute inset-0 w-full h-full flex items-center justify-center bg-black/30 hover:bg-black/15 transition-colors group focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 focus-visible:ring-inset';
  btn.innerHTML = `<span class="w-20 h-20 rounded-full bg-cyan-400 text-[#020205] flex items-center justify-center shadow-2xl shadow-cyan-400/40 group-hover:scale-110 transition-transform">${PLAY_ICON}</span>`;
  frame.appendChild(btn);

  let video = null;
  const start = () => {
    if (video) return;
    video = document.createElement('video');
    video.controls = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.setAttribute('playsinline', '');
    video.setAttribute('aria-label', label);
    video.className = 'absolute inset-0 w-full h-full bg-black';
    // Cross-origin caption tracks are ignored unless the video itself opts in to CORS.
    if (captions) video.crossOrigin = 'anonymous';
    video.src = src;
    if (captions) {
      const track = document.createElement('track');
      track.kind = 'captions';
      track.label = 'English';
      track.srclang = 'en';
      track.src = captions;
      track.default = true;
      video.appendChild(track);
    }
    frame.replaceChildren(video);
    if (Number.isFinite(chapterStart) && Number.isFinite(chapterEnd)) clampToChapter(video, chapterStart, chapterEnd);
    const p = video.play();
    if (p && p.catch) p.catch(() => {});
    if (onPlay) onPlay();
  };
  btn.addEventListener('click', start);

  /** Stop playback and return to the poster state (used when switching videos or leaving the page). */
  frame.stop = () => { if (video) video.pause(); };
  return frame;
}
