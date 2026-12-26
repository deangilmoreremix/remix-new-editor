// Personalizer landing loop. 240f @30fps, authored at 1920x1080, rendered at --scale=0.5.
// Motion ported from video-shotcraft demo TSX (timings shortened to fit 2s per step):
//   1 camera/cursor-flyover   2 ui-entrance/deck-deal-flyin
//   3 ui-entrance/row-embed   4 effects/brand-frame-snap
import React from 'react';
import {AbsoluteFill, Composition, Easing, Img, interpolate, registerRoot, spring, staticFile, useCurrentFrame} from 'remotion';

const LIME = '#d9ff00';
const BG = '#07080a';
const FONT = 'Inter, "Helvetica Neue", Arial, sans-serif';
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'};
const ramp = (f, s, d, e = Easing.linear) => interpolate(f, [s, s + d], [0, 1], {...clamp, easing: e});
const mix = (a, b, t) => a + (b - a) * t;
// Polish.tsx EASE table
const EASE = {
  snappy: Easing.bezier(0.16, 1, 0.3, 1), out: Easing.bezier(0.22, 1, 0.36, 1),
  smooth: Easing.bezier(0.65, 0, 0.35, 1), swift: Easing.bezier(0.4, 0, 0.2, 1),
  overshoot: Easing.bezier(0.34, 1.45, 0.64, 1),
};

// window that holds the app, like the other landing loops
const WIN = {x: 120, y: 152, w: 1680, h: 878};
const S = WIN.w / 1860; // screenshot px -> window px (crop = the modal: 30,54 1860x972)
const OX = 30, OY = 54;

// a rectangle cut out of a screenshot (never redrawn)
const Crop = ({src, x, y, w, h, style}) => (
  <div style={{position: 'absolute', left: x, top: y, width: w, height: h, backgroundImage: `url(${staticFile(src)})`,
    backgroundSize: '1920px 1080px', backgroundPosition: `${-x}px ${-y}px`, ...style}} />
);
const Page = ({src}) => <Img src={staticFile(src)} style={{position: 'absolute', left: 0, top: 0, width: 1920, height: 1080}} />;

// camera in screenshot coordinates: (cx,cy) is the point at the window centre
const Cam = ({cx, cy, z, children}) => {
  const s = S * z;
  return (
    <div style={{position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0',
      transform: `translate(${WIN.w / 2 - cx * s}px, ${WIN.h / 2 - cy * s}px) scale(${s})`}}>{children}</div>
  );
};
const HOME = {cx: OX + 930, cy: OY + 486, z: 1};

// ── cursor-flyover: cursor, press and ripple ──
const Cursor = ({x, y, press}) => (
  <svg width={44} height={52} viewBox="0 0 22 26" style={{position: 'absolute', left: x, top: y, zIndex: 9,
    transform: `scale(${1 - 0.16 * press})`, transformOrigin: '3px 2px', filter: 'drop-shadow(0 4px 6px rgba(0,0,0,.6))'}}>
    <path d="M2 1.5 L2 20.5 L7 15.8 L10.4 23.6 L14 22 L10.7 14.4 L17.6 14.2 Z" fill="#fff" stroke="#111" strokeWidth="1.4" strokeLinejoin="round" />
  </svg>
);
const pressAt = (f, at) => {
  const pf = f - at;
  if (pf <= -2 || pf >= 8) return 0;
  return pf < 1 ? ramp(pf, -2, 3, EASE.swift) : 1 - ramp(pf, 1, 6, EASE.overshoot);
};
const Ripple = ({f, at, x, y}) => {
  const r = (f - at) / 18;
  if (r < 0 || r >= 1) return null;
  return <div style={{position: 'absolute', left: x - 60, top: y - 60, width: 120, height: 120, borderRadius: 60, zIndex: 8,
    border: `4px solid rgba(217,255,0,${(1 - r) * 0.9})`, background: `rgba(217,255,0,${(1 - r) * 0.12})`,
    transform: `scale(${0.3 + EASE.out(r) * 1.2})`}} />;
};

// 1: camera flies to the business field, cursor arrives first, click, the name types in
const CAM_EASE = Easing.bezier(0.55, 0, 0.18, 1);
const Find = ({f}) => {
  const u = ramp(f, 8, 20, CAM_EASE);
  const hop = 0.08 * Math.sin(Math.PI * u);
  const z = mix(1, 1.62, u) * (1 - hop) * (1 + 0.015 * ramp(f, 28, 32));
  const cx = mix(HOME.cx, 640, u), cy = mix(HOME.cy, 640, u);
  const c = ramp(f, 6, 16, EASE.swift);
  const tx = 420, ty = 632;
  const x = mix(1300, tx, c), y = mix(900, ty, c) - 60 * Math.sin(Math.PI * c);
  const typed = f < 28 ? (f < 24 ? 1 : 0) : ramp(f, 29, 18);
  const name = 'Harbor Street Bakery';
  return (
    <Cam cx={cx} cy={cy} z={z}>
      <Page src="s1.png" />
      {/* patch the field and reveal the real captured text */}
      <div style={{position: 'absolute', left: 110, top: 606, width: 420, height: 42, background: '#0d0d0d'}} />
      <Crop src="s1.png" x={110} y={606} w={420} h={42}
        style={{clipPath: `inset(0 ${420 - (f < 24 ? 0 : 11 + Math.round(typed * name.length) / name.length * 182)}px 0 0)`}} />
      {f >= 26 && <div style={{position: 'absolute', left: 102, top: 597, width: 1410, height: 60, borderRadius: 14, boxSizing: 'border-box',
        border: `3px solid ${LIME}`, boxShadow: '0 0 22px rgba(217,255,0,.45)', opacity: ramp(f, 26, 4)}} />}
      <Ripple f={f} at={26} x={tx} y={ty} />
      <Cursor x={x} y={y} press={pressAt(f, 26)} />
    </Cam>
  );
};

// 2: deck-deal-flyin with the four real recommended video cards
const CARDS = [
  {x: 125, y: 462, w: 828, h: 211}, {x: 968, y: 462, w: 828, h: 211},
  {x: 125, y: 688, w: 828, h: 284}, {x: 968, y: 688, w: 828, h: 284},
];
const DEAL = [10, 19, 26, 31]; // hard-accelerating gaps
const SETTLE_EASE = Easing.bezier(0.3, 0, 0.25, 1.15);
const DIVE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const PILE = {x: 960, y: 640};
const Choose = ({f}) => {
  const cam = ramp(f, 4, 36, CAM_EASE);
  const antic = f < 10 ? ramp(f, 3, 7, EASE.out) : 1 - ramp(f, 10, 3);
  return (
    <div style={{position: 'absolute', inset: 0, perspective: 2200 * S}}>
      <div style={{position: 'absolute', inset: 0, transformStyle: 'preserve-3d',
        transform: `rotateX(${24 * (1 - cam)}deg) rotateZ(${-4 * (1 - cam)}deg)`}}>
        <Cam cx={HOME.cx} cy={HOME.cy} z={mix(1.12, 1, cam)}>
          <Page src="s2.png" />
          {CARDS.map((c, i) => <div key={i} style={{position: 'absolute', left: c.x - 2, top: c.y - 2, width: c.w + 4, height: c.h + 4, background: '#0f0f0f'}} />)}
          <div style={{position: 'absolute', left: 104, top: 978, width: 1710, height: 102, background: '#0f0f0f'}} />
          {CARDS.map((c, i) => i).reverse().map((i) => {
            const c = CARDS[i], cue = DEAL[i];
            const dive = ramp(f, cue, 8, DIVE_EASE), settle = ramp(f, cue + 8, 4, SETTLE_EASE);
            const jx = ((((i * 7) % 9) - 4) * 3), jr = (((i * 5) % 7) - 3);
            const place = (d) => ({x: mix(PILE.x - c.w / 2 + jx, c.x, d), y: mix(PILE.y - c.h / 2 - i * 9 + antic * 34, c.y, d)});
            const p = place(dive);
            const lift = f < cue ? (4 - i) * 6 : mix((4 - i) * 6, 60, dive) * (1 - settle) + Math.sin(dive * Math.PI) * 80 * (1 - settle);
            const press = interpolate(f, [cue + 10, cue + 11, cue + 12], [1, 0.996, 1], clamp);
            const sc = (1 + Math.sin(dive * Math.PI) * 0.06) * press;
            const lag = ramp(f, cue + 8, 7, EASE.out);
            const ghost = dive > 0 && dive < 1;
            const g = place(Math.max(0, dive - 0.05));
            return (
              <React.Fragment key={i}>
                {ghost && <Crop src="s2.png" {...c} style={{opacity: 0.25 * (1 - dive), filter: 'blur(6px)', borderRadius: 14,
                  backgroundPosition: `${-c.x}px ${-c.y}px`, left: g.x, top: g.y}} />}
                <Crop src="s2.png" {...c} style={{left: p.x, top: p.y, borderRadius: 14, transform: `translateY(${-lift * 0.5}px) scale(${sc * (f < cue ? 0.9 : mix(0.9, 1, dive))}) rotate(${jr * (1 - dive)}deg)`,
                  boxShadow: `0 ${36 - 30 * lag}px ${70 - 58 * lag}px rgba(0,0,0,${0.6 - 0.35 * lag}), 0 0 0 1px rgba(255,255,255,${0.14 * (1 - lag)})`}} />
              </React.Fragment>
            );
          })}
          {f >= 47 && <div style={{position: 'absolute', left: 279, top: 594, width: 210, height: 66, borderRadius: 14, boxSizing: 'border-box',
            border: `3px solid ${LIME}`, boxShadow: '0 0 24px rgba(217,255,0,.55)'}} />}
          <Ripple f={f} at={47} x={384} y={627} />
          {f >= 34 && <Cursor x={mix(820, 384, ramp(f, 34, 12, EASE.swift))} y={mix(960, 627, ramp(f, 34, 12, EASE.swift))} press={pressAt(f, 47)} />}
        </Cam>
      </div>
    </div>
  );
};

// 3: row-embed, the three rows of detail fields drop into their slots
const ROWS = [{y: 266, h: 100}, {y: 373, h: 126}, {y: 508, h: 126}].map((r) => ({x: 94, w: 1732, ...r}));
const CUES = [8, 18, 26], FLY = 12;
const FLY_EASE = Easing.bezier(0.5, 0, 0.8, 0.75);
const airOf = (f, cue) => 1 - ramp(f, cue, FLY, FLY_EASE);
const PANEL = '#141414';
const Details = ({f}) => {
  const k = ramp(f, 0, 60, EASE.smooth);
  return (
    <Cam cx={HOME.cx} cy={mix(HOME.cy - 30, HOME.cy, k)} z={mix(1.0, 1.035, k)}>
      <Page src="s4.png" />
      {ROWS.map((r, i) => {
        const cue = CUES[i], land = cue + FLY, air = airOf(f, cue);
        const patch = 1 - ramp(f, land, 2);
        const scale = f < land ? 1.06 - 0.065 * (1 - air) : interpolate(f, [land, land + 4], [0.995, 1], clamp);
        const vy = 120 * (airOf(f - 0.5, cue) - airOf(f + 0.5, cue));
        const mb = f < land ? Math.min(3.2, vy * 0.22) : 0;
        const spread = ramp(f, land, 5, Easing.out(Easing.cubic));
        const seam = f >= land && f < land + 8 ? interpolate(f, [land, land + 2, land + 8], [1, 1, 0], clamp) : 0;
        return (
          <React.Fragment key={i}>
            {patch > 0 && <div style={{position: 'absolute', left: r.x - 2, top: r.y - 2, width: r.w + 4, height: r.h + 4, background: PANEL, opacity: patch}}>
              <div style={{position: 'absolute', inset: 8, borderRadius: 12, border: '2px dashed rgba(217,255,0,.22)', opacity: interpolate(f, [cue - 6, cue + 4], [0.55, 1], clamp)}} />
            </div>}
            {f >= cue && f < land + 4 && <Crop src="s4.png" {...r} style={{borderRadius: 10, zIndex: 3, opacity: ramp(f, cue, 3),
              transform: `perspective(900px) translateY(${-120 * air}px) rotateX(${16 * air}deg) scale(${scale})`,
              filter: mb > 0.25 ? `blur(${mb * 0.6}px)` : undefined,
              boxShadow: `0 0 0 1px rgba(255,255,255,${0.16 * air}), 0 ${34 * air}px ${64 * air}px rgba(0,0,0,${0.7 * air})`}} />}
            {seam > 0 && <div style={{position: 'absolute', left: r.x + (r.w - r.w * spread) / 2, top: r.y + r.h - 3, width: r.w * spread, height: 3, zIndex: 4, opacity: seam,
              background: `linear-gradient(90deg, transparent, ${LIME} 18%, ${LIME} 82%, transparent)`, boxShadow: '0 0 10px rgba(217,255,0,.6)'}} />}
          </React.Fragment>
        );
      })}
    </Cam>
  );
};

// 4: brand-frame-snap, a lime frame grows first, then the preview springs up into it
const Preview = ({f}) => {
  const thick = 34 * ramp(f, 1, 19, EASE.snappy) + (f > 24 ? Math.exp(-0.24 * (f - 24)) * Math.cos(0.95 * (f - 24)) * 10 : 0);
  const dropAt = (fr) => spring({frame: fr - 8, fps: 30, config: {damping: 15, stiffness: 115}});
  const d = dropAt(f);
  const vy = Math.abs(dropAt(f + 0.5) - dropAt(f - 0.5)) * 660;
  // preview player + transport, cropped from the real capture
  const C = {x: 96, y: 302, w: 1142, h: 702};
  const s = 1.1 * (1 + 0.025 * ramp(f, 30, 30));
  const flash = f >= 24 && f < 27 ? [0.5, 0.35, 0.18][f - 24] : 0;
  return (
    <div style={{position: 'absolute', inset: 0, perspective: 1600}}>
      <Cam {...HOME}><Page src="s7.png" /></Cam>
      <div style={{position: 'absolute', inset: 0, background: 'rgba(4,5,7,.82)', opacity: ramp(f, 0, 10)}} />
      <div style={{position: 'absolute', left: (WIN.w - C.w * s) / 2, top: (WIN.h - C.h * s) / 2 - 6, width: C.w * s, height: C.h * s,
        transform: `translateY(${660 * (1 - d)}px) rotateX(${18 * (1 - d)}deg) scale(${0.88 + 0.12 * d})`,
        filter: vy > 8 ? `blur(${Math.min(6, vy * 0.08)}px)` : undefined,
        borderRadius: 18, overflow: 'hidden', boxShadow: `0 ${70 - 48 * d}px ${90 - 50 * d}px rgba(0,0,0,.7)`}}>
        <div style={{position: 'absolute', left: -C.x * s, top: -C.y * s, width: 1920, height: 1080, transform: `scale(${s})`, transformOrigin: '0 0'}}>
          <Page src="s7.png" />
        </div>
      </div>
      <div style={{position: 'absolute', inset: 0, border: `${thick}px solid ${LIME}`, borderRadius: 26}} />
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 2, textAlign: 'center', color: '#0a0a0a', font: `800 24px ${FONT}`,
        letterSpacing: 4, opacity: ramp(f, 24, 6)}}>ONE VIDEO, MADE FOR EACH BUSINESS</div>
      <div style={{position: 'absolute', inset: 0, background: `radial-gradient(ellipse at center, transparent 45%, rgba(255,255,255,${flash}))`}} />
    </div>
  );
};

const SCENES = [[Find, 'Find your business'], [Choose, 'Choose your video'], [Details, 'Personalize the details'], [Preview, 'Watch the preview']];

const Stage = ({i, f, opacity = 1}) => {
  const [Scene] = SCENES[i];
  return (
    <AbsoluteFill style={{background: BG, opacity}}>
      <div style={{position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, overflow: 'hidden', borderRadius: 26, background: '#0a0a0a'}}>
        <Scene f={f} />
      </div>
      <div style={{position: 'absolute', left: WIN.x, top: WIN.y, width: WIN.w, height: WIN.h, boxSizing: 'border-box', borderRadius: 26,
        border: '2px solid rgba(217,255,0,.55)', boxShadow: '0 0 40px rgba(217,255,0,.14)'}} />
    </AbsoluteFill>
  );
};

// step pill, drawn once on top so two labels never overlap during a dissolve
const Header = ({i, f}) => {
  const pop = i === 0 ? 1 : ramp(f, 0, 10, EASE.overshoot);
  return (
    <>
      <div style={{position: 'absolute', left: WIN.x, top: 56, display: 'flex', alignItems: 'center', gap: 16, height: 66, padding: '0 28px 0 14px',
        borderRadius: 34, border: `3px solid ${LIME}`, background: '#0c0d0f', boxShadow: '0 0 28px rgba(217,255,0,.3)',
        font: `800 34px ${FONT}`, color: '#fff', transform: `translateY(${(1 - pop) * 14}px)`}}>
        <div style={{width: 44, height: 44, borderRadius: 22, background: LIME, color: '#0a0a0a', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 27}}>{i + 1}</div>
        {SCENES[i][1]}
      </div>
      <div style={{position: 'absolute', right: WIN.x, top: 74, font: `800 26px ${FONT}`, letterSpacing: 5, color: 'rgba(255,255,255,.55)'}}>PERSONALIZER</div>
    </>
  );
};

const Loop = () => {
  const frame = useCurrentFrame();
  const i = Math.floor(frame / 60), f = frame % 60;
  return (
    <AbsoluteFill style={{background: BG}}>
      {i > 0 && f < 7 && <Stage i={i - 1} f={60} />}
      <Stage i={i} f={f} opacity={i > 0 ? ramp(f, 0, 7) : 1} />
      {/* seam: the last frames dissolve into frame 0 */}
      {frame >= 230 && <Stage i={0} f={0} opacity={ramp(frame, 230, 9)} />}
      <Header i={frame >= 235 ? 0 : i} f={f} />
    </AbsoluteFill>
  );
};

registerRoot(() => <Composition id="Loop" component={Loop} durationInFrames={240} fps={30} width={1920} height={1080} />);
