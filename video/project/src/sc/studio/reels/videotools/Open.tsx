// type-entrance-moves, variant A scramble-decode (demos/typography/type-entrance-moves/ScrambleDecode.tsx).
// Kept: monospace 1ch slots; 0-20f every char jumps (new char every 2f, seeded sin hash h(i*101+tick*7+13)); char i locks at 20+i*6;
// 2f inverted flash on lock; progress bar follows locked count; then fully still. Changed: skin (dark, lime flash), title "Video Tools",
// real overview screenshot dimmed behind (step 1 "Open the studio").
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { BRAND } from '../../../beat';
import { ChapterPill, NAME, Shot } from './common';

const CHARSET = 'ABCDEF0123456789#$%&';
const h = (n: number) => { const s = Math.sin(n * 127.3) * 43758.5453; return s - Math.floor(s); };
const LOCK_START = 20, LOCK_STEP = 6, FLASH = 2;

export const Open: React.FC = () => {
  const f = useCurrentFrame();
  const chars = NAME.toUpperCase().split('');
  const locked = chars.filter((c, i) => c === ' ' || f >= LOCK_START + i * LOCK_STEP).length;
  return (
    <AbsoluteFill style={{ background: BRAND.bg, overflow: 'hidden' }}>
      <div style={{ position: 'absolute', left: 240, top: 90, opacity: 0.2 }}><Shot file="overview" k={1.0} /></div>
      <AbsoluteFill style={{ background: 'radial-gradient(ellipse at center, rgba(5,7,11,0.55) 0%, rgba(5,7,11,0.9) 80%)' }} />
      <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 54 }}>
        <div style={{ display: 'flex', fontFamily: 'ui-monospace, Menlo, Monaco, "DejaVu Sans Mono", monospace', fontWeight: 800, fontSize: 168, letterSpacing: 2 }}>
          {chars.map((ch, i) => {
            if (ch === ' ') return <span key={i} style={{ display: 'inline-block', width: '0.7em' }} />;
            const lf = LOCK_START + i * LOCK_STEP;
            const lk = f >= lf, fl = lk && f < lf + FLASH;
            const sc = CHARSET[Math.floor(h(i * 101 + Math.floor(f / 2) * 7 + 13) * CHARSET.length)];
            return <span key={i} style={{ display: 'inline-block', width: '1ch', textAlign: 'center', color: fl ? BRAND.bg : lk ? '#fff' : '#5c6678', background: fl ? BRAND.lime : 'transparent', textShadow: lk && !fl ? `0 0 40px ${BRAND.lime}44` : 'none' }}>{lk ? ch : sc}</span>;
          })}
        </div>
        <div style={{ width: 900, height: 10, background: '#1b2230', borderRadius: 5, overflow: 'hidden' }}>
          <div style={{ width: `${(locked / chars.length) * 100}%`, height: '100%', background: locked === chars.length ? BRAND.lime : '#6b7690', borderRadius: 5 }} />
        </div>
      </AbsoluteFill>
      <ChapterPill n={1} at={96} />
    </AbsoluteFill>
  );
};
