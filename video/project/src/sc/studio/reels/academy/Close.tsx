// CLOSE: logo-shrink-wordmark-lockup. Kept (LogoShrinkWordmarkLockup.tsx): ring scale 5.4 -> 1 inOutCubic t .02-.28, brake sin(pi)*.06 at .26-.37, heal (neon gap ring -> solid white O)
// on the same curve t .10-.28 (glow fades, stroke #dfe9ff -> #fff at half, solid O fades in), icon translateX -> SHIFT inOutCubic t .34-.47, letters opacity + 8px outCubic from t .46
// (stagger re-derived so all finish < .70), tagline whole-line fade t .72-.84 one tier below the wordmark; 132f timeline in the 480x270 design space, 30px icon, t = f/131 (not stretched).
// Changed: wordmark "smartvid.app" (12 letters, stagger .02, SHIFT -83), tagline "Every creative tool, one place." in lime, ring glow lime, Inter 900.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { DesignStage, E, lerp, seg } from '../../../Motion';

const ICON = 30, SHIFT = -83, WORD = 'smartvid.app';
const arcPath = (cx: number, cy: number, r: number, a0: number, a1: number) => {
  const p = (a: number) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [x0, y0] = p(a0), [x1, y1] = p(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${Math.abs(a1 - a0) > 180 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
};
const Arcs: React.FC<{ a0: number; a1: number; w: number; blur: number; opacity: number; stroke: string }> = ({ a0, a1, w, blur, opacity, stroke }) => (
  <g opacity={opacity}>
    {[[a0, a1], [a0 + 180, a1 + 180]].map(([b0, b1], i) => (
      <path key={i} d={arcPath(15, 15, 10.5, b0, b1)} fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" style={blur ? { filter: `blur(${blur}px)` } : undefined} />
    ))}
  </g>
);

export const Close: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 131);
  const k = seg(t, 0.02, 0.28, E.inOutCubic);
  const brake = Math.sin(seg(t, 0.26, 0.37) * Math.PI) * 0.06;
  const s = lerp(k, 5.4, 1) * (1 + brake);
  const shift = seg(t, 0.34, 0.47, E.inOutCubic) * SHIFT;
  const heal = seg(t, 0.10, 0.28, E.inOutQuad);
  return (
    <DesignStage bg={BRAND.bg}>
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: '50%', top: '50%', width: ICON, height: ICON, margin: `${-ICON / 2}px 0 0 ${-ICON / 2}px`, transform: `translateX(${shift}px) scale(${s})` }}>
          <svg viewBox="0 0 30 30" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible' }}>
            <Arcs a0={-32} a1={122} w={6.5} blur={2.5} opacity={1 - heal} stroke="rgba(217,255,0,.6)" />
            <Arcs a0={-32} a1={122} w={3.4} blur={0} opacity={1 - heal * 0.75} stroke={heal > 0.5 ? '#fff' : '#f1ffa8'} />
            <circle cx={15} cy={15} r={10.5} fill="none" stroke="#fff" strokeWidth={5.5} opacity={heal} />
          </svg>
        </div>
        <div style={{ position: 'absolute', left: 'calc(50% - 58px)', top: '50%', height: ICON, marginTop: -ICON / 2, display: 'flex', alignItems: 'center' }}>
          {[...WORD].map((ch, i) => {
            const lk = seg(t, 0.46 + i * 0.02, 0.46 + i * 0.02 + 0.10, E.outCubic);
            return <span key={i} style={{ color: '#f2f5fa', font: '900 20px/1 Inter, system-ui, sans-serif', letterSpacing: 1, opacity: lk, transform: `translateX(${lerp(lk, 8, 0)}px)` }}>{ch}</span>;
          })}
        </div>
        <div style={{ position: 'absolute', left: 0, right: 0, top: 'calc(50% + 34px)', textAlign: 'center', color: BRAND.lime, font: '800 11px/1 Inter, system-ui, sans-serif', letterSpacing: 2.5, opacity: seg(t, 0.72, 0.84, E.outQuad) }}>Every creative tool, one place.</div>
      </div>
    </DesignStage>
  );
};
