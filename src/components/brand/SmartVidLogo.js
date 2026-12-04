// SmartVid animated logo for the site header, ported from the logo animation design
// (LogoPiece in smartvid-anim.jsx, with the animate()/Easing helpers of animations-v3.jsx).
// Scenes, on the design's cue times: Frame 0s, Mark 0.7s, Word 1.6s, Hold 2.5s.
//   Frame: a thin 16:9 viewfinder draws itself on while the smart pixel scans its outline.
//   Mark:  the frame pops into the filled lime square, the play triangle pops in, the pixel flies to its corner.
//   Word:  the mark slides left as the "SmartVid" wordmark wipes in behind a cursor line.
//   Hold:  the pixel blinks once.
// In the header it plays once and settles on the lockup instead of looping, plays again on hover or
// keyboard focus, and with reduced motion turned on it only ever shows the finished lockup.
// Every moving part is absolutely positioned or transformed, so the header never reflows.
import './smartvidLogo.css';

const LIME = '#d4ec4f'; // the design calls this RED
const INK = '#050505';
const WHITE = '#ffffff';

const CUES = { Frame: 0, Mark: 0.7, Word: 1.6, Hold: 2.5 };
const SETTLE = 3.1; // seconds: after the blink, the lockup holds still

const Easing = {
  easeOutCubic: (t) => (--t) * t * t + 1,
  easeInOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1),
  easeOutBack: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
};
const tween = (ease) => (from, to, start, end) => (t) => {
  if (t <= start) return from;
  if (t >= end) return to;
  return from + (to - from) * ease((t - start) / (end - start));
};
const MOTION = { enter: tween(Easing.easeOutCubic), draw: tween(Easing.easeInOutCubic), pop: tween(Easing.easeOutBack) };

const reducedMotion = () => typeof window !== 'undefined'
  && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Where everything is at time T, in px from the lockup's top left. The same maths as LogoPiece,
 * with its canvas replaced by the lockup box (the design's W/H centre becomes the lockup's centre).
 */
function frameAt(T, { M, ww, dark, settled }) {
  const u = M / 0.19; // LogoPiece sizes everything from u, with M = 0.19u
  const GAP = M * 0.22, FS = M * 0.62;
  const { Frame: F, Mark: Mk, Word: Wd, Hold: Hd } = CUES;
  const total = ww > 0 ? M + GAP + ww : M;

  // The 16:9 frame: about 2.4 marks wide, as in the design, but never much wider than the lockup.
  const fw0 = Math.min(M * 2.42, total + M * 0.5), fh0 = fw0 * 9 / 16;
  const drawP = MOTION.draw(0, 1, F + 0.1, F + 0.85)(T);
  const morph = MOTION.pop(0, 1, Mk - 0.1, Mk + 0.45)(T);
  const bw = fw0 + (M - fw0) * morph, bh = fh0 + (M - fh0) * morph;
  const fill = MOTION.enter(0, 1, Mk + 0.2, Mk + 0.45)(T);
  const stroke = u * 0.008 + (M * 0.5 - u * 0.008) * fill;
  const tri = MOTION.pop(0, 1, Mk + 0.4, Mk + 0.75)(T);
  const blink = T > Hd + 0.3 && T < Hd + 0.5 ? 0 : 1;
  const glowIn = MOTION.enter(0, 1, Mk + 0.5, Mk + 0.9)(T);
  const glow = dark ? glowIn * (settled ? 1 : 1 + 0.3 * Math.sin(Math.max(0, T - Hd) * 5)) : 0;

  // The smart pixel scans the frame outline, then lands in the mark's top-right corner.
  const startX = (total - M) / 2, cy = M / 2;
  const cx0 = startX + M / 2, cy0 = cy;
  const per = 2 * (fw0 + fh0), d = drawP * per;
  const L = cx0 - fw0 / 2, Tp = cy0 - fh0 / 2;
  let sx, sy;
  if (d < fw0) { sx = L + d; sy = Tp; }
  else if (d < fw0 + fh0) { sx = L + fw0; sy = Tp + d - fw0; }
  else if (d < 2 * fw0 + fh0) { sx = L + fw0 - (d - fw0 - fh0); sy = Tp + fh0; }
  else { sx = L; sy = Tp + fh0 - (d - 2 * fw0 - fh0); }
  const fly = MOTION.pop(0, 1, Mk + 0.35, Mk + 0.85)(T);

  // The lockup: the mark slides left as the wordmark is revealed.
  const slide = MOTION.draw(0, 1, Wd, Wd + 0.6)(T);
  const reveal = MOTION.enter(0, 1, Wd + 0.15, Wd + 0.85)(T);
  const markX = startX * (1 - slide);
  const tgtX = markX + M / 2 - bw / 2 + 0.84 * bw, tgtY = cy - bh / 2 + 0.16 * bh;
  const px = T < Mk + 0.35 ? sx : sx + (tgtX - sx) * fly;
  const py = T < Mk + 0.35 ? sy : sy + (tgtY - sy) * fly;
  const ps = Math.max(2.5, M * 0.06 + (0.12 * bw - M * 0.06) * morph); // at least 2.5px so it reads in a header

  return {
    u, bw, bh, stroke, drawP, fill, tri, glow,
    svgX: markX + M / 2 - bw / 2, svgY: cy - bh / 2,
    px, py, ps, pixOn: T >= F + 0.1 ? blink : 0,
    pixCol: fill > 0.5 ? (dark ? INK : LIME) : (dark ? LIME : INK),
    pixGlow: dark && fill < 0.5,
    markX, reveal, FS,
    wx: markX + M + GAP + reveal * ww, cy,
    cursorOn: reveal > 0 && reveal < 1,
  };
}

/**
 * The animated SmartVid lockup as a link.
 * @param {{ href?: string, size?: number, label?: string, dark?: boolean }} [options]
 *   size is the mark's height in px; dark is for a dark header (lime mark), false for a light one (ink mark).
 * @returns {HTMLAnchorElement}
 */
export function createSmartVidLogo({ href = '/', size = 32, label = 'SmartVid home', dark = true } = {}) {
  const M = size;
  const link = document.createElement('a');
  link.href = href;
  link.className = `sv-logo${dark ? ' sv-logo--dark' : ''}`;
  link.setAttribute('aria-label', label);
  link.setAttribute('data-testid', 'smartvid-logo');
  link.style.setProperty('--sv-size', `${M}px`);
  link.innerHTML = `
    <span class="sv-logo__spacer" aria-hidden="true"></span>
    <span class="sv-logo__word" aria-hidden="true"><span class="sv-logo__word-inner"><span class="sv-logo__smart">Smart</span><span class="sv-logo__vid">Vid</span></span></span>
    <svg class="sv-logo__mark" aria-hidden="true" focusable="false">
      <rect class="sv-logo__frame" fill="none" pathLength="1"/>
      <rect class="sv-logo__fill"/>
      <g class="sv-logo__scale"><g class="sv-logo__tri-pop"><path d="M30 25 L73 50 L30 75 Z"/></g></g>
    </svg>
    <span class="sv-logo__pixel" aria-hidden="true"></span>
    <span class="sv-logo__cursor" aria-hidden="true"><span class="sv-logo__cursor-cap"></span></span>`;

  const $ = (sel) => link.querySelector(sel);
  const word = $('.sv-logo__word'), wordInner = $('.sv-logo__word-inner');
  const svg = $('.sv-logo__mark'), frame = $('.sv-logo__frame'), fillRect = $('.sv-logo__fill');
  const scaleG = $('.sv-logo__scale'), triG = $('.sv-logo__tri-pop'), tri = triG.firstElementChild;
  const pixel = $('.sv-logo__pixel'), cursor = $('.sv-logo__cursor'), cap = $('.sv-logo__cursor-cap');
  const markColor = dark ? LIME : INK;
  frame.setAttribute('stroke', markColor);
  fillRect.setAttribute('fill', markColor);
  tri.setAttribute('fill', dark ? INK : LIME);

  let ww = 0;
  const measure = () => { ww = wordInner.offsetWidth || 0; };

  const render = (T, settled = false) => {
    const f = frameAt(T, { M, ww, dark, settled });
    svg.setAttribute('width', f.bw);
    svg.setAttribute('height', f.bh);
    svg.style.transform = `translate(${f.svgX}px, ${f.svgY}px)`;
    svg.style.filter = f.glow > 0
      ? `drop-shadow(0 0 ${f.u * 0.035 * f.glow}px rgba(212,236,79,${0.55 * Math.min(1, f.glow)}))`
      : 'none';
    frame.setAttribute('x', f.stroke / 2);
    frame.setAttribute('y', f.stroke / 2);
    frame.setAttribute('width', Math.max(0, f.bw - f.stroke));
    frame.setAttribute('height', Math.max(0, f.bh - f.stroke));
    frame.setAttribute('stroke-width', f.stroke);
    frame.setAttribute('stroke-dasharray', f.drawP >= 1 ? 'none' : '1');
    frame.setAttribute('stroke-dashoffset', 1 - f.drawP);
    fillRect.setAttribute('width', f.bw);
    fillRect.setAttribute('height', f.bh);
    fillRect.setAttribute('opacity', f.fill);
    scaleG.setAttribute('transform', `scale(${f.bw / 100} ${f.bh / 100})`);
    triG.setAttribute('transform', `translate(30 50) scale(${f.tri}) translate(-30 -50)`);
    tri.setAttribute('opacity', f.tri > 0 ? 1 : 0);

    pixel.style.width = pixel.style.height = `${f.ps}px`;
    pixel.style.transform = `translate(${f.px - f.ps / 2}px, ${f.py - f.ps / 2}px)`;
    pixel.style.background = f.pixCol;
    pixel.style.opacity = f.pixOn;
    pixel.style.boxShadow = f.pixGlow ? `0 0 ${f.ps * 2}px ${LIME}` : 'none';

    const lineW = Math.max(1.5, f.u * 0.004), capW = Math.max(3, f.u * 0.016);
    cursor.style.width = `${lineW}px`;
    cursor.style.height = `${M * 1.5}px`;
    cursor.style.transform = `translate(${f.wx - lineW / 2}px, ${f.cy - M * 0.75}px)`;
    cursor.style.opacity = f.cursorOn ? 1 : 0;
    cap.style.width = cap.style.height = `${capW}px`;
    cap.style.transform = `translate(${(lineW - capW) / 2}px, ${-capW * 0.75}px)`;

    word.style.transform = `translateX(${f.markX}px)`;
    word.style.clipPath = `inset(-20% ${100 - f.reveal * 100}% -20% 0)`;
    wordInner.style.transform = `translateX(${(1 - f.reveal) * -f.FS * 0.6}px)`;
  };

  const showLockup = () => render(SETTLE, true);

  let raf = 0;
  const play = () => {
    if (raf || reducedMotion()) return;
    measure();
    const t0 = performance.now();
    const tick = (now) => {
      const T = (now - t0) / 1000;
      if (T >= SETTLE) { raf = 0; showLockup(); return; }
      render(T);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  };

  // The header is built before it is put on the page: start (empty, at T=0) and play once it is in.
  if (reducedMotion()) {
    showLockup();
  } else {
    render(0);
    let tries = 0;
    const playWhenShown = () => {
      if (link.isConnected) { play(); return; }
      if (++tries < 600) requestAnimationFrame(playWhenShown);
      else showLockup();
    };
    requestAnimationFrame(playWhenShown);
  }
  // The wordmark font may arrive after the first measure; the next frames use the new width.
  if (typeof document !== 'undefined' && document.fonts?.ready) document.fonts.ready.then(measure);

  link.addEventListener('pointerenter', play);
  link.addEventListener('focus', play);
  return link;
}
