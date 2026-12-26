// SmartSales AI landing loop. 240f @30fps, authored at 1920x1080, rendered at --scale=0.5.
// Motion ported from video-shotcraft demo TSX (timings shortened to fit 2s per step):
//   1 camera/cursor-flyover   2 camera/crash-zoom-punch (rebound)
//   3 typography/typewriter-moves   4 effects/slam-entrance-moves (B score-slam)
import React from 'react';
import {AbsoluteFill, Composition, Easing, Img, interpolate, registerRoot, spring, staticFile, useCurrentFrame} from 'remotion';

const LIME = '#d9ff00';
const BG = '#07080a';
const CARD_BG = '#141414';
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
const S = WIN.w / 1920; // screenshot px -> window px (full 1920 wide page)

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
const HOME = {cx: 960, cy: WIN.h / 2 / S, z: 1};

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

// 1: cursor-flyover. Camera flies to the buyer fields, the cursor arrives first, then clicks and the fields answer
const CAM_EASE = Easing.bezier(0.55, 0, 0.18, 1);
const Buyer = ({f}) => {
  const u = ramp(f, 8, 20, CAM_EASE);
  const hop = 0.08 * Math.sin(Math.PI * u);
  const z = mix(1, 1.55, u) * (1 - hop) * (1 + 0.015 * ramp(f, 32, 28));
  const cx = mix(HOME.cx, 852, u), cy = mix(HOME.cy, 560, u);
  // two clicks: industry, then objection
  const c1 = ramp(f, 6, 18, EASE.swift), c2 = ramp(f, 34, 12, EASE.swift);
  const x = f < 34 ? mix(1400, 700, c1) : mix(700, 1060, c2);
  const y = (f < 34 ? mix(900, 545, c1) : 545) - 60 * Math.sin(Math.PI * (f < 34 ? c1 : c2));
  const boxes = [{x: 506, y: 507, w: 333, h: 65, at: 28}, {x: 864, y: 507, w: 334, h: 65, at: 48}];
  return (
    <Cam cx={cx} cy={cy} z={z}>
      <Page src="s1.png" />
      {boxes.map((b) => {
        const t = f < b.at ? 0 : spring({frame: f - b.at, fps: 30, config: {damping: 16, stiffness: 240}});
        return f >= b.at && (
          <React.Fragment key={b.at}>
            <Crop src="s1.png" {...b} style={{borderRadius: 12, transform: `scale(${1 + 0.05 * Math.sin(Math.PI * Math.min(1, t))})`}} />
            <div style={{position: 'absolute', left: b.x - 5, top: b.y - 5, width: b.w + 10, height: b.h + 10, borderRadius: 16, boxSizing: 'border-box',
              border: `3px solid ${LIME}`, boxShadow: '0 0 22px rgba(217,255,0,.45)', opacity: ramp(f, b.at, 4)}} />
          </React.Fragment>
        );
      })}
      <Ripple f={f} at={27} x={700} y={545} />
      <Ripple f={f} at={47} x={1060} y={545} />
      <Cursor x={x} y={y} press={pressAt(f, 27) + pressAt(f, 47)} />
    </Cam>
  );
};

// 2: crash-zoom-punch (rebound variant). Wide hold, corner lock, 4% pull back, 6f log-space ease-in punch, one rebound
const BTN = {x: 506, y: 510, w: 187, h: 60};
const TGT = {x: BTN.x + BTN.w / 2, y: BTN.y + BTN.h / 2};
const PUSH = 24, HIT = 30, PEAK = 2.72, REST = 2.56;
const camAt = (f) => {
  const z0 = (1 + 0.025 * ramp(f, 0, 18, EASE.smooth)) * mix(1, 0.96, ramp(f, 18, 6, EASE.smooth));
  const wx = WIN.w / 2 + (TGT.x - HOME.cx) * S * z0, wy = WIN.h / 2 + (TGT.y - HOME.cy) * S * z0;
  let z = z0, k = 0;
  if (f >= PUSH && f < HIT) {
    k = ramp(f, PUSH, HIT - PUSH, Easing.bezier(0.7, 0, 1, 1));
    z = Math.exp(mix(Math.log(z0), Math.log(PEAK), k));
  } else if (f >= HIT) {
    const t = f - HIT;
    z = (REST + (PEAK - REST) * Math.exp(-t / 2.2) * Math.cos((Math.PI * t) / 5.2)) * (1 + 0.015 * ramp(f, 46, 14, EASE.smooth));
    k = 1;
  }
  return {z, sx: mix(wx, WIN.w / 2, k), sy: mix(wy, WIN.h / 2, k)};
};
const World = ({f}) => {
  const {z, sx, sy} = camAt(f);
  const s = S * z;
  const lock = ramp(f, 6, 14, EASE.snappy), lift = ramp(f, HIT + 1, 14, EASE.out);
  const breath = ramp(f, 18, 6) * (1 - ramp(f, PUSH, 4));
  const pad = mix(120, 14, lock) + 8 * breath;
  const arm = 30 / Math.max(1, z * 0.7), sw = 4 / s;
  const corners = [[0, 0, 1, 1], [1, 0, -1, 1], [0, 1, 1, -1], [1, 1, -1, -1]];
  return (
    <div style={{position: 'absolute', left: 0, top: 0, width: 1920, height: 1080, transformOrigin: '0 0',
      transform: `translate(${sx - TGT.x * s}px, ${sy - TGT.y * s}px) scale(${s})`}}>
      <Page src="s2.png" />
      {lift > 0 && <div style={{position: 'absolute', left: BTN.x, top: BTN.y, width: BTN.w, height: BTN.h, borderRadius: 9,
        boxShadow: `0 0 0 4000px rgba(2,3,2,${0.78 * lift}), 0 0 0 ${1.5 / z}px rgba(217,255,0,${lift}), 0 0 ${30 / z}px rgba(217,255,0,${0.6 * lift})`}} />}
      {lock > 0 && <svg width={1920} height={1080} style={{position: 'absolute', left: 0, top: 0, opacity: Math.min(1, lock * 4), overflow: 'visible'}}>
        {corners.map(([ix, iy, dx, dy], i) => {
          const x = BTN.x - pad + ix * (BTN.w + pad * 2), y = BTN.y - pad + iy * (BTN.h + pad * 2);
          return <path key={i} d={`M${x} ${y + dy * arm} L${x} ${y} L${x + dx * arm} ${y}`} fill="none" stroke={LIME} strokeWidth={sw} />;
        })}
      </svg>}
    </div>
  );
};
const Call = ({f}) => {
  const moving = f > PUSH && f <= HIT;
  const flash = f >= HIT && f < HIT + 8 ? 0.22 * Math.exp(-(f - HIT) / 2.5) : 0;
  const c = ramp(f, 34, 11, EASE.swift);
  return (
    <div style={{position: 'absolute', inset: 0}}>
      {/* time-sampled motion blur on the punch only, shutter about 200 degrees */}
      {moving ? Array.from({length: 14}, (_, i) => (
        <div key={i} style={{position: 'absolute', inset: 0, opacity: 1 / (i + 1), background: '#050505'}}><World f={f - 0.55 * (1 - i / 13)} /></div>
      )) : <World f={f} />}
      {flash > 0 && <div style={{position: 'absolute', inset: 0, background: `rgba(230,255,120,${flash})`}} />}
      {f >= 34 && <>
        <Ripple f={f} at={46} x={WIN.w / 2 + 70} y={WIN.h / 2 + 20} />
        <Cursor x={mix(1450, WIN.w / 2 + 70, c)} y={mix(860, WIN.h / 2 + 20, c)} press={pressAt(f, 46)} />
      </>}
    </div>
  );
};

// 3: typewriter-moves. Frame-exact character steps (no easing), solid caret while typing, two blinks when done
const LINES = [{y: 812, w: 1028, text: 'I understand, that makes sense. What are you doing today to win new patients, and what is'},
  {y: 846, w: 271, text: 'your biggest challenge?'}];
const TX = 632, TYPE_AT = 6, PER = 3; // characters per frame, compressed to fit the step
const Reply = ({f}) => {
  const k = ramp(f, 0, 60, EASE.smooth);
  const total = LINES[0].text.length + LINES[1].text.length;
  const n = Math.max(0, Math.min(total, (f - TYPE_AT) * PER));
  const done = TYPE_AT + total / PER;
  const first = Math.min(n, LINES[0].text.length);
  const shown = [first, n - first];
  const line = n > LINES[0].text.length ? 1 : 0;
  const caretOn = f < done ? true : f < done + 10 && Math.floor((f - done) / 5) % 2 === 0;
  const wOf = (i) => LINES[i].w * shown[i] / LINES[i].text.length;
  const c = ramp(f, 36, 11, EASE.swift);
  return (
    <Cam cx={mix(1152, 1130, k)} cy={708} z={mix(1.34, 1.38, k)}>
      <Page src="s3.png" />
      {LINES.map((l, i) => (
        <React.Fragment key={i}>
          <div style={{position: 'absolute', left: TX - 4, top: l.y, width: 1050, height: 34, background: CARD_BG}} />
          {shown[i] > 0 && <Crop src="s3.png" x={TX - 4} y={l.y} w={wOf(i) + 5} h={34} />}
        </React.Fragment>
      ))}
      {caretOn && <div style={{position: 'absolute', left: TX + wOf(line) + 2, top: LINES[line].y + 4, width: 4, height: 27, background: LIME}} />}
      {f >= 47 && <div style={{position: 'absolute', left: 608, top: 983, width: 170, height: 65, borderRadius: 14, boxSizing: 'border-box',
        border: `3px solid ${LIME}`, boxShadow: '0 0 24px rgba(217,255,0,.6)'}} />}
      <Ripple f={f} at={47} x={712} y={1020} />
      {f >= 36 && <Cursor x={mix(1250, 712, c)} y={mix(930, 1020, c) - 30 * Math.sin(Math.PI * c)} press={pressAt(f, 47)} />}
    </Cam>
  );
};

// 4: slam-entrance-moves B, score-slam. Hover, 6f ease-in drop, ring + shards + sparks + shake + flash, digits land again
const SLAM0 = 9, IMPACT = 15;
const EASE_IN_QUAD = Easing.bezier(0.55, 0.085, 0.68, 0.53);
const springAt = (f, at, config) => (f < at ? 0 : spring({frame: f - at, fps: 30, config}));
const rnd = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const CARD = {x: 456, y: 182, w: 1393, h: 450};
const NUM = {x: 500, y: 243, w: 265, h: 120};
const Score = ({f}) => {
  const hover = ramp(f, 0, SLAM0, EASE.smooth), drop = ramp(f, SLAM0, IMPACT - SLAM0, EASE_IN_QUAD);
  const settle = springAt(f, IMPACT, {damping: 14, stiffness: 260});
  const scale = f < IMPACT ? mix(mix(2.0, 1.85, hover), 0.965, drop) : mix(0.965, 1, settle);
  const height01 = Math.min(1, Math.max(0, scale - 1));
  const dof = height01 * 10;
  let shx = 0, shy = 0;
  if (f >= IMPACT && f < IMPACT + 5) {
    const t = f - IMPACT, amp = 18 * Math.exp(-t * 0.85);
    shx = amp * 0.4 * (rnd(f * 7 + 1) * 2 - 1);
    shy = amp * (t === 0 ? 1 : rnd(f * 13 + 2) * 2 - 1);
  }
  const flash = f >= IMPACT && f < IMPACT + 3 ? [0.22, 0.12, 0.04][f - IMPACT] : 0;
  const ringT = ramp(f, IMPACT, 16, EASE.snappy), ringLin = ramp(f, IMPACT, 16);
  const ringOp = ringLin < 0.6 ? mix(1, 0.65, ringLin / 0.6) : mix(0.65, 0, (ringLin - 0.6) / 0.4);
  const d = mix(120, 1600, ringT);
  const cam = {cx: 1152, cy: 480, z: 1.25};
  const X = WIN.w / 2 + (CARD.x + CARD.w / 2 - cam.cx) * S * cam.z, Y = WIN.h / 2 + (CARD.y + CARD.h / 2 - cam.cy) * S * cam.z;
  const pop = f < IMPACT + 3 ? 1.16 : mix(1.16, 1, springAt(f, IMPACT + 3, {damping: 13, stiffness: 300}));
  const under = ramp(f, IMPACT + 13, 14, EASE.snappy);
  const push = 1 + 0.02 * ramp(f, IMPACT, 45, EASE.swift);
  return (
    <div style={{position: 'absolute', inset: 0, overflow: 'hidden'}}>
      <div style={{position: 'absolute', inset: 0, transform: `translate(${shx}px, ${shy}px) scale(${push})`}}>
        <Cam {...cam}>
          <Page src="s4.png" />
          <div style={{position: 'absolute', left: CARD.x - 2, top: CARD.y - 2, width: CARD.w + 4, height: CARD.h + 4, background: '#050505'}} />
          <div style={{position: 'absolute', inset: 0, background: `rgba(0,0,0,${0.6 * (1 - ramp(f, IMPACT, 14, EASE.out))})`}} />
        </Cam>
        {f >= IMPACT && f < IMPACT + 16 && <div style={{position: 'absolute', left: X - d / 2, top: Y - d / 2, width: d, height: d, borderRadius: '50%', opacity: ringOp,
          border: `${mix(9, 1.5, ringT)}px solid #fbffe6`, boxSizing: 'border-box', boxShadow: `0 0 ${30 + ringT * 40}px ${6 + ringT * 8}px rgba(217,255,0,.4)`}} />}
        <Cam {...cam}>
          <div style={{position: 'absolute', left: CARD.x, top: CARD.y, width: CARD.w, height: CARD.h, borderRadius: 16, opacity: ramp(f, 0, 6, EASE.out) * mix(0.75, 1, drop),
            transform: `translateY(${f < IMPACT ? mix(-40 - 30 * hover, 0, drop) : 0}px) rotate(${mix(4, 0, drop)}deg) scale(${scale})`,
            filter: dof > 0.4 ? `blur(${dof}px)` : undefined,
            boxShadow: `0 ${40 + height01 * 80}px ${90 + height01 * 120}px -20px rgba(0,0,0,.85), inset 0 0 0 1px rgba(255,255,255,.1)`}}>
            <Crop src="s4.png" {...CARD} style={{left: 0, top: 0, backgroundPosition: `${-CARD.x}px ${-CARD.y}px`, borderRadius: 16}} />
            <div style={{position: 'absolute', left: NUM.x - CARD.x, top: NUM.y - CARD.y, width: NUM.w, height: NUM.h, background: CARD_BG}} />
            <Crop src="s4.png" {...NUM} style={{left: NUM.x - CARD.x, top: NUM.y - CARD.y, backgroundPosition: `${-NUM.x}px ${-NUM.y}px`,
              transform: `scale(${pop})`}} />
            <div style={{position: 'absolute', left: 52, top: NUM.y + NUM.h - CARD.y + 6, width: 250 * under, height: 8, borderRadius: 4, background: LIME,
              boxShadow: '0 0 18px rgba(217,255,0,.6)'}} />
          </div>
        </Cam>
        {/* 14 shards on parabolas, 16 sparks */}
        {f >= IMPACT && f < IMPACT + 20 && Array.from({length: 14}, (_, i) => {
          const a = (i / 14) * Math.PI * 2 + (rnd(i + 3) - 0.5) * 0.5, r = 420 + rnd(i + 9) * 360;
          const t = ramp(f, IMPACT, 20, EASE.out), lin = ramp(f, IMPACT, 20);
          return <div key={i} style={{position: 'absolute', left: X + Math.cos(a) * r * t, top: Y + Math.sin(a) * r * 0.6 * t + 160 * lin * lin,
            width: 14 + rnd(i) * 18, height: 10 + rnd(i + 1) * 14, background: i % 2 ? LIME : '#fff', opacity: 1 - lin,
            clipPath: 'polygon(10% 0, 100% 30%, 60% 100%, 0 70%)', transform: `rotate(${lin * 360 * (rnd(i + 5) - 0.5) * 3}deg)`}} />;
        })}
        {f >= IMPACT && f < IMPACT + 10 && Array.from({length: 16}, (_, i) => {
          const a = (i / 16) * Math.PI * 2 + rnd(i + 21) * 0.3;
          const t = ramp(f, IMPACT, 10, Easing.bezier(0.1, 0.9, 0.2, 1)), lin = ramp(f, IMPACT, 10);
          const r = 300 + (200 + rnd(i + 31) * 340) * t, len = (60 + rnd(i) * 80) * (1 - lin) + 6;
          return <div key={i} style={{position: 'absolute', left: X + Math.cos(a) * r - len / 2, top: Y + Math.sin(a) * r * 0.6 - 2, width: len, height: 4, borderRadius: 2,
            background: 'linear-gradient(90deg, transparent, #fbffe6)', transform: `rotate(${a * 180 / Math.PI}deg)`, opacity: 1 - lin}} />;
        })}
      </div>
      {flash > 0 && <div style={{position: 'absolute', inset: 0, background: `rgba(255,255,255,${flash})`}} />}
    </div>
  );
};

const SCENES = [[Buyer, 'Choose your buyer'], [Call, 'Start the call'], [Reply, 'Reply in your words'], [Score, 'Get your coaching score']];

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
      <div style={{position: 'absolute', right: WIN.x, top: 74, font: `800 26px ${FONT}`, letterSpacing: 5, color: 'rgba(255,255,255,.55)'}}>SMARTSALES AI</div>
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
