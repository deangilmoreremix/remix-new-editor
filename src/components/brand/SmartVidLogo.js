// SmartVid animated logo: the 2b "Viewfinder" mark (four lime corners around a white play triangle,
// the same icon as public/favicon.svg) with the SmartVid wordmark ("Smart" Archivo 400, "Vid" Archivo 800).
// The scenes are in smartvidLogo.css. It plays once when it first appears and again on hover or keyboard
// focus; with reduced motion turned on it shows the finished lockup and never moves.
import './smartvidLogo.css';

const PLAY_MS = 2400; // the length of the three scenes in smartvidLogo.css
const reducedMotion = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MARK_SVG = `
  <svg class="sv-logo__mark" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
    <rect class="sv-logo__tile" width="100" height="100" fill="#050505"/>
    <g class="sv-logo__corner sv-logo__corner--tl"><path d="M14 36 V14 H36" pathLength="1"/></g>
    <g class="sv-logo__corner sv-logo__corner--tr"><path d="M64 14 H86 V36" pathLength="1"/></g>
    <g class="sv-logo__corner sv-logo__corner--br"><path d="M86 64 V86 H64" pathLength="1"/></g>
    <g class="sv-logo__corner sv-logo__corner--bl"><path d="M36 86 H14 V64" pathLength="1"/></g>
    <path class="sv-logo__play" d="M41 34 L69 50 L41 66 Z" fill="#ffffff"/>
  </svg>`;

/**
 * The animated SmartVid lockup as a link.
 * @param {{ href?: string, size?: number, label?: string }} [options] size is the mark's height in px.
 * @returns {HTMLAnchorElement}
 */
export function createSmartVidLogo({ href = '/', size = 32, label = 'SmartVid home' } = {}) {
  const link = document.createElement('a');
  link.href = href;
  link.className = 'sv-logo';
  link.setAttribute('aria-label', label);
  link.setAttribute('data-testid', 'smartvid-logo');
  link.style.setProperty('--sv-size', `${size}px`);
  link.innerHTML = `${MARK_SVG}<span class="sv-logo__word" aria-hidden="true"><span class="sv-logo__smart">Smart</span><span class="sv-logo__vid">Vid</span></span>`;

  const word = link.querySelector('.sv-logo__word');
  let playingUntil = 0;

  // The mark starts centred on the finished lockup, so it slides left by half the wordmark and gap.
  const measureSlide = () => {
    const wordWidth = word.getBoundingClientRect().width;
    const gap = parseFloat(getComputedStyle(link).columnGap) || 0;
    link.style.setProperty('--sv-slide', wordWidth > 0 ? `${(wordWidth + gap) / 2}px` : '0px');
  };

  const play = () => {
    if (reducedMotion() || Date.now() < playingUntil) return;
    measureSlide();
    link.classList.remove('sv-logo--play');
    void link.offsetWidth; // restart the CSS animations
    link.classList.add('sv-logo--play');
    playingUntil = Date.now() + PLAY_MS;
  };

  // First play: the header is built before it is put on the page, and CSS animations start when the
  // logo is first drawn, so set the class now (no flash of the finished lockup) and measure once it is in.
  if (!reducedMotion()) {
    link.classList.add('sv-logo--play');
    let tries = 0;
    const measureWhenShown = () => {
      if (link.isConnected) { measureSlide(); playingUntil = Date.now() + PLAY_MS; return; }
      if (++tries < 600) requestAnimationFrame(measureWhenShown);
    };
    requestAnimationFrame(measureWhenShown);
  }

  link.addEventListener('pointerenter', play);
  link.addEventListener('focus', play);
  return link;
}
