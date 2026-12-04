// [remix] The one card every "Add to timeline" item is drawn with. A card MUST say how it previews (see CardPreview), so a new
// feature can never ship as a text placeholder: TypeScript rejects an entry without `preview`, and add-to-timeline-registry.test.ts
// checks that every preview actually resolves.
//   overlay  live render through the editor's own OverlayLayer (motion graphics, HyperFrames animations, forms, overlays, end screens)
// An optional `image` (pre-made thumbnail) is shown while idle; if it is missing or fails to load, the live render takes over, so
// a card is never black. Live renders only mount while the card is on screen, show a paused representative frame, and play on hover.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { OverlayLayer } from './overlay-layer';
import type { CardPreview } from './preview-types';

export type { CardPreview } from './preview-types';

/** Styles for the card grid. The preview inside a card is only a picture: nothing in it may take clicks, or the card would not add anything. */
export const CARD_CSS = [
  '.add-card:hover{border-color:var(--accent)!important}',
  '.add-card [data-preview-stage],.add-card [data-preview-stage] *{pointer-events:none!important}',
  // the "+" on every card, with a tooltip that shows at once on hover and keyboard focus
  '.add-card-plus{position:absolute;bottom:14px;right:14px;z-index:25;width:30px;height:30px;border-radius:999px;border:1px solid color-mix(in srgb,var(--accent) 45%,transparent);background:color-mix(in srgb,var(--bg-void) 72%,transparent);color:var(--accent);font-size:20px;font-weight:700;line-height:1;display:grid;place-items:center;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.45);transition:transform .12s}',
  '.add-card-plus:hover,.add-card-plus:focus-visible{transform:scale(1.12)}',
  '.add-card-plus::after{content:attr(data-tip);position:absolute;bottom:calc(100% + 6px);right:0;white-space:nowrap;background:var(--bg-void);color:var(--text-primary);font-size:11px;font-weight:600;line-height:1;padding:6px 8px;border-radius:6px;opacity:0;pointer-events:none;transition:opacity .12s}',
  '.add-card-plus:hover::after,.add-card-plus:focus-visible::after{opacity:1}',
].join('');

/** Tooltip and accessible name of the "+" on every card. */
export const ADD_TIP = 'Add to the timeline';

const noop = () => undefined;
export const STAGE_BG = 'radial-gradient(120% 120% at 20% 10%, var(--bg-overlay) 0%, var(--bg-elevated) 55%, var(--bg-base) 100%)';

/** Live renders are heavy (some run in a sandboxed iframe), so only a handful exist at once; the rest wait for a free slot. */
const MAX_LIVE = 20;
const live = new Set<symbol>();
export function useLiveSlot(wanted: boolean): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!wanted) return undefined;
    const id = Symbol('live');
    let timer = 0;
    const tryTake = () => { if (live.size < MAX_LIVE) { live.add(id); setHas(true); } else timer = window.setTimeout(tryTake, 400); };
    tryTake();
    return () => { window.clearTimeout(timer); live.delete(id); setHas(false); };
  }, [wanted]);
  return has;
}

/** Cards that auto-play while on screen (Animations library): only a few at once, started one after another so renderers don't spin up in the same frame. */
export const MAX_AUTOPLAY = 6;
const autoplaying = new Set<symbol>();
function useAutoSlot(wanted: boolean): boolean {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!wanted) return undefined;
    const id = Symbol('auto');
    let timer = 0;
    const tryTake = () => { if (autoplaying.size < MAX_AUTOPLAY) { autoplaying.add(id); setHas(true); } else timer = window.setTimeout(tryTake, 700); };
    timer = window.setTimeout(tryTake, 100 + Math.random() * 500);
    return () => { window.clearTimeout(timer); autoplaying.delete(id); setHas(false); };
  }, [wanted]);
  return has;
}

export function useInView(ref: React.RefObject<Element | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return undefined; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return seen;
}

/** Steps `currentTime` through the overlay's duration while `playing`, otherwise holds the representative frame. */
export function LiveStage({ preview, playing, profile = null, profileVersion = 0 }: { preview: Extract<CardPreview, { kind: 'overlay' }>; playing: boolean; /** [remix] the contact whose details the picture shows (the Overlays lane); the Add window's cards stay generic */ profile?: Record<string, unknown> | null; profileVersion?: number }) {
  const overlays = useMemo(() => preview.build(), [preview]);
  const frame = preview.frame ?? { width: 1280, height: 720 };
  const dur = Math.max(0.5, preview.duration);
  const still = Math.min(preview.still ?? dur * 0.45, Math.max(0, dur - 0.05));
  const [t, setT] = useState(still);
  useEffect(() => {
    if (!playing) { setT(still); return undefined; }
    let raf = 0; const t0 = performance.now(); let last = 0;
    // ~30 fps is plenty for a thumbnail and halves the React renders when many cards are live
    const tick = (now: number) => { if (now - last >= 33) { last = now; setT(((now - t0) / 1000) % dur); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, dur, still]);
  // portrait / square templates are letterboxed inside the 16:9 card so every card in the grid has the same size
  return (
    <div data-preview-stage inert style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
      <div style={{ position: 'relative', height: '100%', aspectRatio: `${frame.width} / ${frame.height}`, maxWidth: '100%', overflow: 'hidden' }}>
        <OverlayLayer overlays={overlays} profile={profile} profileVersion={profileVersion} currentTime={t} isPlaying={false} previewPlaying={playing} onPause={noop} frame={frame} />
      </div>
    </div>
  );
}

export function PreviewCard({ preview, title, sub, badge, onClick, testId, ariaLabel, footer, autoplay }: {
  autoplay?: boolean; preview: CardPreview; title: string; sub?: string; badge?: string; onClick: () => void; testId?: string; ariaLabel?: string; footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref);
  const [hover, setHover] = useState(false);
  const [hoverPlay, setHoverPlay] = useState(false);
  const [imgOk, setImgOk] = useState(true);
  useEffect(() => { setHoverPlay(false); if (!hover) return undefined; const t = window.setTimeout(() => setHoverPlay(true), 250); return () => window.clearTimeout(t); }, [hover]);

  const auto = useAutoSlot(!!autoplay && visible);
  const playing = hoverPlay || auto;

  const image = preview.image;
  const hasImage = !!image && imgOk;
  // ask for a live render when visible AND (there is no usable picture, or the user is hovering to play it)
  const wantLive = visible && (!hasImage || playing);
  const slot = useLiveSlot(wantLive);
  // keep the picture until the live render really exists: when the pool is full a hovered card would otherwise go blank
  const showImage = hasImage && !(wantLive && slot);

  return (
    <div ref={ref} className="add-card-wrap" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={() => setHover(false)}
      style={{ position: 'relative', height: '100%', contentVisibility: 'auto', containIntrinsicSize: 'auto 260px' }}>
      <button type="button" className="add-card" onClick={onClick} aria-label={ariaLabel ?? title} data-testid={testId} data-card-title={title}
        style={{ textAlign: 'left', padding: 12, borderRadius: 14, border: '1px solid var(--border-subtle)', background: 'var(--bg-elevated)', color: 'inherit', cursor: 'pointer', display: 'flex', flexDirection: 'column', justifyContent: 'flex-start', width: '100%', boxSizing: 'border-box', height: '100%' }}>
        <div data-live={slot ? 'true' : 'false'} data-playing={wantLive && slot && playing ? 'true' : 'false'} style={{ position: 'relative', width: '100%', aspectRatio: '16 / 9', borderRadius: 10, overflow: 'hidden', background: STAGE_BG }}>
          {showImage && <img src={image} alt="" loading="lazy" onError={() => setImgOk(false)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }} />}
          {wantLive && slot && <LiveStage preview={preview} playing={playing} />}
          {badge && <span style={{ position: 'absolute', left: 8, top: 8, fontSize: 10, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', padding: '2px 6px', borderRadius: 6, background: 'rgba(0,0,0,.65)', color: '#fff', zIndex: 20 }}>{badge}</span>}
        </div>
        <div style={{ fontSize: 14, fontWeight: 700, marginTop: 10, paddingRight: 40 }}>{title}</div>
        {sub && <div style={{ fontSize: 12, opacity: 0.6, marginTop: 2, paddingRight: 40 }}>{sub}</div>}
        {footer}
      </button>
      {/* a button cannot sit inside another button, so the + is the card's sibling; it does the same thing as clicking the card */}
      <button type="button" className="add-card-plus" aria-label={`${ADD_TIP}: ${title}`} data-tip={ADD_TIP} data-testid={testId ? `${testId}-add` : undefined} onClick={onClick}>+</button>
    </div>
  );
}
