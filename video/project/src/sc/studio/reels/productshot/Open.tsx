// scramble (typography). Kept (Scramble.tsx): 20-ish mono slots, pool of 47 glyphs re-rolled every 2 frames, lockAt = .25 + i/n*.6 + rand(i*7)*.06 on a 96f timeline,
// flash = 1 - seg(t, lockAt, lockAt+.1) (> .4 brightens, glow 18px), first 6f empty, unlocked colour near-background, seeded rand only, min-width .62em slots.
// Changed: name text + lime/white skin (glow lime instead of blue-white); after the 96f decode the title lifts to the top and the real overview screenshot rises under it.
import React from 'react';
import { interpolate, useCurrentFrame } from 'remotion';
import { E, rand, seg } from '../../../Motion';
import { BG, ChapterPill, LIME, NAME, STEPS, Shot, cl, neon } from './common';

const POOL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*+=<>/\\';
const CHARS = [...NAME.toUpperCase()];

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const t = Math.min(1, f / 95);
  const lift = seg(f, 100, 124, E.outCubic);
  const rise = seg(f, 104, 128, E.outCubic);
  const size = 136;
  return (
    <div style={{ position: 'absolute', inset: 0, background: BG, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 300, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: '"SF Mono",Menlo,"DejaVu Sans Mono",monospace', fontWeight: 700, fontSize: size, letterSpacing: 2, transform: `translateY(${interpolate(lift, [0, 1], [390, -10])}px) scale(${interpolate(lift, [0, 1], [1, 0.52])})`, transformOrigin: '50% 50%' }}>
        {CHARS.map((ch, i) => {
          let c: string = ch, color = '#3d4560', sh = 'none';
          if (ch !== ' ') {
            const lockAt = 0.25 + (i / CHARS.length) * 0.6 + rand(i * 7) * 0.06;
            if (t < 0.06) c = ' ';
            else if (t < lockAt) c = POOL[Math.floor(rand(i * 131 + Math.floor((t * 96) / 2)) * POOL.length)];
            else {
              const fl = 1 - seg(t, lockAt, lockAt + 0.1);
              color = fl > 0.4 ? '#f4ffb0' : '#ffffff';
              sh = `0 0 ${fl * 18}px rgba(217,255,0,${fl})`;
            }
          }
          return <span key={i} style={{ minWidth: '0.62em', textAlign: 'center', color, textShadow: sh }}>{c}</span>;
        })}
      </div>
      <div style={{ position: 'absolute', left: 960 - 490, top: 250 + (1 - rise) * 760, width: 980, height: 612, opacity: rise, borderRadius: 18, overflow: 'hidden', boxShadow: neon(0.35) }}>
        <Shot file={STEPS[0].file} k={0.68} />
      </div>
      <ChapterPill n={1} at={116} left={960 - 200} top={966} />
    </div>
  );
};
