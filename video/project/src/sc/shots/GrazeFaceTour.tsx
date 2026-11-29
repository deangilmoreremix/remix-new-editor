// Port of video-shotcraft demo camera/graze-face-tour v2 (clickup-30 relay: 3 segments -> 2 here, cinema then director).
// Kept from the demo: perspective 1050 / origin 50% 46%, rx/ry/rz tilt per segment, easeIO camera bezier(.45,0,.25,1),
// easeFall bezier(.5,.05,.6,1), hover height 120-180, same-shape soft shadow (blur/offset/opacity follow height, zero on landing),
// staggered-parallel landing along the camera direction (0.22 -> 0.85, fall = 17f overlapping), airborne ~1.3x lift,
// screen-space shallow DOF (blurred copy masked to a focus ellipse), vignette, relay crossfade 7f (no black frame).
// Adapted: surface = real cinema / director page slices (y <= 1080 only), bg #05070b, lime #d9ff00 edge light.
import React from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame } from 'remotion';
import { PageTexture, Slice } from '../Slice';
import { Rect } from '../masks';
import { BRAND, beatF } from '../beat';

export const GRAZE_BEATS = 10;
export const GRAZE_SFX_HINTS: { at: number; kind: 'whoosh' | 'impact' | 'riser' | 'sparkle' | 'pop' | 'click'; note: string }[] = [
  { at: 0, kind: 'whoosh', note: 'camera skims in over the cinema page' },
  { at: 14, kind: 'click', note: 'banner lands' },
  { at: 30, kind: 'click', note: 'composer + settings row land' },
  { at: 48, kind: 'click', note: 'steps cards land' },
  { at: 66, kind: 'riser', note: 'short rise into the relay cut' },
  { at: 74, kind: 'whoosh', note: 'relay cut on beat 5 to director' },
  { at: 92, kind: 'click', note: 'AI agents grid lands' },
  { at: 112, kind: 'click', note: 'player area lands' },
  { at: 132, kind: 'pop', note: 'quick actions land' },
];

const easeIO = Easing.bezier(0.45, 0, 0.25, 1);
const easeFall = Easing.bezier(0.5, 0.05, 0.6, 1);
const LIME = BRAND.lime;
const FALL = 17; // demo: 0.34 of a 50f segment
const LAND_SPAN = 62; // frames over which landings are spread (demo 0.22..0.85 of 50f, scaled to our 74f segment)
const FADE = 7;

/* ---------- floating zone: slice + same-shape soft shadow ---------- */
const liftOf = (f: number, land: number, H: number) => {
  const p = Math.min(1, Math.max(0, (f - (land * LAND_SPAN - FALL)) / FALL));
  return (1 - easeFall(p)) * H;
};

type Zone = { page: string; rect: Rect; land: number; H?: number; radius?: number };

const FloatZone: React.FC<{ z: Zone; f: number }> = ({ z, f }) => {
  const H = z.H ?? 150;
  const h = liftOf(f, z.land, H);
  const r = z.radius ?? 18;
  const k = h / H; // 0..1 airborne amount
  return (
    <div style={{ position: 'absolute', left: z.rect.x, top: z.rect.y, width: z.rect.w, height: z.rect.h }}>
      {h > 1.5 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: `translate(${h * 0.22}px, ${h * 0.42}px) scale(${1 + h * 0.0011})`,
            filter: `blur(${3.5 + h * 0.085}px) brightness(0)`,
            opacity: Math.min(0.72, 0.3 + h * 0.0034),
            pointerEvents: 'none',
          }}
        >
          <Slice page={z.page} rect={z.rect} radius={r} />
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          transform: `translate(${-h * 0.34}px, ${-h * 0.78}px)`,
          filter: `brightness(${1.25 + 0.3 * k})`,
          borderRadius: r,
          boxShadow: `0 0 ${6 + 26 * k}px rgba(217,255,0,${0.1 + 0.32 * k}), inset 0 0 0 1px rgba(217,255,0,${0.2 + 0.45 * k})`,
        }}
      >
        <Slice page={z.page} rect={z.rect} radius={r} />
        <div style={{ position: 'absolute', inset: 0, borderRadius: r, boxShadow: `inset 0 0 0 1px rgba(217,255,0,${0.18 + 0.5 * k})`, pointerEvents: 'none' }} />
      </div>
    </div>
  );
};

/* ---------- the "terrain": the dimmed real page (top 1920x1080 only) ---------- */
const Ground: React.FC<{ page: string; zones: Zone[]; f: number }> = ({ page, zones, f }) => (
  <div style={{ position: 'relative', width: 1920, height: 1080, borderRadius: 30, background: BRAND.bg, overflow: 'visible' }}>
    <div style={{ position: 'absolute', inset: 0, borderRadius: 30, overflow: 'hidden', filter: 'brightness(0.5) saturate(0.9)' }}>
      <PageTexture page={page} />
    </div>
    <div style={{ position: 'absolute', inset: 0, borderRadius: 30, boxShadow: 'inset 0 0 0 1px rgba(217,255,0,0.22)', pointerEvents: 'none' }} />
    {zones.map((z, i) => (
      <FloatZone key={i} z={z} f={f} />
    ))}
  </div>
);

/* ---------- zones (page CSS px, from live-layout.json + measured on the 2x textures) ---------- */
const CINEMA: Zone[] = [
  { page: 'cinema', rect: { x: 90, y: 55, w: 1812, h: 268 }, land: 0.22, H: 150, radius: 34 }, // banner + title
  { page: 'cinema', rect: { x: 68, y: 338, w: 1842, h: 188 }, land: 0.4, H: 160, radius: 24 }, // prompt composer
  { page: 'cinema', rect: { x: 68, y: 530, w: 1842, h: 82 }, land: 0.52, H: 150, radius: 24 }, // camera / lens / settings row
  { page: 'cinema', rect: { x: 84, y: 642, w: 906, h: 84 }, land: 0.62, H: 160, radius: 20 }, // steps 1
  { page: 'cinema', rect: { x: 996, y: 642, w: 906, h: 84 }, land: 0.7, H: 160, radius: 20 }, // steps 2
  { page: 'cinema', rect: { x: 84, y: 726, w: 906, h: 84 }, land: 0.78, H: 160, radius: 20 }, // steps 3
  { page: 'cinema', rect: { x: 996, y: 726, w: 906, h: 84 }, land: 0.85, H: 160, radius: 20 }, // steps 4
];

const dRows = [474, 585, 681, 792, 888];
const dRowH = [108, 92, 108, 92, 92];
const DIRECTOR: Zone[] = [
  { page: 'director', rect: { x: 80, y: 436, w: 262, h: 40 }, land: 0.2, H: 140, radius: 10 }, // AI AGENTS header
  ...dRows.flatMap((y, i) =>
    [0, 1].map((c) => ({
      page: 'director',
      rect: { x: 82 + c * 132, y, w: 128, h: dRowH[i] },
      land: 0.24 + i * 0.045 + c * 0.015,
      H: 150,
      radius: 22,
    })),
  ),
  { page: 'director', rect: { x: 372, y: 438, w: 1212, h: 600 }, land: 0.56, H: 170, radius: 26 }, // video player area
  { page: 'director', rect: { x: 1612, y: 436, w: 296, h: 34 }, land: 0.62, H: 140, radius: 10 }, // QUICK ACTIONS header
  ...Array.from({ length: 8 }, (_, i) => ({
    page: 'director',
    rect: { x: 1615, y: 467 + i * 70, w: 293, h: 66 },
    land: 0.66 + i * 0.027,
    H: 150,
    radius: 33,
  })),
];

/* ---------- camera ---------- */
type Cam = { rx: number; ry: number; rz: number; scale: number; from: [number, number]; to: [number, number] };

const Plane: React.FC<{ cam: Cam; t: number; edge: 'left' | 'top'; children: React.ReactNode }> = ({ cam, t, edge, children }) => {
  const cx = interpolate(t, [0, 1], [cam.from[0], cam.to[0]], { easing: easeIO });
  const cy = interpolate(t, [0, 1], [cam.from[1], cam.to[1]], { easing: easeIO });
  return (
    <AbsoluteFill style={{ perspective: 1050, perspectiveOrigin: '50% 46%' }}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: 0,
          height: 0,
          transformStyle: 'preserve-3d',
          transform: `scale(${cam.scale}) rotateX(${cam.rx}deg) rotateY(${cam.ry}deg) rotateZ(${cam.rz}deg)`,
        }}
      >
        <div style={{ position: 'absolute', transform: `translate3d(${960 - cx}px, ${540 - cy}px, 0)` }}>
          <div style={{ position: 'relative', transform: 'translate(-50%, -50%)' }}>
            {edge === 'left' ? (
              <>
                <div style={{ position: 'absolute', left: -70, top: -40, width: 110, height: '104%', background: `linear-gradient(185deg, ${LIME}, #9acc00 55%, #3d5200)`, filter: 'blur(70px)', opacity: 0.55 }} />
                <div style={{ position: 'absolute', left: -10, top: 0, width: 8, height: '100%', background: `linear-gradient(180deg, ${LIME}, #b5d900)`, filter: 'blur(3px)', opacity: 0.95 }} />
              </>
            ) : (
              <>
                <div style={{ position: 'absolute', left: -40, top: -70, width: '104%', height: 110, background: `linear-gradient(90deg, ${LIME}, #9acc00 55%, #3d5200)`, filter: 'blur(70px)', opacity: 0.5 }} />
                <div style={{ position: 'absolute', left: 0, top: -10, width: '100%', height: 8, background: `linear-gradient(90deg, ${LIME}, #b5d900)`, filter: 'blur(3px)', opacity: 0.9 }} />
              </>
            )}
            {children}
            {/* far-end darkening: far side falls off in the grazing perspective */}
            <div
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 30,
                background:
                  edge === 'left'
                    ? 'linear-gradient(105deg, rgba(0,0,10,0) 30%, rgba(0,0,10,0.18) 75%, rgba(0,0,10,0.35) 100%)'
                    : 'linear-gradient(80deg, rgba(0,0,10,0) 40%, rgba(0,0,10,0.18) 80%, rgba(0,0,10,0.35) 100%)',
                pointerEvents: 'none',
              }}
            />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* neon outline props on the dark ground (lime, blurred, drifting) */
const NeonRects: React.FC<{ drift: number }> = ({ drift }) => (
  <AbsoluteFill style={{ overflow: 'hidden' }}>
    <div style={{ position: 'absolute', left: -140 + drift * 40, top: 240, width: 620, height: 380, border: `4px solid ${LIME}`, borderRadius: 34, filter: 'blur(7px)', opacity: 0.32 }} />
    <div style={{ position: 'absolute', left: 60 + drift * 25, top: 700, width: 420, height: 260, border: `4px solid ${LIME}`, borderRadius: 28, filter: 'blur(10px)', opacity: 0.22 }} />
    <div style={{ position: 'absolute', right: -180 - drift * 30, top: -80, width: 560, height: 340, border: `4px solid ${LIME}`, borderRadius: 30, filter: 'blur(12px)', opacity: 0.2 }} />
  </AbsoluteFill>
);

type SegDef = { cam: Cam; edge: 'left' | 'top'; page: string; zones: Zone[]; focus: [number, number] };
const SEGS: SegDef[] = [
  // cinema: skim down from the banner title over composer, settings row, steps cards
  { cam: { rx: 12, ry: 30, rz: -6, scale: 1.0, from: [640, 230], to: [980, 690] }, edge: 'left', page: 'cinema', zones: CINEMA, focus: [44, 46] },
  // director: skim left to right over the agents grid, the player, the quick actions
  { cam: { rx: 20, ry: -20, rz: 6, scale: 1.0, from: [330, 700], to: [1500, 740] }, edge: 'top', page: 'director', zones: DIRECTOR, focus: [40, 40] },
];

const Stage: React.FC<{ D: number; split: number }> = ({ D, split }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: BRAND.bg }}>
      {SEGS.map((s, i) => {
        const start = i === 0 ? 0 : split;
        const len = i === 0 ? split : D - split;
        const local = frame - start;
        if (local < -FADE || local > len + FADE) return null;
        const t = Math.min(1, Math.max(0, local / len));
        // crossfade: next segment fades in over [-FADE,0], previous out over [len-FADE,len]; the boundary frame has no black
        const opacity = interpolate(local, [-FADE, 0, len - FADE, len], [i === 0 ? 1 : 0, 1, 1, i === SEGS.length - 1 ? 1 : 0]);
        return (
          <AbsoluteFill key={i} style={{ opacity }}>
            <NeonRects drift={t} />
            <Plane cam={s.cam} t={t} edge={s.edge}>
              <Ground page={s.page} zones={s.zones} f={Math.max(0, local)} />
            </Plane>
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

export const GrazeFaceTour: React.FC<{ D: number }> = ({ D }) => {
  const frame = useCurrentFrame();
  const split = beatF(5); // relay cut on a beat
  const seg = frame < split - FADE / 2 ? 0 : 1;
  const len = seg === 0 ? split : D - split;
  const tt = Math.min(1, Math.max(0, (frame - (seg === 0 ? 0 : split)) / len));
  const [fx0, fy] = SEGS[seg].focus;
  const fx = fx0 + (seg === 0 ? 8 : 24) * easeIO(tt);
  const fyy = fy + (seg === 0 ? 4 : 12) * easeIO(tt);
  const mask = `radial-gradient(ellipse 64% 58% at ${fx}% ${fyy}%, transparent 38%, rgba(0,0,0,0.85) 72%, black 92%)`;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <Stage D={D} split={split} />
      {/* screen-space shallow depth of field: blurred copy outside the focus band */}
      <AbsoluteFill style={{ filter: 'blur(11px)', WebkitMaskImage: mask, maskImage: mask }}>
        <Stage D={D} split={split} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse 90% 80% at 50% 45%, transparent 40%, rgba(3,4,8,0.4) 78%, rgba(2,3,6,0.8) 100%)', pointerEvents: 'none' }} />
    </AbsoluteFill>
  );
};
