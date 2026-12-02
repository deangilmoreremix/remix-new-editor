// glitch-cycle (typography). Ported from demos/typography/glitch-cycle: 4 phrases x 42f in ONE fixed-slot mono row,
// head/tail glitch probability KF [1,0,0,0.1,0,0,1] (last phrase KF_LAST ends at 0), 2-frame reroll, jitter x>y,
// red/cyan split on text-shadow all driven by one variable g, linear progress bar. Design coords 480x270 -> x4.
import React from 'react';
import { useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { lerp, rand } from '../../../Motion';
import { Stage } from './common';

export const GLITCH_FRAMES = 168;
const PHRASES = ['SMARTVID.APP', 'OPEN THE STUDIO', 'EVERY CREATIVE TOOL', 'EFFECTS STUDIO'];
const POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&<>/\\';
const KF = [1, 0, 0, 0.1, 0, 0, 1];
const KF_LAST = [1, 0, 0, 0.1, 0, 0, 0];
const MAXCH = Math.max(...PHRASES.map((p) => p.length));
const S = 4;

const glitchAt = (kf: number[], p: number) => {
  const segs = kf.length - 1;
  const x = Math.min(segs - 1e-6, Math.max(0, p * segs));
  const i = Math.floor(x);
  return lerp(x - i, kf[i], kf[i + 1]);
};

export const GlitchStage: React.FC<{ t: number }> = ({ t }) => {
  const N = PHRASES.length;
  const slot = Math.min(N - 1, Math.floor(t * N));
  const p = t * N - slot;
  const text = PHRASES[slot];
  const lead = Math.floor((MAXCH - text.length) / 2);
  const g = glitchAt(slot === N - 1 ? KF_LAST : KF, p);
  const bucket = Math.floor(Math.floor(t * GLITCH_FRAMES) / 2);
  const jx = (rand(bucket * 5 + slot) - 0.5) * g * 10 * S + ((MAXCH - text.length) % 2) * 40;
  const jy = (rand(bucket * 9 + slot + 40) - 0.5) * g * 4 * S;
  return (
    <Stage>
      <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ display: 'flex', fontFamily: '"SF Mono",Menlo,"DejaVu Sans Mono",monospace', fontWeight: 700, fontSize: 26 * S, letterSpacing: 3 * S, color: '#fff', transform: `translate(${jx}px,${jy}px)`, textShadow: g > 0.04 ? `${g * 3 * S}px 0 rgba(255,60,90,${g * 0.8}), ${-g * 3 * S}px 0 rgba(60,220,255,${g * 0.8})` : 'none' }}>
          {Array.from({ length: MAXCH }, (_, i) => {
            const inside = i >= lead && i < lead + text.length;
            const ch = inside ? text[i - lead] : ' ';
            let content = ch;
            let color: string | undefined;
            if (ch !== ' ') {
              const hit = rand(i * 31 + bucket * 17 + slot * 97) < g;
              if (hit) {
                content = POOL[Math.floor(rand(i * 131 + bucket * 7 + slot * 13) * POOL.length)];
                color = rand(i + bucket) > 0.5 ? BRAND.lime : '#6b7a12';
              } else color = '#fff';
            }
            return <span key={i} style={{ minWidth: '0.66em', textAlign: 'center', color }}>{content}</span>;
          })}
        </div>
      </div>
      <div style={{ position: 'absolute', left: '50%', top: '63%', width: 120 * S, height: 2 * S, marginLeft: -60 * S, background: '#1c2410', borderRadius: S, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${t * 100}%`, background: BRAND.lime }} />
      </div>
    </Stage>
  );
};

export const OpenReel: React.FC = () => {
  const f = useCurrentFrame();
  return <GlitchStage t={Math.min(1, f / GLITCH_FRAMES)} />;
};
